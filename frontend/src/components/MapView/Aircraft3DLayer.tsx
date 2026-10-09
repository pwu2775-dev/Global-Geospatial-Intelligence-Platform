import { aircraftProvenance } from "../../utils/localTargets";
import { useDisplayedAircraft } from "../../hooks/useDisplayedTargets";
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
 * 2) 姿态。图标是**平贴地面的贴片**，随俯仰透视压缩，而非正对相机的广告牌。
 *    这里不能用 gl.POINTS —— 点精灵在 WebGL 中恒为屏幕对齐的方块，压低视角时
 *    会出现"飞机竖起来面向观察者"的错误观感。二维符号层用的是
 *    icon-rotation-alignment:"map"（icon-pitch-alignment 默认 auto 随之亦为 map），
 *    故此处改为在航空器所处的局部切平面内构造四边形（两个三角形），复现同样行为。
 *
 *    偏移量直接在墨卡托空间构造。墨卡托是保角投影，局部方位角与球面方位角一致，
 *    因此航向天然正确，无需先求"北向在屏幕上指向何方"。
 */

import { useEffect, useRef, useState, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap, aircraftBandColor } from "./MapView";
import { useDataStore } from "../../store/dataStore";
import { useMapStore } from "../../store/mapStore";
import type { AircraftPosition } from "../../types";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";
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
/** 图标目标屏幕边长（CSS 像素），与二维符号层观感对齐（24px 图标 × icon-size 0.8）。 */
const ICON_PX = 22;

/** 高于此高度无需查询地形：全球最高点约 8850 m，之上不可能低于地表。 */
const TERRAIN_CHECK_CEILING = 9000;

interface AcDatum {
  id: string;              // icao24
  lon: number; lat: number;
  elev: number;            // 航空器所在海拔（米，含地形贴合修正）
  groundElev: number;      // 其正下方地表海拔（米）——竖直连线的起点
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

// 地面投影点（标示航空器在地表的实际位置；开启三维地形时须落在地表而非海平面）
const DOT_VS = `
in vec2 a_pos; in float a_elev; in float a_size; in vec3 a_color; in float a_alpha;
out vec4 v_color;
void main() {
  gl_Position = projectTileFor3D(a_pos, a_elev);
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

// 机型图标：在航空器所处的局部切平面内构造一个四边形（两个三角形），平贴于地面。
//
// 不能用 gl.POINTS：点精灵在 WebGL 中恒为屏幕对齐的方块，永远正对相机——俯仰视角下
// 会出现"飞机竖着面向观察者"的错误观感。二维符号层用的是 icon-rotation-alignment:"map"
// （icon-pitch-alignment 默认 auto 随之亦为 map），图标平贴地面并随俯仰透视压缩，
// 此处必须复现同样的行为。
//
// 另一个好处：偏移量直接在墨卡托空间构造，而墨卡托是**保角**投影，
// 局部方位角与球面方位角一致，故航向天然正确——不再需要先求"北向在屏幕上的方向"。
const PLANE_VS = `
in vec2 a_pos;        // 航空器所在的 mercator XY
in float a_elev;
in float a_heading;   // 度，0=正北，顺时针
in vec2 a_corner;     // 图标自身坐标系下的角点 (右, 前)，取值 ±0.5
in float a_scale;     // 相对倍率（选中时放大）
in vec3 a_color;
in float a_alpha;
uniform float u_iconMerc;   // 图标边长，mercator 单位（按缩放级别换算自像素尺寸）
out vec2 v_uv;
out vec4 v_color;
void main() {
  float h = radians(a_heading);
  float ch = cos(h), sh = sin(h);
  vec2 c = a_corner * (u_iconMerc * a_scale);
  // 局部切平面 → 墨卡托：x 轴朝东，y 轴朝南
  //   机头方向(前) = (sin h, -cos h)，机身右侧 = (cos h, sin h)
  vec2 off = vec2(c.x * ch + c.y * sh,
                  c.x * sh - c.y * ch);
  gl_Position = projectTileFor3D(a_pos + off, a_elev);
  // 贴图机头朝上（v=0 为顶边），故前向 +0.5 对应 v=0
  v_uv = vec2(a_corner.x + 0.5, 0.5 - a_corner.y);
  v_color = vec4(a_color, a_alpha);
}`;
const PLANE_FS = `
uniform sampler2D u_tex;
in vec2 v_uv; in vec4 v_color;
out vec4 fragColor;
void main() {
  vec4 t = texture(u_tex, v_uv);
  if (t.a < 0.04) discard;
  // 贴图 RGB 承载明暗：白色机身被染成高度分级色，黑色描边保持为黑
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
    "dotPos", "dotElev", "dotSize", "dotColor", "dotAlpha",
    "plPos", "plElev", "plHeading", "plCorner", "plScale", "plColor", "plAlpha",
  ];

  /** 图标四边形的 6 个顶点，坐标为 (右, 前)，取值 ±0.5 */
  const QUAD: [number, number][] = [
    [-0.5, -0.5], [0.5, -0.5], [0.5, 0.5],
    [-0.5, -0.5], [0.5, 0.5], [-0.5, 0.5],
  ];

  let mapRef: maplibregl.Map | null = null;

  const layer: any = {
    id: AC3D_LAYER_ID,
    type: "custom",
    renderingMode: "3d",

    onAdd(m: maplibregl.Map, gl: WebGL2RenderingContext) {
      mapRef = m;   // 每帧需据当前缩放把图标像素尺寸换算成 mercator 单位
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
        bindAttr(gl, ps.dot, bufs.dotElev!, "a_elev", 1);
        bindAttr(gl, ps.dot, bufs.dotSize!, "a_size", 1);
        bindAttr(gl, ps.dot, bufs.dotColor!, "a_color", 3);
        bindAttr(gl, ps.dot, bufs.dotAlpha!, "a_alpha", 1);
        gl.drawArrays(gl.POINTS, 0, counts.dot);
      }
      if (ps.plane && counts.plane) {
        gl.useProgram(ps.plane);
        setProjectionUniforms(gl, ps.plane, pd);
        // 图标目标像素尺寸 → mercator 单位。整个世界宽度在当前缩放下占
        // 512·2^zoom 像素（MapLibre 的 zoom 约定），故 N 像素 = N/(512·2^zoom) mercator。
        // 与纬度无关：墨卡托空间内的等尺寸即屏幕上的等尺寸。
        const zoom = mapRef?.getZoom() ?? 3;
        const uIcon = gl.getUniformLocation(ps.plane, "u_iconMerc");
        if (uIcon) gl.uniform1f(uIcon, ICON_PX / (512 * Math.pow(2, zoom)));
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        const uTex = gl.getUniformLocation(ps.plane, "u_tex");
        if (uTex) gl.uniform1i(uTex, 0);
        bindAttr(gl, ps.plane, bufs.plPos!, "a_pos", 2);
        bindAttr(gl, ps.plane, bufs.plElev!, "a_elev", 1);
        bindAttr(gl, ps.plane, bufs.plHeading!, "a_heading", 1);
        bindAttr(gl, ps.plane, bufs.plCorner!, "a_corner", 2);
        bindAttr(gl, ps.plane, bufs.plScale!, "a_scale", 1);
        bindAttr(gl, ps.plane, bufs.plColor!, "a_color", 3);
        bindAttr(gl, ps.plane, bufs.plAlpha!, "a_alpha", 1);

        // 地面航空器的图标与地表共面，直接绘制必然深度冲突（表现为图标被地面"啃掉"一半）。
        // 用多边形偏移在深度空间把贴片朝相机方向推一点点——世界坐标不变，
        // 高度读数仍然真实，这是贴花(decal)渲染的标准做法。
        gl.enable(gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(-2, -100);
        gl.drawArrays(gl.TRIANGLES, 0, counts.plane);
        gl.polygonOffset(0, 0);
        gl.disable(gl.POLYGON_OFFSET_FILL);   // 复原，避免影响 MapLibre 后续绘制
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
      tex = null; bufs = {}; mapRef = null;
    },
  };

  function upload(gl: WebGL2RenderingContext, key: string, arr: Float32Array) {
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs[key]!);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.DYNAMIC_DRAW);
  }

  function rebuild(gl: WebGL2RenderingContext, data: AcDatum[]) {
    const n = data.length;
    const V = QUAD.length;               // 每架航空器 6 个顶点（两个三角形）
    counts = { line: n * 2, dot: n, plane: n * V };

    const lPos = new Float32Array(n * 4), lElev = new Float32Array(n * 2),
      lColor = new Float32Array(n * 6), lAlpha = new Float32Array(n * 2);
    const dPos = new Float32Array(n * 2), dElev = new Float32Array(n), dSize = new Float32Array(n),
      dColor = new Float32Array(n * 3), dAlpha = new Float32Array(n);
    const pPos = new Float32Array(n * V * 2), pElev = new Float32Array(n * V),
      pHead = new Float32Array(n * V), pCorner = new Float32Array(n * V * 2),
      pScale = new Float32Array(n * V), pColor = new Float32Array(n * V * 3),
      pAlpha = new Float32Array(n * V);

    // 地面点仍用点精灵（圆点从任何角度看都一样，无朝向问题）；
    // gl_PointSize 以帧缓冲像素计，需按设备像素比放大。
    const dpr = Math.max(1, Math.min(4, window.devicePixelRatio || 1));

    for (let i = 0; i < n; i++) {
      const d = data[i];
      const [mx, my] = lngLatToMercXY(d.lon, d.lat);
      const [r, g, b] = hexToRGB01(d.color);

      // 竖直连线：起点取正下方**地表**高程而非海平面，
      // 否则山区上空的连线会从海拔 0 起画、直接穿过山体。
      lPos[i * 4] = mx; lPos[i * 4 + 1] = my; lPos[i * 4 + 2] = mx; lPos[i * 4 + 3] = my;
      lElev[i * 2] = d.groundElev; lElev[i * 2 + 1] = d.elev;
      for (const k of [0, 1]) {
        lColor[(i * 2 + k) * 3] = r; lColor[(i * 2 + k) * 3 + 1] = g; lColor[(i * 2 + k) * 3 + 2] = b;
      }
      const la = d.sel ? 170 / 255 : 70 / 255;
      lAlpha[i * 2] = la; lAlpha[i * 2 + 1] = la;

      // 地面投影点
      dPos[i * 2] = mx; dPos[i * 2 + 1] = my;
      dElev[i] = d.groundElev;
      dSize[i] = (d.sel ? 5 : 3) * dpr;
      dColor[i * 3] = r; dColor[i * 3 + 1] = g; dColor[i * 3 + 2] = b;
      dAlpha[i] = d.sel ? 200 / 255 : 90 / 255;

      // 机型图标：同一架的 6 个顶点共享位置/航向/颜色，只有角点不同
      const scale = d.sel ? 1.5 : 1;
      const alpha = d.sel ? 1 : 0.92;
      for (let v = 0; v < V; v++) {
        const k = i * V + v;
        pPos[k * 2] = mx; pPos[k * 2 + 1] = my;
        pElev[k] = d.elev;
        pHead[k] = d.heading;
        pCorner[k * 2] = QUAD[v][0]; pCorner[k * 2 + 1] = QUAD[v][1];
        pScale[k] = scale;
        pColor[k * 3] = r; pColor[k * 3 + 1] = g; pColor[k * 3 + 2] = b;
        pAlpha[k] = alpha;
      }
    }

    upload(gl, "linePos", lPos); upload(gl, "lineElev", lElev);
    upload(gl, "lineColor", lColor); upload(gl, "lineAlpha", lAlpha);
    upload(gl, "dotPos", dPos); upload(gl, "dotElev", dElev); upload(gl, "dotSize", dSize);
    upload(gl, "dotColor", dColor); upload(gl, "dotAlpha", dAlpha);
    upload(gl, "plPos", pPos); upload(gl, "plElev", pElev); upload(gl, "plHeading", pHead);
    upload(gl, "plCorner", pCorner); upload(gl, "plScale", pScale);
    upload(gl, "plColor", pColor); upload(gl, "plAlpha", pAlpha);
  }

  return layer;
}

// ── 组件 ──────────────────────────────────────────────────────────────────────

export default function Aircraft3DLayer() {
  const map = useMap();
  const aircraft = useDisplayedAircraft();
  const selected = useDataStore((s) => s.selected);
  const setSelected = useDataStore((s) => s.setSelected);
  const projection = useMapStore((s) => s.projection);
  const showAircraft = useMapStore((s) => (s.activeLayerIds.has("aircraft") || s.activeLayerIds.has("aircraft-local")));
  const acShowStems = useMapStore((s) => s.acShowStems);
  const acShowStemAlt = useMapStore((s) => s.acShowStemAlt);
  const terrain3d = useMapStore((s) => s.activeLayerIds.has("terrain-3d"));

  const isGlobe = projection === "globe";
  const active = isGlobe && showAircraft;

  const dataRef = useRef<AcDatum[]>([]);
  const showStemsRef = useRef(acShowStems);
  const pdRef = useRef<ProjectionSnapshot | null>(null);

  useEffect(() => { showStemsRef.current = acShowStems; }, [acShowStems]);

  // 转换为渲染用数据（引用变化即触发 GPU 缓冲重建）
  const selIcao = selected?.kind === "aircraft"
    ? String((selected.props as any)?.icao24 ?? "") : "";

  // 开启三维地形后地表不再是海平面，需按实际地表高程摆放，否则机场里的
  // 航空器会陷进地形。地形瓦片异步加载，故 idle 时重算一次（见下方 effect）。
  const [terrainEpoch, setTerrainEpoch] = useState(0);

  useEffect(() => {
    dataRef.current = active
      ? aircraft
        .filter((a) => a.longitude != null && a.latitude != null
          && Math.abs(a.longitude) <= 180 && Math.abs(a.latitude) <= 90)
        .map((a: AircraftPosition): AcDatum => {
          // 真实比例：ADS-B 报告的是海压高度（相对海平面），不做任何夸张
          const reported = a.on_ground ? 0 : Math.max(0, a.altitude ?? 0);

          // 只有可能低于地表的才查询地形——高空航班无需承担这次 DEM 查找
          let ground = 0;
          if (map && reported < TERRAIN_CHECK_CEILING) {
            // 未启用地形时返回 null，此时地表即海平面，0 正确
            // 启用时返回值**已含地形夸张系数**，正是渲染面的高度
            ground = map.queryTerrainElevation([a.longitude, a.latitude]) ?? 0;
          }

          return {
            id: a.icao24,
            lon: a.longitude, lat: a.latitude,
            // 地面航空器直接坐落在地表；空中航空器取二者较大值，
            // 避免低空航班（或地形被夸张后）穿进山体
            elev: a.on_ground ? ground : Math.max(reported, ground),
            groundElev: ground,
            heading: a.heading ?? 0,
            color: aircraftBandColor(a.altitude, a.on_ground),
            sel: !!selIcao && a.icao24 === selIcao,
          };
        })
      : [];
    if (map && active) map.triggerRepaint();
  }, [aircraft, active, selIcao, map, terrainEpoch]);

  // 地形瓦片异步加载：首次取数时 queryTerrainElevation 往往还返回 0，
  // 待地形就绪后需重算一次高程，否则机场里的航空器会一直贴在海平面上。
  useEffect(() => {
    if (!map || !active || !terrain3d) return;
    let last = 0;
    const onIdle = () => {
      const now = Date.now();
      if (now - last < 2000) return;   // 节流：idle 在每次交互后都会触发
      last = now;
      setTerrainEpoch((e) => e + 1);
    };
    map.on("idle", onIdle);
    return () => { map.off("idle", onIdle); };
  }, [map, active, terrain3d]);

  // 图层增删：add 内部自行判断 active，故幂等且可安全交给中央调度器；
  // active 本身是 add 的依赖，切换时 add 引用变化会触发调度器立即重跑一次。
  const add = useCallback(() => {
    if (!map || !styleReady(map) || !active) return;
    if (map.getLayer(AC3D_LAYER_ID)) return;
    try {
      map.addLayer(buildAircraftLayer(
        () => dataRef.current, () => showStemsRef.current, pdRef,
      ) as any);
    } catch { /* */ }
  }, [map, active]);
  useReconcile(map, add);

  useEffect(() => {
    if (!map) return;
    if (!active) { try { if (map.getLayer(AC3D_LAYER_ID)) map.removeLayer(AC3D_LAYER_ID); } catch { /* */ } }
    return () => { try { if (map.getLayer(AC3D_LAYER_ID)) map.removeLayer(AC3D_LAYER_ID); } catch { /* */ } };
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
          ...aircraftProvenance(a),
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
        // 离地高度（AGL）为 0 的（地面航空器）无高度可标
        const agl = d.elev - d.groundElev;
        if (agl <= 1) continue;
        const [mx, my] = lngLatToMercXY(d.lon, d.lat);
        const sphereAtGround = projectToSphere(mx, my, pd.tileMercatorCoords);
        // 连线中点：起点是地表而非海平面，中点须据此取
        const clip = projectTileFor3D_JS(mx, my, (d.groundElev + d.elev) / 2, pd);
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
        // 标注离地高度（AGL）：与连线长度一致，读数与所见即所得
        const label = `${Math.round(c.d.elev - c.d.groundElev).toLocaleString("zh-CN")} m`;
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
