import { Cartesian3, Cartographic, Ellipsoid, type Cartesian2, type Scene } from "cesium";

/**
 * 只在手势开始/光标移动到新锚点时拾取可见地表。
 * 固定该高度的参考椭球用于后续帧，避免异步地形细化改变锚点、引起画面抖动。
 */
export function zoomReference(scene: Scene, position: Cartesian2) {
  const base = scene.globe.ellipsoid ?? Ellipsoid.WGS84;
  const ray = scene.camera.getPickRay(position);
  const hit = (ray && scene.globe.pick(ray, scene)) ?? scene.camera.pickEllipsoid(position, base);
  if (!hit) return { target: null, ellipsoid: base };
  const height = base.cartesianToCartographic(hit, new Cartographic())?.height ?? 0;
  const ellipsoid = Math.abs(height) < 1 ? base : new Ellipsoid(base.radii.x + height, base.radii.y + height, base.radii.z + height);
  return { target: Cartesian3.clone(hit), ellipsoid };
}
