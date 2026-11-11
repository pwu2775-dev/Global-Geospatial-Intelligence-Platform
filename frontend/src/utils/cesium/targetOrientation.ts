import { Cartesian3, Ellipsoid, Matrix4, Transforms } from "cesium";

/** lookAt 以目标点的东/北/天为基准，不能直接复用相机所在地的 heading/pitch。 */
export function targetOrientation(target: Cartesian3, direction: Cartesian3, up: Cartesian3, ellipsoid = Ellipsoid.WGS84) {
  const inverse = Matrix4.inverseTransformation(Transforms.eastNorthUpToFixedFrame(target,ellipsoid), new Matrix4());
  const d = Matrix4.multiplyByPointAsVector(inverse, direction, new Cartesian3());
  const u = Matrix4.multiplyByPointAsVector(inverse, up, new Cartesian3());
  // 正俯视时视线没有水平分量，由屏幕上方向确定方位。
  const horizontal = Math.hypot(d.x, d.y) > 1e-6 ? d : u;
  const heading = (Math.atan2(horizontal.x, horizontal.y) + 2 * Math.PI) % (2 * Math.PI);
  return { heading, pitch: Math.atan2(d.z, Math.hypot(d.x, d.y)) };
}
