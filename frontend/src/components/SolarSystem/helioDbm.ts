/**
 * CME 阻力模型（DBM，Vršnak et al. 2013）解析解：
 *   r(t) = r0 + w·t ± (1/γ)·ln(1 ± γ·Δv·t)，v(t) = Δv / (1 ± γ·Δv·t) + w，Δv = v0 − w（正号用于 Δv ≥ 0）。
 * 单位：km、s；γ 单位 km⁻¹（典型 0.1–2 ×10⁻⁷，默认 0.2×10⁻⁷）。r0 取 DONKI 分析的 21.5 R☉。
 * 前沿视为以太阳为心的球冠（与 ENLIL 锥模型一致），目标偏离 CME 轴线超过半角即视为不命中。
 * 这是一维简化模型，只作为与官方 ENLIL 预报、实测激波到达的对照。
 */

import { R_SUN_KM } from "./helioCoords";

export const DBM_GAMMA = 0.2e-7;
export const R0_KM = 21.5 * R_SUN_KM;
export const DEFAULT_WIND = 400;

export function dbmDistanceKm(tSec: number, v0: number, w: number, gamma = DBM_GAMMA, r0 = R0_KM): number {
  if (tSec <= 0) return r0;
  const dv = v0 - w;
  if (dv === 0) return r0 + w * tSec;
  const s = dv > 0 ? 1 : -1;
  return r0 + w * tSec + (s / gamma) * Math.log(1 + s * gamma * dv * tSec);
}

export function dbmSpeed(tSec: number, v0: number, w: number, gamma = DBM_GAMMA): number {
  const dv = v0 - w;
  const s = dv >= 0 ? 1 : -1;
  return dv / (1 + s * gamma * dv * Math.max(0, tSec)) + w;
}

/** 到达距离 targetKm 的时刻（距 r0 时刻的秒数）与到达速度；偏离角超过半角返回 null。 */
export function dbmArrival(
  v0: number, w: number, halfAngleDeg: number, targetKm: number, sepDeg: number, gamma = DBM_GAMMA,
): { tSec: number; speed: number } | null {
  if (sepDeg > halfAngleDeg || targetKm <= R0_KM) return null;
  let lo = 0, hi = 60 * 86400;
  if (dbmDistanceKm(hi, v0, w, gamma) < targetKm) return null;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (dbmDistanceKm(mid, v0, w, gamma) < targetKm) lo = mid; else hi = mid;
  }
  return { tSec: hi, speed: dbmSpeed(hi, v0, w, gamma) };
}
