/**
 * 三维航天器层 —— 原生 MapLibre 自定义 WebGL 图层，仅在三维地球模式下生效。
 *
 * 为什么不用 deck.gl：此前用 deck.gl 的 MapboxOverlay(interleaved) 渲染卫星，
 * deck.gl 官方称"完整支持 MapLibre globe 投影"，但那主要覆盖贴地表面(海拔=0)的点；
 * 卫星带真实海拔，globe 模式下这类离地悬浮点需要沿"球心→该点"的径向方向偏移，而不是
 * 沿平面地图的垂直方向偏移——deck.gl 对此未做修正，俯仰角/方位角变化时会看到卫星
 * 相对地球表面漂移错位。
 *
 * 修复方式：改用 MapLibre v5 官方为自定义图层暴露的 globe 感知投影 API——渲染回调
 * 每帧提供 shaderData.vertexShaderPrelude（注入 projectTile / projectTileFor3D 着色器
 * 函数）与 defaultProjectionData（对应 uniform：u_projection_matrix /
 * u_projection_tile_mercator_coords / u_projection_clipping_plane /
 * u_projection_transition / u_projection_fallback_matrix），在着色器内用
 * projectTileFor3D(mercatorXY, 海拔米) 正确处理 globe 曲率下的径向偏移。
 * 要求 WebGL2（GLSL ES 3.00, #version 300 es，MapLibre v5 默认上下文即满足）。
 *
 * 数据由 SatelliteLayer 每帧推算后经 dataStore.sat3d 发布，避免重复 SGP4 计算。
 */

import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useDataStore } from "../../store/dataStore";
import { useMapStore } from "../../store/mapStore";

// 供 MapInteractions 协调点击优先级（避免三维选星后被"点空白→天气"覆盖）
export const satPick = { t: 0 };

const SAT_LAYER_ID = "ggip-sat3d";

interface SatDatum {
  lon: number; lat: number; altKm: number; color: string; norad: string; name: string; sel: boolean;
}

function hexToRGB01(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

// 经纬度 → 全球 Web Mercator [0,1] 平方坐标（与 MapLibre 内部约定一致）
function lngLatToMercXY(lon: number, lat: number): [number, number] {
  const c = maplibregl.MercatorCoordinate.fromLngLat({ lng: lon, lat });
  return [c.x, c.y];
}

// ── 在 JS 侧复刻 MapLibre 注入的 projectTileFor3D 着色器数学 ─────────────────────
// 用途：连线中点的高度标签需要"这条线中点在屏幕上的位置"，而这条线本身是在 GPU 着色器里
// 用 projectTileFor3D 画的（globe 曲率下的径向偏移），无法从 JS 直接读取其屏幕坐标。
// 故照抄该函数的公式（已从 maplibre-gl 打包源码核对）在 CPU 上重算一遍，与渲染结果严格一致。
const GLOBE_RADIUS = 6371008.8;   // 与着色器内 #define GLOBE_RADIUS 一致

function mat4MulVec4(m: Float64Array, v: [number, number, number, number]): [number, number, number, number] {
  const [x, y, z, w] = v;   // m 为列主序 4x4（WebGL 标准布局）
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12] * w,
    m[1] * x + m[5] * y + m[9] * z + m[13] * w,
    m[2] * x + m[6] * y + m[10] * z + m[14] * w,
    m[3] * x + m[7] * y + m[11] * z + m[15] * w,
  ];
}

function projectToSphere(mx: number, my: number, tile: [number, number, number, number]): [number, number, number] {
  const mercX = tile[0] + tile[2] * mx;
  const mercY = tile[1] + tile[3] * my;
  const sx = mercX * Math.PI * 2 + Math.PI;
  const sy = 2 * Math.atan(Math.exp(Math.PI - mercY * Math.PI * 2)) - Math.PI * 0.5;
  const len = Math.cos(sy);
  return [Math.sin(sx) * len, Math.sin(sy), Math.cos(sx) * len];
}

/** 返回裁剪空间坐标 [x,y,z,w]；对应 projectTileFor3D(vec2 mercXY, float elevationMeters)。 */
function projectTileFor3D_JS(mx: number, my: number, elevation: number, pd: ProjectionSnapshot): [number, number, number, number] {
  const sphere = projectToSphere(mx, my, pd.tileMercatorCoords);
  const scale = 1 + elevation / GLOBE_RADIUS;
  const globeClip = mat4MulVec4(pd.mainMatrix, [sphere[0] * scale, sphere[1] * scale, sphere[2] * scale, 1]);
  if (pd.projectionTransition > 0.999) return globeClip;
  const fallbackClip = mat4MulVec4(pd.fallbackMatrix, [mx, my, elevation, 1]);
  const t = pd.projectionTransition;
  return [
    fallbackClip[0] * (1 - t) + globeClip[0] * t,
    fallbackClip[1] * (1 - t) + globeClip[1] * t,
    fallbackClip[2] * (1 - t) + globeClip[2] * t,
    fallbackClip[3] * (1 - t) + globeClip[3] * t,
  ];
}

/** 裁剪空间 → 容器 CSS 像素坐标；behind-camera 或明显在地球背面时返回 null（不显示标签）。 */
function clipToContainerPx(
  clip: [number, number, number, number], cw: number, ch: number,
  sphereForVisibility: [number, number, number], centerSphere: [number, number, number],
): { x: number; y: number } | null {
  if (clip[3] <= 0) return null;                              // 相机背后
  // 粗略背面剔除：与当前地图中心点的大圆夹角超过 90° 视为在地球背面（不精确，但足够避免标签穿透地球悬浮）
  const dot = sphereForVisibility[0] * centerSphere[0] + sphereForVisibility[1] * centerSphere[1] + sphereForVisibility[2] * centerSphere[2];
  if (dot < -0.05) return null;
  const ndcX = clip[0] / clip[3], ndcY = clip[1] / clip[3];
  return { x: (ndcX * 0.5 + 0.5) * cw, y: (1 - (ndcY * 0.5 + 0.5)) * ch };
}

// ── 角框 reticle 贴图（军事雷达感，四角括号）───────────────────────────────────
function makeReticleCanvas(): HTMLCanvasElement {
  const s = 64;
  const cv = document.createElement("canvas"); cv.width = s; cv.height = s;
  const ctx = cv.getContext("2d")!;
  ctx.strokeStyle = "#fff"; ctx.lineWidth = 4; ctx.lineCap = "square";
  const a = 6, b = s - 6, arm = 16;
  ctx.beginPath();
  ctx.moveTo(a, a + arm); ctx.lineTo(a, a); ctx.lineTo(a + arm, a);
  ctx.moveTo(b - arm, a); ctx.lineTo(b, a); ctx.lineTo(b, a + arm);
  ctx.moveTo(b, b - arm); ctx.lineTo(b, b); ctx.lineTo(b - arm, b);
  ctx.moveTo(a + arm, b); ctx.lineTo(a, b); ctx.lineTo(a, b - arm);
  ctx.stroke();
  return cv;
}

// ── 通用：编译一个使用 MapLibre 注入 prelude 的 program ────────────────────────
function compile(gl: WebGL2RenderingContext, prelude: string, define: string, vsBody: string, fsBody: string): WebGLProgram | null {
  const vsSrc = `#version 300 es\n${prelude}\n${define}\n${vsBody}`;
  const fsSrc = `#version 300 es\nprecision mediump float;\n${fsBody}`;
  const vs = gl.createShader(gl.VERTEX_SHADER)!;
  gl.shaderSource(vs, vsSrc); gl.compileShader(vs);
  if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
    console.warn("[sat3d] vertex shader compile failed:", gl.getShaderInfoLog(vs));
    return null;
  }
  const fs = gl.createShader(gl.FRAGMENT_SHADER)!;
  gl.shaderSource(fs, fsSrc); gl.compileShader(fs);
  if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
    console.warn("[sat3d] fragment shader compile failed:", gl.getShaderInfoLog(fs));
    return null;
  }
  const prog = gl.createProgram()!;
  gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.warn("[sat3d] program link failed:", gl.getProgramInfoLog(prog));
    return null;
  }
  return prog;
}

// 三个 draw pass 各自的 main()：均以 a_pos(mercXY) + a_elev(米) 通过 projectTileFor3D 定位
const LINE_VS = `
in vec2 a_pos; in float a_elev; in vec3 a_color; in float a_alpha;
out vec4 v_color;
void main() {
  gl_Position = projectTileFor3D(a_pos, a_elev);
  v_color = vec4(a_color, a_alpha);
}`;
const LINE_FS = `in vec4 v_color; out vec4 fragColor; void main() { fragColor = v_color; }`;

// 圆点（用于辉光光晕 + 主点，二者共用同一着色器，靠 a_stroke 开关描边）
const CIRCLE_VS = `
in vec2 a_pos; in float a_elev; in float a_size; in vec3 a_fill; in float a_fillA;
in vec3 a_line; in float a_lineA; in float a_innerFrac; in float a_stroke;
out vec4 v_fill; out vec4 v_line; out float v_inner; out float v_stroke;
void main() {
  gl_Position = projectTileFor3D(a_pos, a_elev);
  gl_PointSize = a_size;
  v_fill = vec4(a_fill, a_fillA);
  v_line = vec4(a_line, a_lineA);
  v_inner = a_innerFrac;
  v_stroke = a_stroke;
}`;
const CIRCLE_FS = `
in vec4 v_fill; in vec4 v_line; in float v_inner; in float v_stroke;
out vec4 fragColor;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;               // 0=中心 1=边缘
  if (d > 1.0) discard;
  float edge = 1.0 - smoothstep(0.82, 1.0, d);
  vec4 col = (v_stroke > 0.5 && d > v_inner) ? v_line : v_fill;
  fragColor = vec4(col.rgb, col.a * edge);
}`;

// 角框 reticle（贴图采样）
const ICON_VS = `
in vec2 a_pos; in float a_elev; in float a_size; in vec3 a_color; in float a_alpha;
out vec4 v_color;
void main() {
  gl_Position = projectTileFor3D(a_pos, a_elev);
  gl_PointSize = a_size;
  v_color = vec4(a_color, a_alpha);
}`;
const ICON_FS = `
uniform sampler2D u_tex; in vec4 v_color; out vec4 fragColor;
void main() {
  float m = texture(u_tex, gl_PointCoord).a;
  if (m < 0.05) discard;
  fragColor = vec4(v_color.rgb, v_color.a * m);
}`;

interface ProgSet {
  line: WebGLProgram | null; circle: WebGLProgram | null; icon: WebGLProgram | null;
}

// 每帧从 MapLibre 提供的 defaultProjectionData 设置标准投影 uniform
function setProjectionUniforms(gl: WebGL2RenderingContext, prog: WebGLProgram, pd: any) {
  const uM = gl.getUniformLocation(prog, "u_projection_matrix");
  if (uM) gl.uniformMatrix4fv(uM, false, pd.mainMatrix);
  const uTile = gl.getUniformLocation(prog, "u_projection_tile_mercator_coords");
  if (uTile) gl.uniform4fv(uTile, pd.tileMercatorCoords);
  const uClip = gl.getUniformLocation(prog, "u_projection_clipping_plane");
  if (uClip) gl.uniform4fv(uClip, pd.clippingPlane);
  const uTrans = gl.getUniformLocation(prog, "u_projection_transition");
  if (uTrans) gl.uniform1f(uTrans, pd.projectionTransition);
  const uFall = gl.getUniformLocation(prog, "u_projection_fallback_matrix");
  if (uFall) gl.uniformMatrix4fv(uFall, false, pd.fallbackMatrix);
}

function bindAttr(gl: WebGL2RenderingContext, prog: WebGLProgram, buf: WebGLBuffer, name: string, size: number) {
  const loc = gl.getAttribLocation(prog, name);
  if (loc < 0) return;
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
}

// 每帧渲染用到的 globe 投影 uniform 快照（供组件外的标签定位复用，见下方 projectElevated）
export interface ProjectionSnapshot {
  mainMatrix: Float64Array; fallbackMatrix: Float64Array;
  tileMercatorCoords: [number, number, number, number]; projectionTransition: number;
}

function buildSatLayer(getData: () => SatDatum[], getShowStems: () => boolean, pdOut: { current: ProjectionSnapshot | null }) {
  const variants = new Map<string, ProgSet>();
  let tex: WebGLTexture | null = null;
  let bufs: Record<string, WebGLBuffer | null> = {};
  let counts = { line: 0, circle: 0, icon: 0 };
  let dataVersion = -1;
  let lastData: SatDatum[] = [];

  const layer: any = {
    id: SAT_LAYER_ID,
    type: "custom",
    renderingMode: "3d",

    onAdd(_map: unknown, gl: WebGL2RenderingContext) {
      tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, makeReticleCanvas());
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      for (const k of ["linePos", "lineElev", "lineColor", "lineAlpha",
        "circPos", "circElev", "circSize", "circFill", "circFillA", "circLine", "circLineA", "circInner", "circStroke",
        "iconPos", "iconElev", "iconSize", "iconColor", "iconAlpha"]) {
        bufs[k] = gl.createBuffer();
      }
    },

    render(gl: WebGL2RenderingContext, options: any) {
      const data = getData();
      // 数据引用变化才重建缓冲区（sat3d 由外部按帧率节流更新，这里不必每帧重建）
      if (data !== lastData) {
        lastData = data;
        dataVersion++;
        rebuild(gl, data);
      }
      if (!counts.line && !counts.circle && !counts.icon) return;

      const key: string = options.shaderData?.variantName ?? "default";
      let ps = variants.get(key);
      if (!ps) {
        const prelude = options.shaderData?.vertexShaderPrelude ?? "";
        const define = options.shaderData?.define ?? "";
        ps = {
          line: compile(gl, prelude, define, LINE_VS, LINE_FS),
          circle: compile(gl, prelude, define, CIRCLE_VS, CIRCLE_FS),
          icon: compile(gl, prelude, define, ICON_VS, ICON_FS),
        };
        variants.set(key, ps);
      }

      gl.enable(gl.DEPTH_TEST);           // 与地球表面共享深度缓冲，球背面卫星被正确遮挡
      gl.depthMask(true);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      const pd = options.defaultProjectionData;
      // 深拷贝（MapLibre 可能在下一帧复用/覆写同一个 scratch 对象，不能只存引用）
      pdOut.current = {
        mainMatrix: Float64Array.from(pd.mainMatrix),
        fallbackMatrix: Float64Array.from(pd.fallbackMatrix),
        tileMercatorCoords: [...pd.tileMercatorCoords] as [number, number, number, number],
        projectionTransition: pd.projectionTransition,
      };

      if (ps.line && counts.line && getShowStems()) {
        gl.useProgram(ps.line);
        setProjectionUniforms(gl, ps.line, pd);
        bindAttr(gl, ps.line, bufs.linePos!, "a_pos", 2);
        bindAttr(gl, ps.line, bufs.lineElev!, "a_elev", 1);
        bindAttr(gl, ps.line, bufs.lineColor!, "a_color", 3);
        bindAttr(gl, ps.line, bufs.lineAlpha!, "a_alpha", 1);
        gl.drawArrays(gl.LINES, 0, counts.line);
      }
      if (ps.circle && counts.circle) {
        gl.useProgram(ps.circle);
        setProjectionUniforms(gl, ps.circle, pd);
        bindAttr(gl, ps.circle, bufs.circPos!, "a_pos", 2);
        bindAttr(gl, ps.circle, bufs.circElev!, "a_elev", 1);
        bindAttr(gl, ps.circle, bufs.circSize!, "a_size", 1);
        bindAttr(gl, ps.circle, bufs.circFill!, "a_fill", 3);
        bindAttr(gl, ps.circle, bufs.circFillA!, "a_fillA", 1);
        bindAttr(gl, ps.circle, bufs.circLine!, "a_line", 3);
        bindAttr(gl, ps.circle, bufs.circLineA!, "a_lineA", 1);
        bindAttr(gl, ps.circle, bufs.circInner!, "a_innerFrac", 1);
        bindAttr(gl, ps.circle, bufs.circStroke!, "a_stroke", 1);
        gl.drawArrays(gl.POINTS, 0, counts.circle);
      }
      if (ps.icon && counts.icon) {
        gl.useProgram(ps.icon);
        setProjectionUniforms(gl, ps.icon, pd);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        const uTex = gl.getUniformLocation(ps.icon, "u_tex");
        if (uTex) gl.uniform1i(uTex, 0);
        bindAttr(gl, ps.icon, bufs.iconPos!, "a_pos", 2);
        bindAttr(gl, ps.icon, bufs.iconElev!, "a_elev", 1);
        bindAttr(gl, ps.icon, bufs.iconSize!, "a_size", 1);
        bindAttr(gl, ps.icon, bufs.iconColor!, "a_color", 3);
        bindAttr(gl, ps.icon, bufs.iconAlpha!, "a_alpha", 1);
        gl.drawArrays(gl.POINTS, 0, counts.icon);
      }
    },

    onRemove(_map: unknown, gl: WebGL2RenderingContext) {
      for (const p of variants.values()) {
        if (p.line) gl.deleteProgram(p.line);
        if (p.circle) gl.deleteProgram(p.circle);
        if (p.icon) gl.deleteProgram(p.icon);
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

  function rebuild(gl: WebGL2RenderingContext, data: SatDatum[]) {
    const n = data.length;
    counts = { line: n * 2, circle: n * 2, icon: n };  // circle: glow + dot 各一份

    const lPos = new Float32Array(n * 2 * 2), lElev = new Float32Array(n * 2),
      lColor = new Float32Array(n * 2 * 3), lAlpha = new Float32Array(n * 2);
    const cPos = new Float32Array(n * 2 * 2), cElev = new Float32Array(n * 2),
      cSize = new Float32Array(n * 2), cFill = new Float32Array(n * 2 * 3), cFillA = new Float32Array(n * 2),
      cLine = new Float32Array(n * 2 * 3), cLineA = new Float32Array(n * 2),
      cInner = new Float32Array(n * 2), cStroke = new Float32Array(n * 2);
    const iPos = new Float32Array(n * 2), iElev = new Float32Array(n),
      iSize = new Float32Array(n), iColor = new Float32Array(n * 3), iAlpha = new Float32Array(n);

    for (let i = 0; i < n; i++) {
      const d = data[i];
      const [mx, my] = lngLatToMercXY(d.lon, d.lat);
      const elev = d.altKm * 1000;
      const [r, g, b] = hexToRGB01(d.color);

      // 连线：地面点(elev 0) → 卫星点(elev)
      lPos[i * 4] = mx; lPos[i * 4 + 1] = my; lPos[i * 4 + 2] = mx; lPos[i * 4 + 3] = my;
      lElev[i * 2] = 0; lElev[i * 2 + 1] = elev;
      for (const k of [0, 1]) { lColor[(i * 2 + k) * 3] = r; lColor[(i * 2 + k) * 3 + 1] = g; lColor[(i * 2 + k) * 3 + 2] = b; }
      const lineA = d.sel ? 150 / 255 : 55 / 255;
      lAlpha[i * 2] = lineA; lAlpha[i * 2 + 1] = lineA;

      // 辉光(idx*2) + 主点(idx*2+1)：共用 circle 着色器
      const gi = i * 2, di = i * 2 + 1;
      for (const k of [gi, di]) { cPos[k * 2] = mx; cPos[k * 2 + 1] = my; cElev[k] = elev; }
      cSize[gi] = d.sel ? 16 : 9;
      cFill[gi * 3] = r; cFill[gi * 3 + 1] = g; cFill[gi * 3 + 2] = b;
      cFillA[gi] = d.sel ? 90 / 255 : 55 / 255;
      cLine[gi * 3] = r; cLine[gi * 3 + 1] = g; cLine[gi * 3 + 2] = b; cLineA[gi] = 0; cInner[gi] = 2; cStroke[gi] = 0;

      const dotSize = d.sel ? 7 : 4;
      cSize[di] = Math.max(2, dotSize);
      cFill[di * 3] = r; cFill[di * 3 + 1] = g; cFill[di * 3 + 2] = b; cFillA[di] = 235 / 255;
      if (d.sel) { cLine[di * 3] = 1; cLine[di * 3 + 1] = 1; cLine[di * 3 + 2] = 1; cLineA[di] = 1; }
      else { cLine[di * 3] = 0; cLine[di * 3 + 1] = 0; cLine[di * 3 + 2] = 0; cLineA[di] = 120 / 255; }
      const lw = d.sel ? 1.6 : 0.5;
      cInner[di] = Math.max(0, 1 - (lw * 2) / cSize[di]);
      cStroke[di] = 1;

      // 角框 reticle
      iPos[i * 2] = mx; iPos[i * 2 + 1] = my; iElev[i] = elev;
      iSize[i] = d.sel ? 30 : 18;
      iColor[i * 3] = r; iColor[i * 3 + 1] = g; iColor[i * 3 + 2] = b;
      iAlpha[i] = d.sel ? 1 : 205 / 255;
    }

    upload(gl, "linePos", lPos); upload(gl, "lineElev", lElev);
    upload(gl, "lineColor", lColor); upload(gl, "lineAlpha", lAlpha);
    upload(gl, "circPos", cPos); upload(gl, "circElev", cElev);
    upload(gl, "circSize", cSize); upload(gl, "circFill", cFill); upload(gl, "circFillA", cFillA);
    upload(gl, "circLine", cLine); upload(gl, "circLineA", cLineA);
    upload(gl, "circInner", cInner); upload(gl, "circStroke", cStroke);
    upload(gl, "iconPos", iPos); upload(gl, "iconElev", iElev);
    upload(gl, "iconSize", iSize); upload(gl, "iconColor", iColor); upload(gl, "iconAlpha", iAlpha);
  }

  return layer;
}

export default function Satellites3DLayer() {
  const map = useMap();
  const sat3d = useDataStore((s) => s.sat3d);
  const setSelected = useDataStore((s) => s.setSelected);
  const projection = useMapStore((s) => s.projection);
  const satShowStems = useMapStore((s) => s.satShowStems);
  const satShowStemDistance = useMapStore((s) => s.satShowStemDistance);
  const isGlobe = projection === "globe";
  const dataRef = useRef<SatDatum[]>([]);
  const showStemsRef = useRef(satShowStems);
  const pdRef = useRef<ProjectionSnapshot | null>(null);

  useEffect(() => { dataRef.current = sat3d; }, [sat3d]);
  useEffect(() => { showStemsRef.current = satShowStems; }, [satShowStems]);

  // 图层增删
  useEffect(() => {
    if (!map) return;
    const add = () => {
      if (!map.isStyleLoaded() || !isGlobe) return;
      if (map.getLayer(SAT_LAYER_ID)) return;
      try { map.addLayer(buildSatLayer(() => dataRef.current, () => showStemsRef.current, pdRef) as any); } catch { /* */ }
    };
    const remove = () => { try { if (map.getLayer(SAT_LAYER_ID)) map.removeLayer(SAT_LAYER_ID); } catch { /* */ } };
    if (!isGlobe) { remove(); return; }
    add();
    map.on("styledata", add);
    map.on("idle", add);
    return () => { map.off("styledata", add); map.off("idle", add); remove(); };
  }, [map, isGlobe]);

  // 触发重绘（数据更新后需要 repaint 才会反映到画面）
  useEffect(() => { if (map && isGlobe) map.triggerRepaint(); }, [map, isGlobe, sat3d, satShowStems]);

  // 点击拾取：用 map.project() 取各卫星地面点的屏幕坐标做近似命中测试
  // （忽略海拔的屏幕偏移，取一个较宽松的像素半径；卫星图标本身也不小，足够可用）
  useEffect(() => {
    if (!map) return;
    const onClick = (e: maplibregl.MapMouseEvent) => {
      if (!isGlobe) return;
      const data = dataRef.current;
      if (!data.length) return;
      const p = e.point;
      let best: SatDatum | null = null;
      let bestD = 22 * 22;   // 命中容差（像素²）
      for (const d of data) {
        const sp = map.project([d.lon, d.lat]);
        const dx = sp.x - p.x, dy = sp.y - p.y;
        const dd = dx * dx + dy * dy;
        if (dd < bestD) { bestD = dd; best = d; }
      }
      if (best) {
        satPick.t = Date.now();
        setSelected({ kind: "satellite", norad: best.norad, name: best.name });
      }
    };
    map.on("click", onClick);
    return () => { map.off("click", onClick); };
  }, [map, isGlobe, setSelected]);

  // 连线高度标注：定位在线段真实中点（globe 曲率下），而非地面锚点旁。
  // MapLibre 没有"贴地图形+海拔偏移"的原生 DOM 标注（Marker 只能锚定地面经纬度），
  // 故在 JS 侧重算与 WebGL 渲染同一套 projectTileFor3D 公式得到中点屏幕坐标，
  // 再用一个绝对定位的容器 + 纯文本节点承载（无背景/边框，不占版面）。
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
    const on = isGlobe && satShowStems && satShowStemDistance;
    const els = labelElsRef.current;

    const clearAll = () => { for (const el of els.values()) el.remove(); els.clear(); };
    if (!on) { clearAll(); return; }

    const update = () => {
      const host = labelHostRef.current;
      const pd = pdRef.current;
      if (!host || !pd) return;
      const cw = map.getContainer().clientWidth, ch = map.getContainer().clientHeight;
      const center = map.getCenter();
      const centerSphere = projectToSphere(...lngLatToMercXY(center.lng, center.lat), pd.tileMercatorCoords);

      const seen = new Set<string>();
      for (const d of dataRef.current) {
        seen.add(d.norad);
        const [mx, my] = lngLatToMercXY(d.lon, d.lat);
        const midElev = (d.altKm * 1000) / 2;              // 线段中点（地面 0 → 卫星海拔 的一半）
        const sphereAtGround = projectToSphere(mx, my, pd.tileMercatorCoords);
        const clip = projectTileFor3D_JS(mx, my, midElev, pd);
        const pt = clipToContainerPx(clip, cw, ch, sphereAtGround, centerSphere);

        let el = els.get(d.norad);
        if (!pt) { if (el) el.style.display = "none"; continue; }

        if (!el) {
          el = document.createElement("div");
          el.style.cssText = "position:absolute; font-size:9px; font-family:var(--font-mono,monospace); "
            + "color:#cfe3ff; text-shadow:0 0 3px #000, 0 0 3px #000, 0 1px 2px #000; "
            + "white-space:nowrap; transform:translate(-50%,-50%); will-change:transform;";
          labelHostRef.current!.appendChild(el);
          els.set(d.norad, el);
        }
        el.style.display = "";
        el.style.left = `${pt.x}px`;
        el.style.top = `${pt.y}px`;
        const label = `${Math.round(d.altKm).toLocaleString("zh-CN")} km`;
        if (el.textContent !== label) el.textContent = label;
      }
      for (const [norad, el] of els) {
        if (!seen.has(norad)) { el.remove(); els.delete(norad); }
      }
    };

    update();
    map.on("render", update);
    return () => { map.off("render", update); clearAll(); };
  }, [map, isGlobe, satShowStems, satShowStemDistance]);

  return null;
}
