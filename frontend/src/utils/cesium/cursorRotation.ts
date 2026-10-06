import { Cartesian3 } from "cesium";

/** 两个地表方向间的最短旋转。 */
export function cursorRotation(from: Cartesian3, to: Cartesian3): { axis: Cartesian3; angle: number } | null {
  const a = Cartesian3.normalize(from, new Cartesian3());
  const b = Cartesian3.normalize(to, new Cartesian3());
  const cross = Cartesian3.cross(a, b, new Cartesian3());
  const sine = Cartesian3.magnitude(cross);
  // acos 在重合方向附近会放大舍入误差；先检查叉积，避免归一化零向量。
  if (!(sine > 1e-12)) return null;
  return { axis: Cartesian3.divideByScalar(cross, sine, cross), angle: Math.atan2(sine, Cartesian3.dot(a, b)) };
}
