/**
 * 行星周围人造天体的位置计算：
 * - TLE → SGP4（TEME）→ 岁差回到 J2000/ICRF（与太阳系场景坐标同一参考系）；
 * - Horizons 惯性系样本（位置 + 速度）→ 三次 Hermite 插值，精度远高于逐分钟线性插值。
 * 单位：km、km/s、毫秒（UTC）。
 */
import { propagate, twoline2satrec, type SatRec } from "satellite.js";

export type Vec3 = [number, number, number];
export interface StateVector { r: Vec3; v: Vec3 }
/** [unix 秒, x, y, z, vx, vy, vz]（相对天体质心的 ICRF，km 与 km/s） */
export type InertialSample = [number, number, number, number, number, number, number];

const ARCSEC = Math.PI / 648000;
const JD_UNIX_EPOCH = 2440587.5;

/** UTC 毫秒 → 儒略日（忽略 TT−UTC 约 69 s：对岁差角的影响小于 1e-8 rad）。 */
export const julianDay = (ms: number) => ms / 86400000 + JD_UNIX_EPOCH;

/** 日期平赤道系 → J2000：IAU 1976 岁差矩阵的转置。 */
export function precessionToJ2000(ms: number): number[] {
  const T = (julianDay(ms) - 2451545.0) / 36525;
  const zeta = (2306.2181 * T + 0.30188 * T * T + 0.017998 * T ** 3) * ARCSEC;
  const theta = (2004.3109 * T - 0.42665 * T * T - 0.041833 * T ** 3) * ARCSEC;
  const z = (2306.2181 * T + 1.09468 * T * T + 0.018203 * T ** 3) * ARCSEC;
  const [cz, sz, ct, st, cx, sx] = [Math.cos(zeta), Math.sin(zeta), Math.cos(theta), Math.sin(theta), Math.cos(z), Math.sin(z)];
  // P：J2000 → 日期；返回 Pᵀ（行主序），即日期 → J2000
  const P = [
    cz * ct * cx - sz * sx, -sz * ct * cx - cz * sx, -st * cx,
    cz * ct * sx + sz * cx, -sz * ct * sx + cz * cx, -st * sx,
    cz * st, -sz * st, ct,
  ];
  return [P[0], P[3], P[6], P[1], P[4], P[7], P[2], P[5], P[8]];
}

const mulVec = (m: number[], v: Vec3): Vec3 => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
];

export interface TleBody { satrec: SatRec; periodMin: number; inclinationDeg: number }

export function parseTle(l1: string, l2: string): TleBody | null {
  try {
    const satrec = twoline2satrec(l1, l2);
    if (satrec.error || !(satrec.no > 0)) return null;
    return { satrec, periodMin: (2 * Math.PI) / satrec.no, inclinationDeg: (satrec.inclo * 180) / Math.PI };
  } catch { return null; }
}

/** TLE 在 UTC 毫秒时刻的地心 ICRF 状态；SGP4 失败（衰减、历元过远）返回 null。 */
export function tleState(body: TleBody, ms: number): StateVector | null {
  const out = propagate(body.satrec, new Date(ms));
  if (!out || !out.position || typeof out.position === "boolean" || !out.velocity || typeof out.velocity === "boolean") return null;
  const { x, y, z } = out.position, { x: vx, y: vy, z: vz } = out.velocity;
  if (![x, y, z].every(Number.isFinite)) return null;
  const m = precessionToJ2000(ms);
  return { r: mulVec(m, [x, y, z]), v: mulVec(m, [vx, vy, vz]) };
}

/** Horizons 惯性系样本的三次 Hermite 插值；时刻落在样本窗口外返回 null。 */
export function hermiteState(samples: InertialSample[], ms: number): StateVector | null {
  if (samples.length < 2) return null;
  const t = ms / 1000;
  if (t < samples[0][0] || t > samples[samples.length - 1][0]) return null;
  let lo = 0, hi = samples.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (samples[mid][0] <= t) lo = mid; else hi = mid; }
  const a = samples[lo], b = samples[hi], h = b[0] - a[0];
  if (h <= 0) return { r: [a[1], a[2], a[3]], v: [a[4], a[5], a[6]] };
  const s = (t - a[0]) / h, s2 = s * s, s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
  const d00 = 6 * s2 - 6 * s, d10 = 3 * s2 - 4 * s + 1, d01 = -6 * s2 + 6 * s, d11 = 3 * s2 - 2 * s;
  const r: Vec3 = [0, 0, 0], v: Vec3 = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    const p0 = a[1 + k], p1 = b[1 + k], m0 = a[4 + k], m1 = b[4 + k];
    r[k] = h00 * p0 + h10 * h * m0 + h01 * p1 + h11 * h * m1;
    v[k] = (d00 * p0 + d10 * h * m0 + d01 * p1 + d11 * h * m1) / h;
  }
  return { r, v };
}

export const speedOf = (v: Vec3) => Math.hypot(v[0], v[1], v[2]);

/** 瞬时轨道倾角（度）：轨道角动量 h = r × v 与参考极轴的夹角。 */
export function inclinationDeg(state: StateVector, pole: Vec3): number | null {
  const [x, y, z] = state.r, [vx, vy, vz] = state.v;
  const h: Vec3 = [y * vz - z * vy, z * vx - x * vz, x * vy - y * vx];
  const hn = Math.hypot(h[0], h[1], h[2]);
  if (!(hn > 0)) return null;
  const c = (h[0] * pole[0] + h[1] * pole[1] + h[2] * pole[2]) / hn;
  return (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI;
}
export const rangeOf = (r: Vec3) => Math.hypot(r[0], r[1], r[2]);
