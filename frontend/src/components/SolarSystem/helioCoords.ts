/**
 * 日球层坐标：ICRF 日心（太阳系工作区场景坐标） ↔ HEEQ（DONKI CME 方向、耀斑源位置所用）。
 *
 * HEEQ：Z = 太阳自转轴；X = 日地连线在太阳赤道面上的投影（指向地球一侧）；Y = Z × X。
 * 要定 X 轴就得知道「那一刻」地球在哪——CME 往往在发射几天后才画到，场景当前时刻的地球位置会差几度，
 * 所以这里用低精度太阳历（Meeus/USNO，约 0.01°）按任意时刻自行计算，不依赖场景。
 */

export type Vec3 = [number, number, number];

const D2R = Math.PI / 180;
export const AU_KM = 149_597_870.7;
export const R_SUN_KM = 695_700;
/** 太阳恒星自转周期 25.38 天（Carrington 自转的恒星周期），与 Solar-MACH 一致。 */
export const OMEGA_SUN = (2 * Math.PI) / (25.38 * 86400);

/** IAU 太阳北极（ICRF）：RA 286.13°，Dec 63.87°。 */
const POLE: Vec3 = (() => {
  const a = 286.13 * D2R, d = 63.87 * D2R;
  return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
})();
const EPS_J2000 = 23.4392911 * D2R;

export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const unit = (a: Vec3): Vec3 => { const n = norm(a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
export const angleDeg = (a: Vec3, b: Vec3) => Math.acos(Math.max(-1, Math.min(1, dot(unit(a), unit(b))))) / D2R;

/** 地球日心位置（ICRF，AU）。黄经按岁差换回 J2000 历元后再转赤道坐标。 */
export function earthHelioIcrf(ms: number): Vec3 {
  const d = ms / 86_400_000 + 2440587.5 - 2451545.0;
  const g = (357.528 + 0.9856003 * d) * D2R;
  const L = 280.460 + 0.9856474 * d;
  const lambdaSun = L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g);
  const R = 1.00014 - 0.01671 * Math.cos(g) - 0.00014 * Math.cos(2 * g);
  const precession = 1.3969713 * (d / 36525);                 // 黄经岁差（度/世纪）
  const lam = (lambdaSun + 180 - precession) * D2R;
  const x = R * Math.cos(lam), y = R * Math.sin(lam);
  return [x, y * Math.cos(EPS_J2000), y * Math.sin(EPS_J2000)];
}

export interface Basis { x: Vec3; y: Vec3; z: Vec3 }

export function heeqBasis(ms: number, earth: Vec3 = earthHelioIcrf(ms)): Basis {
  const z = POLE;
  const e = unit(earth);
  const x = unit([e[0] - dot(e, z) * z[0], e[1] - dot(e, z) * z[1], e[2] - dot(e, z) * z[2]]);
  return { x, y: cross(z, x), z };
}

/** HEEQ 经纬度（度，西经为正）→ ICRF 单位向量。 */
export function heeqToIcrf(lonDeg: number, latDeg: number, ms: number, basis: Basis = heeqBasis(ms)): Vec3 {
  const lo = lonDeg * D2R, la = latDeg * D2R;
  const c = Math.cos(la);
  const { x, y, z } = basis;
  return [
    c * Math.cos(lo) * x[0] + c * Math.sin(lo) * y[0] + Math.sin(la) * z[0],
    c * Math.cos(lo) * x[1] + c * Math.sin(lo) * y[1] + Math.sin(la) * z[1],
    c * Math.cos(lo) * x[2] + c * Math.sin(lo) * y[2] + Math.sin(la) * z[2],
  ];
}

/** ICRF 向量 → HEEQ {lon, lat}（度）。 */
export function icrfToHeeq(v: Vec3, ms: number, basis: Basis = heeqBasis(ms)): { lon: number; lat: number } {
  const n = norm(v) || 1;
  return {
    lon: Math.atan2(dot(v, basis.y), dot(v, basis.x)) / D2R,
    lat: Math.asin(Math.max(-1, Math.min(1, dot(v, basis.z) / n))) / D2R,
  };
}

/** DONKI 的日面位置（Stonyhurst，按 HEEQ 处理）："S12W45" → {lat:-12, lon:45}；E 为负经度。 */
export function parseSourceLocation(s: string | null | undefined): { lat: number; lon: number } | null {
  const m = /^\s*([NS])(\d{1,2})([EW])(\d{1,3})\s*$/i.exec(s ?? "");
  if (!m) return null;
  const lat = Number(m[2]) * (m[1].toUpperCase() === "S" ? -1 : 1);
  const lon = Number(m[4]) * (m[3].toUpperCase() === "E" ? -1 : 1);
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}
