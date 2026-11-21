/**
 * 「跟随」类图元的亚像素节流（OPT-003）。
 *
 * Cesium 的 PolylineCollection 只要 modelMatrix 变了（updateMode 里 Matrix4.equals 不等），就把 _createVertexArray 置真，
 * 在 CPU 上把整个集合的顶点重写一遍（EncodedCartesian3 + PolylineBucket.write）。所以「用 modelMatrix 平移、不重建」
 * 并不省：行星卫星轨道、轨道器轨道、CME 前沿圆环等每帧跟着母星挪一点点，就每帧整组重写。
 *
 * 这里按屏幕像素判断：位置 / 缩放的变化折算到屏幕上不到 tolPx 像素就不改 modelMatrix。实时 1× 下行星一帧只走零点几个
 * 场景单位，在全景里远小于一个像素，几乎从不触发；拉近跟随时变化累积到 tolPx 才更新一次，肉眼看不出滞后。
 */

import { Cartesian3, Matrix4, Quaternion, type PerspectiveFrustum, type Viewer } from "cesium";

/** pos 处一个屏幕像素对应的场景长度。 */
export function pixelSizeAt(viewer: Viewer, pos: Cartesian3): number {
  const d = Cartesian3.distance(viewer.camera.positionWC, pos);
  const fovy = (viewer.camera.frustum as PerspectiveFrustum).fovy ?? 1;
  return (2 * d * Math.tan(fovy / 2)) / Math.max(1, viewer.scene.canvas.clientHeight);
}

export interface FollowState { pos: Cartesian3 | null; scale: number }
export const newFollow = (): FollowState => ({ pos: null, scale: 0 });

/**
 * 需要时把 target.modelMatrix 设为「平移到 pos、旋转 q、均匀缩放 scale」，返回是否改了。
 * 位置偏移与缩放引起的边缘偏移（Δscale × 1）都小于 tolPx 像素时跳过。
 */
export function follow(viewer: Viewer, target: { modelMatrix: Matrix4 }, st: FollowState, pos: Cartesian3,
  scale = 1, q: Quaternion = Quaternion.IDENTITY, tolPx = 0.3): boolean {
  if (st.pos) {
    const px = pixelSizeAt(viewer, pos) * tolPx;
    if (Cartesian3.distance(st.pos, pos) < px && Math.abs(scale - st.scale) < px) return false;
  }
  st.pos = Cartesian3.clone(pos, st.pos ?? undefined); st.scale = scale;
  target.modelMatrix = Matrix4.fromTranslationQuaternionRotationScale(pos, q, new Cartesian3(scale, scale, scale), new Matrix4());
  return true;
}
