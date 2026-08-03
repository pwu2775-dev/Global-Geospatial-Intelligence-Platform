/**
 * MapLibre globe 投影的共用工具（自定义 WebGL 图层专用）。
 *
 * MapLibre v5 为自定义图层暴露了 globe 感知的着色器注入 API：渲染回调每帧提供
 * shaderData.vertexShaderPrelude（注入 projectTile / projectTileFor3D）与
 * defaultProjectionData（对应的 uniform 组）。带海拔的点必须经 projectTileFor3D
 * 沿"球心→该点"的径向偏移，否则俯仰/方位变化时会相对地表漂移。
 *
 * 此处同时提供该着色器函数在 **CPU 侧的等价实现**：DOM 标注需要知道"某个离地点
 * 在屏幕上的位置"，而该点是在 GPU 里算的，无法回读。公式已从 maplibre-gl 打包
 * 源码核对，与 GPU 渲染结果一致。
 *
 * 由 Satellites3DLayer 与 Aircraft3DLayer 共用。
 */

import maplibregl from "maplibre-gl";

/** 与着色器内 #define GLOBE_RADIUS 一致 */
export const GLOBE_RADIUS = 6371008.8;

/** 每帧渲染用到的 globe 投影 uniform 快照（供组件外的标注定位复用）。 */
export interface ProjectionSnapshot {
  mainMatrix: Float64Array;
  fallbackMatrix: Float64Array;
  tileMercatorCoords: [number, number, number, number];
  projectionTransition: number;
}

export function hexToRGB01(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** 经纬度 → 全球 Web Mercator [0,1] 平方坐标（与 MapLibre 内部约定一致） */
export function lngLatToMercXY(lon: number, lat: number): [number, number] {
  const c = maplibregl.MercatorCoordinate.fromLngLat({ lng: lon, lat });
  return [c.x, c.y];
}

/** 列主序 4x4 矩阵（WebGL 标准布局）乘 vec4 */
export function mat4MulVec4(
  m: Float64Array,
  v: [number, number, number, number],
): [number, number, number, number] {
  const [x, y, z, w] = v;
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12] * w,
    m[1] * x + m[5] * y + m[9] * z + m[13] * w,
    m[2] * x + m[6] * y + m[10] * z + m[14] * w,
    m[3] * x + m[7] * y + m[11] * z + m[15] * w,
  ];
}

/** 复刻着色器内的 projectToSphere：mercator → 单位球面坐标 */
export function projectToSphere(
  mx: number, my: number, tile: [number, number, number, number],
): [number, number, number] {
  const mercX = tile[0] + tile[2] * mx;
  const mercY = tile[1] + tile[3] * my;
  const sx = mercX * Math.PI * 2 + Math.PI;
  const sy = 2 * Math.atan(Math.exp(Math.PI - mercY * Math.PI * 2)) - Math.PI * 0.5;
  const len = Math.cos(sy);
  return [Math.sin(sx) * len, Math.sin(sy), Math.cos(sx) * len];
}

/** 返回裁剪空间坐标 [x,y,z,w]；对应 projectTileFor3D(vec2 mercXY, float elevationMeters)。 */
export function projectTileFor3D_JS(
  mx: number, my: number, elevation: number, pd: ProjectionSnapshot,
): [number, number, number, number] {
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

/** 裁剪空间 → 容器 CSS 像素；相机背后或明显位于地球背面时返回 null。 */
export function clipToContainerPx(
  clip: [number, number, number, number], cw: number, ch: number,
  sphereForVisibility: [number, number, number], centerSphere: [number, number, number],
): { x: number; y: number } | null {
  if (clip[3] <= 0) return null;                              // 相机背后
  // 粗略背面剔除：与当前地图中心的大圆夹角超过 90° 视为在地球背面
  // （不精确，但足以避免标注穿透地球悬浮在暗面上）
  const dot = sphereForVisibility[0] * centerSphere[0]
    + sphereForVisibility[1] * centerSphere[1]
    + sphereForVisibility[2] * centerSphere[2];
  if (dot < -0.05) return null;
  const ndcX = clip[0] / clip[3], ndcY = clip[1] / clip[3];
  return { x: (ndcX * 0.5 + 0.5) * cw, y: (1 - (ndcY * 0.5 + 0.5)) * ch };
}

/** 从 MapLibre 每帧提供的 defaultProjectionData 深拷贝一份快照。
 *  必须深拷贝：MapLibre 会在下一帧复用/覆写同一个 scratch 对象。 */
export function snapshotProjection(pd: any): ProjectionSnapshot {
  return {
    mainMatrix: Float64Array.from(pd.mainMatrix),
    fallbackMatrix: Float64Array.from(pd.fallbackMatrix),
    tileMercatorCoords: [...pd.tileMercatorCoords] as [number, number, number, number],
    projectionTransition: pd.projectionTransition,
  };
}

// ── WebGL 辅助 ────────────────────────────────────────────────────────────────

/** 编译一个使用 MapLibre 注入 prelude 的 program（需 WebGL2 / GLSL ES 3.00）。 */
export function compileGlobeProgram(
  gl: WebGL2RenderingContext, prelude: string, define: string,
  vsBody: string, fsBody: string, tag = "globe3d",
): WebGLProgram | null {
  const vsSrc = `#version 300 es\n${prelude}\n${define}\n${vsBody}`;
  const fsSrc = `#version 300 es\nprecision mediump float;\n${fsBody}`;
  const vs = gl.createShader(gl.VERTEX_SHADER)!;
  gl.shaderSource(vs, vsSrc); gl.compileShader(vs);
  if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
    console.warn(`[${tag}] vertex shader compile failed:`, gl.getShaderInfoLog(vs));
    return null;
  }
  const fs = gl.createShader(gl.FRAGMENT_SHADER)!;
  gl.shaderSource(fs, fsSrc); gl.compileShader(fs);
  if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
    console.warn(`[${tag}] fragment shader compile failed:`, gl.getShaderInfoLog(fs));
    return null;
  }
  const prog = gl.createProgram()!;
  gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.warn(`[${tag}] program link failed:`, gl.getProgramInfoLog(prog));
    return null;
  }
  return prog;
}

/** 每帧从 defaultProjectionData 设置 MapLibre 约定的投影 uniform。 */
export function setProjectionUniforms(gl: WebGL2RenderingContext, prog: WebGLProgram, pd: any) {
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

export function bindAttr(
  gl: WebGL2RenderingContext, prog: WebGLProgram, buf: WebGLBuffer, name: string, size: number,
) {
  const loc = gl.getAttribLocation(prog, name);
  if (loc < 0) return;
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
}
