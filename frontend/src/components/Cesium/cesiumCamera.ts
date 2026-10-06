/** Cesium 相机 <-> 视角读取（供切回二维时交接给 MapLibre）。 */

import { Cartesian2, Cartesian3, Cartographic, Math as CMath, type Viewer } from "cesium";
import type { CesiumView } from "../../utils/cesium/cameraState";

/**
 * 读取当前 Cesium 视角：屏幕中心与椭球的交点作为目标点，
 * 相机到目标点的距离为 range，heading/pitch 取相机自身的（弧度）。
 * 中心打在天空/椭球外（拿不到交点）时退化为相机正下方点 + 相机高度作为 range。
 */
export function readCesiumView(viewer: Viewer): CesiumView | null {
  if (viewer.isDestroyed()) return null;
  const { camera, scene } = viewer;
  const canvas = scene.canvas;
  const center = new Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2);
  const hit = camera.pickEllipsoid(center, scene.globe.ellipsoid);

  if (hit) {
    const carto = Cartographic.fromCartesian(hit);
    return {
      lon: CMath.toDegrees(carto.longitude),
      lat: CMath.toDegrees(carto.latitude),
      range: Math.max(1, Cartesian3.distance(camera.positionWC, hit)),
      heading: camera.heading,
      pitch: camera.pitch,
    };
  }
  const pos = camera.positionCartographic;
  if (!pos) return null;
  return {
    lon: CMath.toDegrees(pos.longitude),
    lat: CMath.toDegrees(pos.latitude),
    range: Math.max(1, pos.height),
    heading: camera.heading,
    pitch: -CMath.PI_OVER_TWO, // 无交点时按正俯视处理
  };
}
