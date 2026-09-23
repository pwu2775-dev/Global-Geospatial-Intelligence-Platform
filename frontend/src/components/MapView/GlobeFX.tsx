/**
 * 三维地球观感增强（媲美谷歌地球）——仅在 globe 模式生效：
 *  - 大气层：MapLibre v5 setSky（深空底色 + 蓝色地平线辉光 + 球缘大气散射）
 *  - 星空：作为地图“场景内”的自定义 WebGL 图层渲染（不是贴在镜头前的屏幕膜）：
 *      · 放在图层栈最底层 → 不透明的地球表面按绘制顺序自动遮挡其后的星星（地球挡星）
 *      · 星点固定在天球上，按相机的方位角/俯仰/中心实时旋转 → 随视角变化（有视差，不再是死贴一层膜）
 * 性能：~1200 个 gl.POINTS，加法混合，单 draw call，开销极低。
 *
 * 天空/大气配置本体在 utils/mapSky.ts：MapView 构造器与栅格底图 setStyle
 * 都会直接注入（sky 随样式走），这里只是投影切换时的实时兜底。
 */

import { useEffect, useCallback, useRef } from "react";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useReconcile } from "../../hooks/useReconcile";
import { usePolling } from "../../hooks/usePolling";
import { skyForProjection, darkenStyleBackground } from "../../utils/mapSky";
import { buildStarField } from "../../utils/starfieldGen";

const STAR_LAYER_ID = "ggip-starfield";



// ── 3×3 行主序旋转工具（最终转列主序上传） ─────────────────────────────────────
type M3 = number[][];
const mul = (a: M3, b: M3): M3 => {
  const r: M3 = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++)
    r[i][j] = a[i][0] * b[0][j] + a[i][1] * b[1][j] + a[i][2] * b[2][j];
  return r;
};
const Rx = (a: number): M3 => { const c = Math.cos(a), s = Math.sin(a); return [[1, 0, 0], [0, c, -s], [0, s, c]]; };
const Ry = (a: number): M3 => { const c = Math.cos(a), s = Math.sin(a); return [[c, 0, s], [0, 1, 0], [-s, 0, c]]; };
const Rz = (a: number): M3 => { const c = Math.cos(a), s = Math.sin(a); return [[c, -s, 0], [s, c, 0], [0, 0, 1]]; };
// 行主序 → 列主序 Float32Array（供 uniformMatrix3fv transpose=false 使用）
const colMajor = (m: M3) => new Float32Array([
  m[0][0], m[1][0], m[2][0], m[0][1], m[1][1], m[2][1], m[0][2], m[1][2], m[2][2],
]);

const VERT = `
attribute vec3 a_dir;
attribute float a_size;
attribute float a_bright;
attribute vec3 a_tint;
attribute float a_phase;
uniform mat3 u_rot;
uniform float u_focal;   // 焦距（设备像素）
uniform vec2 u_half;     // 视口半宽高（设备像素）
uniform float u_psize;   // 点尺寸缩放
uniform float u_time;    // 秒，用于闪烁
uniform float u_twinkle; // 闪烁强度：0=关闭（基础模式），>0=高级模式
varying float v_b;
varying vec3 v_tint;
void main() {
  vec3 v = u_rot * a_dir;
  // 相机朝 -z 方向看；v.z>=0 的星点在相机背后，剔除
  if (v.z >= -0.04) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; v_b = 0.0; v_tint = vec3(0.0); return; }
  float px = (v.x / -v.z) * u_focal;
  float py = (v.y / -v.z) * u_focal;
  gl_Position = vec4(px / u_half.x, py / u_half.y, 0.9999, 1.0);
  gl_PointSize = a_size * u_psize;
  float twinkle = 1.0 + sin(u_time * 1.7 + a_phase) * 0.22 * u_twinkle;
  v_b = a_bright * twinkle;
  v_tint = a_tint;
}`;

const FRAG = `
precision mediump float;
varying float v_b;
varying vec3 v_tint;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float a = smoothstep(0.5, 0.0, d) * v_b;
  gl_FragColor = vec4(v_tint * a, a);
}`;

function buildStarLayer(getState: () => { lng: number; lat: number; bearing: number; pitch: number }, advanced: boolean) {
  const field = buildStarField(advanced);
  const N = field.count;
  const { dirs, sizes, bright, tint, phase } = field;

  let prog: WebGLProgram | null = null;
  let bDir: WebGLBuffer | null = null, bSize: WebGLBuffer | null = null, bBright: WebGLBuffer | null = null;
  let bTint: WebGLBuffer | null = null, bPhase: WebGLBuffer | null = null;
  let aDir = -1, aSize = -1, aBright = -1, aTint = -1, aPhase = -1;
  let uRot: WebGLUniformLocation | null = null, uFocal: WebGLUniformLocation | null = null;
  let uHalf: WebGLUniformLocation | null = null, uPsize: WebGLUniformLocation | null = null;
  let uTime: WebGLUniformLocation | null = null, uTwinkle: WebGLUniformLocation | null = null;
  const t0 = performance.now();

  const compile = (gl: WebGLRenderingContext, type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src); gl.compileShader(s);
    return s;
  };

  const layer: any = {
    id: STAR_LAYER_ID,
    type: "custom",
    renderingMode: "3d",
    onAdd(_map: unknown, gl: WebGLRenderingContext) {
      const vs = compile(gl, gl.VERTEX_SHADER, VERT);
      const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
      prog = gl.createProgram();
      if (!prog) return;
      gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
      aDir = gl.getAttribLocation(prog, "a_dir");
      aSize = gl.getAttribLocation(prog, "a_size");
      aBright = gl.getAttribLocation(prog, "a_bright");
      aTint = gl.getAttribLocation(prog, "a_tint");
      aPhase = gl.getAttribLocation(prog, "a_phase");
      uRot = gl.getUniformLocation(prog, "u_rot");
      uFocal = gl.getUniformLocation(prog, "u_focal");
      uHalf = gl.getUniformLocation(prog, "u_half");
      uPsize = gl.getUniformLocation(prog, "u_psize");
      uTime = gl.getUniformLocation(prog, "u_time");
      uTwinkle = gl.getUniformLocation(prog, "u_twinkle");
      bDir = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bDir); gl.bufferData(gl.ARRAY_BUFFER, dirs, gl.STATIC_DRAW);
      bSize = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bSize); gl.bufferData(gl.ARRAY_BUFFER, sizes, gl.STATIC_DRAW);
      bBright = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bBright); gl.bufferData(gl.ARRAY_BUFFER, bright, gl.STATIC_DRAW);
      bTint = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bTint); gl.bufferData(gl.ARRAY_BUFFER, tint, gl.STATIC_DRAW);
      bPhase = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bPhase); gl.bufferData(gl.ARRAY_BUFFER, phase, gl.STATIC_DRAW);
    },
    render(gl: WebGLRenderingContext) {
      if (!prog) return;
      const { lng, lat, bearing, pitch } = getState();
      const b = (bearing * Math.PI) / 180, p = (pitch * Math.PI) / 180;
      const la = (lat * Math.PI) / 180, lo = (lng * Math.PI) / 180;
      // 天球星点 → 相机系：先按中心经纬定向，再叠加方位角与俯仰
      const rot = mul(mul(Rx(p), Rz(b)), mul(Rx(-la), Ry(-lo)));
      const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;

      gl.useProgram(prog);
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);   // 加法混合（只提亮，不压暗）

      gl.bindBuffer(gl.ARRAY_BUFFER, bDir); gl.enableVertexAttribArray(aDir); gl.vertexAttribPointer(aDir, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, bSize); gl.enableVertexAttribArray(aSize); gl.vertexAttribPointer(aSize, 1, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, bBright); gl.enableVertexAttribArray(aBright); gl.vertexAttribPointer(aBright, 1, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, bTint); gl.enableVertexAttribArray(aTint); gl.vertexAttribPointer(aTint, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, bPhase); gl.enableVertexAttribArray(aPhase); gl.vertexAttribPointer(aPhase, 1, gl.FLOAT, false, 0, 0);

      gl.uniformMatrix3fv(uRot, false, colMajor(rot));
      gl.uniform1f(uFocal, 1.5 * H);                 // 焦距≈相机到中心距离（与 0.6 视场一致）
      gl.uniform2f(uHalf, W / 2, H / 2);
      gl.uniform1f(uPsize, Math.max(1, H / 720));
      gl.uniform1f(uTime, (performance.now() - t0) / 1000);
      gl.uniform1f(uTwinkle, advanced ? 1.0 : 0.0);

      gl.drawArrays(gl.POINTS, 0, N);

      // 还原 GL 状态——MapLibre 的自定义图层约定：图层不清空自己动过的状态，
      // 后面所有图层都会继承。这层插在栈底、几乎所有其他图层（含地球本体/地形）
      // 都在它之后画，之前一直没恢复 depthTest/depthMask/blend，导致地球背面
      // 因为深度测试关闭而不再被正确遮挡、又叠加加法混合，看起来像"球体透光/
      // 能看穿到背后星空"（2026-09-03 用户反馈）。
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    },
    onRemove(_map: unknown, gl: WebGLRenderingContext) {
      if (bDir) gl.deleteBuffer(bDir);
      if (bSize) gl.deleteBuffer(bSize);
      if (bBright) gl.deleteBuffer(bBright);
      if (bTint) gl.deleteBuffer(bTint);
      if (bPhase) gl.deleteBuffer(bPhase);
      if (prog) gl.deleteProgram(prog);
      prog = null;
    },
  };
  return layer;
}

export default function GlobeFX() {
  const map = useMap();
  const projection = useMapStore((s) => s.projection);
  const atmosphere = useMapStore((s) => s.globeAtmosphere);
  const starfield = useMapStore((s) => s.globeStarfield);
  const advancedFx = useMapStore((s) => s.globeAdvancedFx);
  const activeBasemapId = useMapStore((s) => s.activeBasemapId);
  const isGlobe = projection === "globe";

  // 大气层（setSky）：结构性、幂等，交给中央调度器统一处理 map 生命周期
  // 就绪后的兜底重试（此前"星空/大气层有时候不显示"就是这类竞态的一个实例，
  // 当时的修法是手动加 idle；现在整个应用共用一对 styledata/idle 监听器）。
  const applySky = useCallback(() => {
    // 刻意不做 isStyleLoaded() 门：栅格底图瓦片流式加载期间该门长期为 false，
    // 事件驱动的重试会被饿死（2026-08-30 条纹伪影根因）。改为幂等自愈——
    // 期望的 sky-color 已在位就跳过，被 setStyle 清掉/尚未设置就补设。
    // 大气开关关闭 = 深空黑幕（无辉光无雾），与平面模式同款配色。
    if (!map) return;
    const want = skyForProjection(isGlobe && atmosphere ? "globe" : "mercator", advancedFx);
    try {
      if (map.getStyle()?.sky?.["sky-color"] !== want["sky-color"]) map.setSky(want as any);
    } catch { /* 样式未就绪：下次轮询/事件再试 */ }
    // 矢量底图自带的 background 图层底色问题（见 mapSky.ts 2026-09-23 注释）只在
    // 暗色矢量底图 + 高俯仰角(>=55°)时才要压暗：
    //   - 只对暗色矢量生效：亮色矢量/OSM/日本淡色地図等本来就是浅色主题，
    //     强行压成近黑反而会把没有面数据覆盖的地方（常见于水域）糊成黑块
    //     （第一版实现漏掉的真实回归，真实用户截图复现，水域变黑块）。
    //   - 只在高俯仰角生效：默认低倍率全球视图（俯仰≈0）时，能看到的几乎全部
    //     陆地本来就是 background 图层本身，强行改暗会把整个地球压成一片死黑
    //     （第二版实现又漏掉的真实回归，比原来的蓝雾还难看）。低俯仰角时这块
    //     深蓝背景就是 CARTO 暗色主题本来该有的样子，不该动。
    if (activeBasemapId === "carto-dark") darkenStyleBackground(map, map.getPitch());
  }, [map, isGlobe, atmosphere, advancedFx, activeBasemapId]);
  useReconcile(map, applySky);
  // 流式加载期 styledata/idle 可能长时间不来（卫星瓦片慢），轮询兜底收敛；
  // applySky 幂等（sky-color 一致即跳过），1s 一次开销可忽略
  usePolling(applySky, 1000);

  // 星空：场景内自定义图层，置于栈底 → 地球表面（不透明）按绘制顺序遮挡其后星点
  const builtAdvancedRef = useRef<boolean | null>(null);
  const addStars = useCallback(() => {
    if (!map || !map.isStyleLoaded()) return;
    if (!isGlobe || !starfield) {
      try { if (map.getLayer(STAR_LAYER_ID)) map.removeLayer(STAR_LAYER_ID); } catch { /* */ }
      builtAdvancedRef.current = null;
      return;
    }
    // 高级视效开关变化时星点数量/属性都变了，需要整体重建而非原地更新
    if (map.getLayer(STAR_LAYER_ID)) {
      if (builtAdvancedRef.current === advancedFx) return;
      try { map.removeLayer(STAR_LAYER_ID); } catch { /* */ }
    }
    try {
      const getState = () => {
        const c = map.getCenter();
        return { lng: c.lng, lat: c.lat, bearing: map.getBearing(), pitch: map.getPitch() };
      };
      // 插到 background 图层之后、其余图层之前：暗色矢量样式的 background 是
      // 全屏纯色底，插在它前面会被整块盖掉（卫星底图无 background 不受影响）；
      // 不透明的地球表面仍按绘制顺序自然遮挡球背后的星点
      const ls = map.getStyle().layers ?? [];
      let before: string | undefined;
      for (const l of ls) {
        if (l.type === "background") continue;
        before = l.id;
        break;
      }
      map.addLayer(buildStarLayer(getState, advancedFx) as any, before);
      builtAdvancedRef.current = advancedFx;
    } catch { /* */ }
  }, [map, isGlobe, starfield, advancedFx]);
  useReconcile(map, addStars);
  useEffect(() => { addStars(); }, [advancedFx, addStars]);

  // 闪烁需要持续重绘（MapLibre 自定义图层默认只在交互时重绘）；页面不可见时自动暂停
  usePolling(() => { try { map?.triggerRepaint(); } catch { /* */ } }, 120,
    { enabled: !!map && isGlobe && starfield && advancedFx, immediate: false });

  useEffect(() => {
    if (!map) return;
    return () => { try { if (map.getLayer(STAR_LAYER_ID)) map.removeLayer(STAR_LAYER_ID); } catch { /* */ } };
  }, [map]);

  return null;
}
