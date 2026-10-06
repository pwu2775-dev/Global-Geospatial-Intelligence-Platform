import { Cartesian3, Ellipsoid } from "cesium";

/** 沿视线的有界移动量。 */
export function boundedForward(position: Cartesian3, direction: Cartesian3, forward: number, min: number, max: number, ellipsoid = Ellipsoid.WGS84): number {
  const candidate = new Cartesian3();
  const allowed = (fraction: number) => {
    Cartesian3.multiplyByScalar(direction, forward * fraction, candidate);
    Cartesian3.add(position, candidate, candidate);
    const height = ellipsoid.cartesianToCartographic(candidate)?.height;
    return height !== undefined && Number.isFinite(height) && height >= min && height <= max;
  };
  if (allowed(1)) return forward;
  // 只截掉越界部分，大滚轮事件也能平滑到达边界。
  let low = 0, high = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2;
    if (allowed(mid)) low = mid; else high = mid;
  }
  return forward * low;
}
