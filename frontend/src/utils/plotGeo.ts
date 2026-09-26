import type { LngLat } from "../store/plotStore";

/** 起点→终点的地理方位角（度，0=正北，顺时针），用于箭头朝向。 */
export function bearingDeg(a: LngLat, b: LngLat): number {
  const r = Math.PI / 180;
  const dLon = (b[0] - a[0]) * r;
  const y = Math.sin(dLon) * Math.cos(b[1] * r);
  const x = Math.cos(a[1] * r) * Math.sin(b[1] * r) - Math.sin(a[1] * r) * Math.cos(b[1] * r) * Math.cos(dLon);
  return ((Math.atan2(y, x) / r) + 360) % 360;
}

/** 球面折线总长（米，haversine）。 */
export function pathLengthM(pts: LngLat[]): number {
  const R = 6371008.8, r = Math.PI / 180;
  let s = 0;
  for (let i = 1; i < pts.length; i++) {
    const [lo1, la1] = pts[i - 1], [lo2, la2] = pts[i];
    const h = Math.sin(((la2 - la1) * r) / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin(((lo2 - lo1) * r) / 2) ** 2;
    s += 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  return s;
}

/** 球面多边形面积（平方米，等积近似：球面超额法）。 */
export function polygonAreaM2(pts: LngLat[]): number {
  if (pts.length < 3) return 0;
  const R = 6371008.8, r = Math.PI / 180;
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const [lo1, la1] = pts[i], [lo2, la2] = pts[(i + 1) % pts.length];
    sum += (lo2 - lo1) * r * (2 + Math.sin(la1 * r) + Math.sin(la2 * r));
  }
  return Math.abs((sum * R * R) / 2);
}
