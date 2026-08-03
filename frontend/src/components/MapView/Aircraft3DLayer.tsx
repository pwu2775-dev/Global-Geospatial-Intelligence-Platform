/**
 * 三维航空器层 —— 按 **真实气压高度** 悬浮渲染，仅在三维地球模式下生效。
 *
 * 与卫星层同源（共用 utils/globeProjection 的 projectTileFor3D 着色器注入方案），
 * 但有两点本质差异：
 *
 * 1) 尺度。客机巡航 ~12 km，相对地球半径 6371 km 只有 0.0019——全球视角下的
 *    径向偏移不足一个像素，看上去仍然贴地。这是真实比例的必然结果，不是渲染错误：
 *    只有放大到区域/城市级并压低视角，离地悬浮才会显现。竖直连线（星下点连线）
 *    因此比卫星那边更有价值，它是真实比例下判读高度的主要手段。
 *
 * 2) 航向。图标必须指向航行方向，而球面上"正北"的屏幕方向随位置而变（墨卡托下
 *    恒为屏幕正上方，球面下则不然）。做法：每架航空器额外携带一个"其正北方向微偏点"，
 *    在顶点着色器里把两点一起投影，由二者的屏幕位移得到该点处的真实北向，
 *    再叠加航向角旋转贴图采样坐标。这样无论地球怎么转，机头指向都是对的。
 */

import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { useMap, aircraftBandColor } from "./MapView";
import { useDataStore } from "../../store/dataStore";
import { useMapStore } from "../../store/mapStore";
import type { AircraftPosition } from "../../types";
import {
  type ProjectionSnapshot, hexToRGB01, lngLatToMercXY, projectToSphere,
  projectTileFor3D_JS, clipToContainerPx, snapshotProjection,
  compileGlobeProgram, setProjectionUniforms, bindAttr,
} from "../../utils/globeProjection";

/** 供 MapInteractions 协调点击优先级（与卫星层的 satPick 同机制）。 */
export const acPick = { t: 0 };

const AC3D_LAYER_ID = "ggip-aircraft3d";

/** 同时展示高度标注的最大数量：航空器可达数千，DOM 节点必须设上限。 */
const MAX_LABELS = 60;
/** 低于此缩放级别不出标注：全球视角下真实高度不足一像素，标注只会糊成一片。 */
const LABEL_MIN_ZOOM = 6;

interface AcDatum {
  id: string;              // icao24
  lon: number; lat: number;
  elev: number;            // 米（地面航空器为 0）
  heading: number;         // 度，0=正北，顺时针
  color: string;
  sel: boolean;
}

// ── 机型图标贴图 ──────────────────────────────────────────────────────────────
// RGB 承载明暗（白色机身 / 黑色描边），A 承载形状遮罩。
// 片元着色器做 v_color.rgb * t.rgb：白色机身被染成高度分级色，黑色描边保持为黑。
function makePlaneTexture(): HTMLCanvasElement {
  const S = 64;
  const cv = document.createElement("canvas");
  cv.width = S; cv.height = S;
  const ctx = cv.getContext("2d")!;
  ctx.translate(S / 2, S / 2);
  ctx.scale(S / 24, S / 24);      // 与 MapView 的 24px 逻辑图标同形
  ctx.scale(1.35, 1.35);
  ctx.beginPath();
  ctx.moveTo(0, -7);
  ctx.lineTo(1.5, -2.5); ctx.lineTo(7, 2); ctx.lineTo(7, 3.5); ctx.lineTo(1.5, 2.5);
  ctx.lineTo(2.5, 6.5);  ctx.lineTo(0, 6); ctx.lineTo(-2.5, 6.5); ctx.lineTo(-1.5, 2.5);
  ctx.lineTo(-7, 3.5);   ctx.lineTo(-7, 2); ctx.lineTo(-1.5, -2.5);
  ctx.closePath();
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.lineWidth = 0.9;
  ctx.strokeStyle = "#000000";
  ctx.stroke();
  return cv;
}

// ── 着色器 ────────────────────────────────────────────────────────────────────

// 竖直连线：地面星下点 → 航空器
const LINE_VS = `
in vec2 a_pos; in float a_elev; in vec3 a_color; in float a_alpha;
out vec4 v_color;
void main() {
  gl_Position = projectTileFor3D(a_pos, a_elev);
  v_color = vec4(a_color, a_alpha);
}`;
const LINE_FS = `in vec4 v_color; out vec4 fragColor; void main() { fragColor = v_color; }`;

// 地面投影点（标示航空器在地表的实际位置）
const DOT_VS = `
in vec2 a_pos; in float a_size; in vec3 a_color; in float a_alpha;
out vec4 v_color;
void main() {
  gl_Position = projectTileFor3D(a_pos, 0.0);
  gl_PointSize = a_size;
  v_color = vec4(a_color, a_alpha);
}`;
const DOT_FS = `
in vec4 v_color; out vec4 fragColor;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  fragColor = vec4(v_color.rgb, v_color.a * (1.0 - smoothstep(0.6, 1.0, d)));
}`;

// 机型图标：投影本体点与其"正北微偏点"，由二者屏幕位移求出该处的真实北向
const PLANE_VS = `
in vec2 a_pos;        // 航空器所在的 mercator XY
in vec2 a_posNorth;   // 沿正北微偏一点的 mercator XY（用于求球面上的北向）
in float a_northSign; // 高纬时改用南偏点，此处为 -1 以翻转方向
in float a_elev;
in float a_heading;   // 度
in float a_size;
in vec3 a_color;
in float a_alpha;
uniform vec2 u_viewport;   // 帧缓冲像素尺寸
out vec4 v_color;
out vec2 v_fwd;            // 机头在屏幕空间的单位方向（x 右，y 下）
void main() {
  vec4 p  = projectTileFor3D(a_pos,      a_elev);
  vec4 pN = projectTileFor3D(a_posNorth, a_elev);
  gl_Position = p;
  gl_PointSize = a_size;
  v_color = vec4(a_color, a_alpha);

  // NDC 位移 → 像素位移（y 轴翻转：NDC 向上为正，屏幕向下为正）
  vec2 ndc  = p.xy  / max(p.w,  1e-6);
  vec2 ndcN = pN.xy / max(pN.w, 1e-6);
  vec2 northPx = (ndcN - ndc) * u_viewport * vec2(0.5, -0.5) * a_northSign;

  vec2 n = length(northPx) > 1e-6 ? normalize(northPx) : vec2(0.0, -1.0);
  vec2 e = vec2(-n.y, n.x);              // 北向顺时针转 90° = 东向（屏幕 y 朝下）
  float h = radians(a_heading);
  v_fwd = n * cos(h) + e * sin(h);       // 航向角自北起顺时针
}`;
const PLANE_FS = `
uniform sampler2D u_tex;
in vec4 v_color; in vec2 v_fwd;
out vec4 fragColor;
void main() {
  // 贴图自身朝上(0,-1)，需映射到屏幕方向 v_fwd。
  // 以 (机头方向, 其右手方向) 为正交基，把片元偏移分解回贴图坐标。
  vec2 f = v_fwd;
  vec2 r = vec2(-f.y, f.x);              // 机头方向顺时针 90° = 机身右侧
  vec2 c = gl_PointCoord - 0.5;
  vec2 uv = vec2(dot(c, r), -dot(c, f)) + 0.5;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;
  vec4 t = texture(u_tex, uv);
  if (t.a < 0.04) discard;
  fragColor = vec4(v_color.rgb * t.rgb, t.a * v_color.a);
}`;

interface ProgSet {
  line: WebGLProgram | null; dot: WebGLProgram | null; plane: WebGLProgram | null;
}

function buildAircraftLayer(
  getData: () => AcDatum[],
  getShowStems: () => boolean,
  pdOut: { current: ProjectionSnapshot | null },
) {
  const variants = new Map<string, ProgSet>();
  let tex: WebGLTexture | null = null;
  let bufs: Record<string, WebGLBuffer | null> = {};
  let counts = { line: 0, dot: 0, plane: 0 };
  let lastData: AcDatum[] | null = null;

  const BUF_KEYS = [
    "linePos", "lineElev", "lineColor", "lineAlpha",
    "dotPos", "dotSize", "dotColor", "dotAlpha",
    "plPos", "plPosN", "plNSign", "plElev", "plHeading", "plSize", "plColor", "plAlpha",
  ];

  const layer: any = {
    id: AC3D_LAYER_ID,
    type: "custom",
    renderingMode: "3d",

    onAdd(_map: unknown, gl: WebGL2RenderingContext) {
      tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, makePlaneTexture());
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      for (const k of BUF_KEYS) bufs[k] = gl.createBuffer();
    },

    render(gl: WebGL2RenderingContext, options: any) {
      const data = getData();
      if (data !== lastData) { lastData = data; rebuild(gl, data); }
      if (!counts.plane) return;

      const key: string = options.shaderData?.variantName ?? "default";
      let ps = variants.get(key);
      if (!ps) {
        const prelude = options.shaderData?.vertexShaderPrelude ?? "";
        const define = options.shaderData?.define ?? "";
        ps = {
          line:  compileGlobeProgram(gl, prelude, define, LINE_VS,  LINE_FS,  "ac3d"),
          dot:   compileGlobeProgram(gl, prelude, define, DOT_VS,   DOT_FS,   "ac3d"),
          plane: compileGlobeProgram(gl, prelude, define, PLANE_VS, PLANE_FS, "ac3d"),
        };
        variants.set(key, ps);
      }

      gl.enable(gl.DEPTH_TEST);   // 与地球表面共享深度缓冲 → 球背面的航空器被正确遮挡
      gl.depthMask(true);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      const pd = options.defaultProjectionData;
      pdOut.current = snapshotProjection(pd);

      const showStems = getShowStems();

      if (showStems && ps.line && counts.line) {
        gl.useProgram(ps.line);
        setProjectionUniforms(gl, ps.line, pd);
        bindAttr(gl, ps.line, bufs.linePos!, "a_pos", 2);
        bindAttr(gl, ps.line, bufs.lineElev!, "a_elev", 1);
        bindAttr(gl, ps.line, bufs.lineColor!, "a_color", 3);
        bindAttr(gl, ps.line, bufs.lineAlpha!, "a_alpha", 1);
        gl.drawArrays(gl.LINES, 0, counts.line);
      }
      if (showStems && ps.dot && counts.dot) {
        gl.useProgram(ps.dot);
        setProjectionUniforms(gl, ps.dot, pd);
        bindAttr(gl, ps.dot, bufs.dotPos!, "a_pos", 2);
        bindAttr(gl, ps.dot, bufs.dotSize!, "a_size", 1);
        bindAttr(gl, ps.dot, bufs.dotColor!, "a_color", 3);
        bindAttr(gl, ps.dot, bufs.dotAlpha!, "a_alpha", 1);
        gl.drawArrays(gl.POINTS, 0, counts.dot);
      }
      if (ps.plane && counts.plane) {
        gl.useProgram(ps.plane);
        setProjectionUniforms(gl, ps.plane, pd);
        const uVp = gl.getUniformLocation(ps.plane, "u_viewport");
        if (uVp) gl.uniform2f(uVp, gl.drawingBufferWidth, gl.drawingBufferHeight);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        const uTex = gl.getUniformLocation(ps.plane, "u_tex");
        if (uTex) gl.uniform1i(uTex, 0);
        bindAttr(gl, ps.plane, bufs.plPos!, "a_pos", 2);
        bindAttr(gl, ps.plane, bufs.plPosN!, "a_posNorth", 2);
        bindAttr(gl, ps.plane, bufs.plNSign!, "a_northSign", 1);
        bindAttr(gl, ps.plane, bufs.plElev!, "a_elev", 1);
        bindAttr(gl, ps.plane, bufs.plHeading!, "a_heading", 1);
        bindAttr(gl, ps.plane, bufs.plSize!, "a_size", 1);
        bindAttr(gl, ps.plane, bufs.plColor!, "a_color", 3);
        bindAttr(gl, ps.plane, bufs.plAlpha!, "a_alpha", 1);
        gl.drawArrays(gl.POINTS, 0, counts.plane);
      }
    },

    onRemove(_map: unknown, gl: WebGL2RenderingContext) {
      for (const p of variants.values()) {
        if (p.line) gl.deleteProgram(p.line);
        if (p.dot) gl.deleteProgram(p.dot);
        if (p.plane) gl.deleteProgram(p.plane);
      }
      variants.clear();
      for (const b of Object.values(bufs)) if (b) gl.deleteBuffer(b);
      if (tex) gl.deleteTexture(tex);
      tex = null; bufs = {};
    },
  };

  function upload(gl: WebGL2RenderingContext, key: string, arr: Float32Array) {
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs[key]!);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.DYNAMIC_DRAW);
  }

  function rebuild(gl: WebGL2RenderingContext, data: AcDatum[]) {
    const n = data.length;
    counts = { line: n * 2, dot: n, plane: n };

    const lPos = new Float32Array(n * 4), lElev = new Float32Array(n * 2),
      lColor = new Float32Array(n * 6), lAlpha = new Float32Array(n * 2);
    const dPos = new Float32Array(n * 2), dSize = new Float32Array(n),
      dColor = new Float32Array(n * 3), dAlpha = new Float32Array(n);
    const pPos = new Float32Array(n * 2), pPosN = new Float32Array(n * 2),
      pNSign = new Float32Array(n), pElev = new Float32Array(n), pHead = new Float32Array(n),
      pSize = new Float32Array(n), pColor = new Float32Array(n * 3), pAlpha = new Float32Array(n);

    // gl_PointSize 以帧缓冲像素计，需按设备像素比放大，否则高 DPI 屏上图标只有一半大
    const dpr = Math.max(1, Math.min(4, window.devicePixelRatio || 1));

    for (let i = 0; i < n; i++) {
      const d = data[i];
      const [mx, my] = lngLatToMercXY(d.lon, d.lat);
      const [r, g, b] = hexToRGB01(d.color);

      // 正北微偏点：接近墨卡托纬度上限时改取南偏点并翻转符号
      const EPS = 0.02;
      const northward = d.lat + EPS < 84.5;
      const [nx, ny] = lngLatToMercXY(d.lon, d.lat + (northward ? EPS : -EPS));

      // 竖直连线：地面 → 航空器真实高度
      lPos[i * 4] = mx; lPos[i * 4 + 1] = my; lPos[i * 4 + 2] = mx; lPos[i * 4 + 3] = my;
      lElev[i * 2] = 0; lElev[i * 2 + 1] = d.elev;
      for (const k of [0, 1]) {
        lColor[(i * 2 + k) * 3] = r; lColor[(i * 2 + k) * 3 + 1] = g; lColor[(i * 2 + k) * 3 + 2] = b;
      }
      const la = d.sel ? 170 / 255 : 70 / 255;
      lAlpha[i * 2] = la; lAlpha[i * 2 + 1] = la;

      // 地面投影点
      dPos[i * 2] = mx; dPos[i * 2 + 1] = my;
      dSize[i] = (d.sel ? 5 : 3) * dpr;
      dColor[i * 3] = r; dColor[i * 3 + 1] = g; dColor[i * 3 + 2] = b;
      dAlpha[i] = d.sel ? 200 / 255 : 90 / 255;

      // 机型图标
      pPos[i * 2] = mx; pPos[i * 2 + 1] = my;
      pPosN[i * 2] = nx; pPosN[i * 2 + 1] = ny;
      pNSign[i] = northward ? 1 : -1;
      pElev[i] = d.elev;
      pHead[i] = d.heading;
      pSize[i] = (d.sel ? 30 : 20) * dpr;
      pColor[i * 3] = r; pColor[i * 3 + 1] = g; pColor[i * 3 + 2] = b;
      pAlpha[i] = d.sel ? 1 : 0.92;
    }

    upload(gl, "linePos", lPos); upload(gl, "lineElev", lElev);
    upload(gl, "lineColor", lColor); upload(gl, "lineAlpha", lAlpha);
    upload(gl, "dotPos", dPos); upload(gl, "dotSize", dSize);
    upload(gl, "dotColor", dColor); upload(gl, "dotAlpha", dAlpha);
    upload(gl, "plPos", pPos); upload(gl, "plPosN", pPosN); upload(gl, "plNSign", pNSign);
    upload(gl, "plElev", pElev); upload(gl, "plHeading", pHead);
    upload(gl, "plSize", pSize); upload(gl, "plColor", pColor); upload(gl, "plAlpha", pAlpha);
  }

  return layer;
}

// ── 组件 ──────────────────────────────────────────────────────────────────────

export default function Aircraft3DLayer() {
  const map = useMap();
  const aircraft = useDataStore((s) => s.aircraft);
  const selected = useDataStore((s) => s.selected);
  const setSelected = useDataStore((s) => s.setSelected);
  const projection = useMapStore((s) => s.projection);
  const showAircraft = useMapStore((s) => s.activeLayerIds.has("aircraft"));
  const acShowStems = useMapStore((s) => s.acShowStems);
  const acShowStemAlt = useMapStore((s) => s.acShowStemAlt);

  const isGlobe = projection === "globe";
  const active = isGlobe && showAircraft;

  const dataRef = useRef<AcDatum[]>([]);
  const showStemsRef = useRef(acShowStems);
  const pdRef = useRef<ProjectionSnapshot | null>(null);

  useEffect(() => { showStemsRef.current = acShowStems; }, [acShowStems]);

  // 转换为渲染用数据（引用变化即触发 GPU 缓冲重建）
  const selIcao = selected?.kind === "aircraft"
    ? String((selected.props as any)?.icao24 ?? "") : "";
  useEffect(() => {
    dataRef.current = active
      ? aircraft
        .filter((a) => a.longitude != null && a.latitude != null
          && Math.abs(a.longitude) <= 180 && Math.abs(a.latitude) <= 90)
        .map((a: AircraftPosition): AcDatum => ({
          id: a.icao24,
          lon: a.longitude, lat: a.latitude,
          // 真实比例：直接用 ADS-B 报告的高度，不做任何夸张
          elev: a.on_ground ? 0 : Math.max(0, a.altitude ?? 0),
          heading: a.heading ?? 0,
          color: aircraftBandColor(a.altitude, a.on_ground),
          sel: !!selIcao && a.icao24 === selIcao,
        }))
      : [];
    if (map && active) map.triggerRepaint();
  }, [aircraft, active, selIcao, map]);

  // 图层增删
  useEffect(() => {
    if (!map) return;
    const add = () => {
      if (!map.isStyleLoaded() || !active) return;
      if (map.getLayer(AC3D_LAYER_ID)) return;
      try {
        map.addLayer(buildAircraftLayer(
          () => dataRef.current, () => showStemsRef.current, pdRef,
        ) as any);
      } catch { /* */ }
    };
    const remove = () => { try { if (map.getLayer(AC3D_LAYER_ID)) map.removeLayer(AC3D_LAYER_ID); } catch { /* */ } };
    if (!active) { remove(); return; }
    add();
    map.on("styledata", add);
    map.on("idle", add);
    return () => { map.off("styledata", add); map.off("idle", add); remove(); };
  }, [map, active]);

  useEffect(() => { if (map && active) map.triggerRepaint(); }, [map, active, acShowStems]);

  // 点击拾取：三维模式下二维符号图层被隐藏，queryRenderedFeatures 取不到航班，
  // 故在此以地面点屏幕坐标做近似命中（本组件的 click handler 在 MapInteractions 之后
  // 注册，因此会覆盖其"点空白→天气"的结果）。
  useEffect(() => {
    if (!map || !active) return;
    const onClick = (e: maplibregl.MapMouseEvent) => {
      const data = dataRef.current;
      if (!data.length) return;
      const p = e.point;
      let best: AcDatum | null = null;
      let bestD = 18 * 18;
      for (const d of data) {
        const sp = map.project([d.lon, d.lat]);
        const dx = sp.x - p.x, dy = sp.y - p.y;
        const dd = dx * dx + dy * dy;
        if (dd < bestD) { bestD = dd; best = d; }
      }
      if (!best) return;
      const a = aircraft.find((x) => x.icao24 === best!.id);
      if (!a) return;
      acPick.t = Date.now();
      setSelected({
        kind: "aircraft",
        props: {
          icao24: a.icao24, callsign: a.callsign?.trim(), country: a.origin_country,
          altitude: a.altitude, velocity: a.velocity, heading: a.heading,
          vertical_rate: a.vertical_rate, squawk: a.squawk, on_ground: a.on_ground ? 1 : 0,
          _lat: a.latitude, _lon: a.longitude,
        },
      });
    };
    map.on("click", onClick);
    return () => { map.off("click", onClick); };
  }, [map, active, aircraft, setSelected]);

  // ── 高度标注（连线中点）────────────────────────────────────────────────────
  // 与卫星层同法：在 JS 侧重算 projectTileFor3D 得到中点屏幕坐标。
  // 差别在于航空器可达数千架，必须限制数量，否则 DOM 节点会拖垮渲染。
  const labelHostRef = useRef<HTMLDivElement | null>(null);
  const labelElsRef = useRef<Map<string, HTMLDivElement>>(new Map());

  useEffect(() => {
    if (!map) return;
    const host = document.createElement("div");
    host.style.cssText = "position:absolute; inset:0; pointer-events:none; overflow:hidden; z-index:1;";
    map.getContainer().appendChild(host);
    labelHostRef.current = host;
    return () => { host.remove(); labelHostRef.current = null; };
  }, [map]);

  useEffect(() => {
    if (!map) return;
    const on = active && acShowStems && acShowStemAlt;
    const els = labelElsRef.current;
    const clearAll = () => { for (const el of els.values()) el.remove(); els.clear(); };
    if (!on) { clearAll(); return; }

    const update = () => {
      const host = labelHostRef.current;
      const pd = pdRef.current;
      if (!host || !pd) return;
      if (map.getZoom() < LABEL_MIN_ZOOM) { clearAll(); return; }

      const cw = map.getContainer().clientWidth, ch = map.getContainer().clientHeight;
      const center = map.getCenter();
      const centerSphere = projectToSphere(...lngLatToMercXY(center.lng, center.lat), pd.tileMercatorCoords);
      const cx = cw / 2, cy = ch / 2;

      // 先算出屏幕内的候选，再按到画面中心的距离取前 N 个
      const cands: { d: AcDatum; x: number; y: number; r2: number }[] = [];
      for (const d of dataRef.current) {
        if (d.elev <= 0) continue;                       // 地面航空器无高度可标
        const [mx, my] = lngLatToMercXY(d.lon, d.lat);
        const sphereAtGround = projectToSphere(mx, my, pd.tileMercatorCoords);
        const clip = projectTileFor3D_JS(mx, my, d.elev / 2, pd);   // 连线中点
        const pt = clipToContainerPx(clip, cw, ch, sphereAtGround, centerSphere);
        if (!pt || pt.x < 0 || pt.y < 0 || pt.x > cw || pt.y > ch) continue;
        const r2 = (pt.x - cx) ** 2 + (pt.y - cy) ** 2;
        cands.push({ d, x: pt.x, y: pt.y, r2 });
      }
      cands.sort((a, b) => a.r2 - b.r2);
      const keep = cands.slice(0, MAX_LABELS);

      const seen = new Set<string>();
      for (const c of keep) {
        seen.add(c.d.id);
        let el = els.get(c.d.id);
        if (!el) {
          el = document.createElement("div");
          el.style.cssText = "position:absolute; font-size:9px; font-family:var(--font-mono,monospace); "
            + "color:#cfe3ff; text-shadow:0 0 3px #000, 0 0 3px #000, 0 1px 2px #000; "
            + "white-space:nowrap; transform:translate(-50%,-50%); will-change:transform;";
          host.appendChild(el);
          els.set(c.d.id, el);
        }
        el.style.left = `${c.x}px`;
        el.style.top = `${c.y}px`;
        const label = `${Math.round(c.d.elev).toLocaleString("zh-CN")} m`;
        if (el.textContent !== label) el.textContent = label;
      }
      for (const [id, el] of els) {
        if (!seen.has(id)) { el.remove(); els.delete(id); }
      }
    };

    update();
    map.on("render", update);
    return () => { map.off("render", update); clearAll(); };
  }, [map, active, acShowStems, acShowStemAlt]);

  return null;
}
