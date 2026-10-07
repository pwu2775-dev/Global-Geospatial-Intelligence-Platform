/**
 * 点图元的地平线剔除。
 *
 * 点放在椭球高度 0，而地表（地形 + 大地水准面起伏，东京一带 +37 m 再加海拔）比它高，开着深度测试时点会被"嵌"进地面。
 * 所以点一律关闭深度测试（disableDepthTestDistance = ∞），代价是地球背面的点会透出来——
 * 这里用 Cesium 的椭球遮挡器按相机位置判断每个点是否在地平线以内，不可见的点直接隐藏。
 * 相机变化时重算（camera.changed + moveEnd），几千个点的开销可忽略。
 */

import { EllipsoidalOccluder, Ellipsoid, type PointPrimitiveCollection, type Viewer } from "cesium";

export function installHorizonCull(viewer: Viewer, coll: PointPrimitiveCollection): () => void {
  const occluder = new EllipsoidalOccluder(Ellipsoid.WGS84);
  const apply = () => {
    if (viewer.isDestroyed() || coll.isDestroyed()) return;
    occluder.cameraPosition = viewer.camera.positionWC;
    for (let i = 0; i < coll.length; i++) {
      const p = coll.get(i);
      p.show = occluder.isPointVisible(p.position);
    }
    viewer.scene.requestRender();
  };
  const removeChanged = viewer.camera.changed.addEventListener(apply);
  const removeMoveEnd = viewer.camera.moveEnd.addEventListener(apply);
  apply();
  return () => { removeChanged(); removeMoveEnd(); };
}
