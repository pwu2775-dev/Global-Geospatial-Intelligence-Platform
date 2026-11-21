/**
 * 地球磁层经验模型（太阳系工作区三维图形与地球地图共用）。单位：地球半径 Re，nPa，nT。
 *
 *  · 磁层顶：Shue et al. (1998, JGR 103, 17691)
 *      r = r0·(2 / (1 + cos θ))^α，r0 = (10.22 + 1.29·tanh(0.184·(Bz + 8.14)))·Dp^(−1/6.6)，α = (0.58 − 0.007·Bz)·(1 + 0.024·ln Dp)
 *  · 弓激波日下点：Farris & Russell (1994) Rbs = Rmp·(1 + 1.1·((γ−1)M² + 2) / ((γ+1)(M² − 1)))，γ = 5/3，磁声马赫数取典型 8；
 *    形状用以地球为焦点的圆锥曲线，偏心率 0.81（Fairfield 1971 量级），只作示意。
 *  · 等离子体层顶：Carpenter & Anderson (1992) Lpp = 5.6 − 0.46·Kp_max（前 24 小时最大 Kp）；外辐射带内缘近似在这里。
 *  · 辐射带：中心偶极场线 r = L·cos²λ；内带 L≈1.2–2.5（质子为主），槽区 2–3，外带 L≈3–7（电子为主）。示意，不是通量模型。
 */

import { DIPOLE_POLE } from "./spaceWeatherEffects";

export const RE_KM = 6371;
export const GEO_RE = 6.62;                                // 地球静止轨道半径（42 164 km）

/** 太阳风动压（nPa）：1.6726e-6 · n[cm⁻³] · v²[km/s]。 */
export function dynamicPressure(n: number, v: number): number {
  return 1.6726e-6 * n * v * v;
}

export function shue(dp: number, bz: number): { r0: number; alpha: number } {
  const p = Math.max(0.1, dp);
  const r0 = (10.22 + 1.29 * Math.tanh(0.184 * (bz + 8.14))) * Math.pow(p, -1 / 6.6);
  const alpha = (0.58 - 0.007 * bz) * (1 + 0.024 * Math.log(p));
  return { r0, alpha };
}
export const shueR = (m: { r0: number; alpha: number }, thetaRad: number) => m.r0 * Math.pow(2 / (1 + Math.cos(thetaRad)), m.alpha);

export function bowShockStandoff(r0: number, mach = 8): number {
  const g = 5 / 3, M2 = mach * mach;
  return r0 * (1 + 1.1 * (((g - 1) * M2 + 2) / ((g + 1) * (M2 - 1))));
}
export const BOW_ECC = 0.81;
/** 弓激波圆锥曲线：r(θ) = Lsr/(1 + e·cos θ)，Lsr 由日下点距离定出；θ 太大时（双曲线渐近）返回 null。 */
export function bowShockR(standoff: number, thetaRad: number): number | null {
  const L = standoff * (1 + BOW_ECC);
  const d = 1 + BOW_ECC * Math.cos(thetaRad);
  return d > 0.4 ? L / d : null;            // e < 1 的椭圆会在地球背后闭合，真实弓激波是开口的：只画到约 138°
}

export function plasmapauseL(kpMax24: number): number {
  return Math.max(1.5, 5.6 - 0.46 * Math.max(0, Math.min(9, kpMax24)));
}

/** L 壳层在地面的足点地磁纬度（度）：cos²λ = 1/L。 */
export function footprintMlat(L: number): number {
  return (Math.acos(1 / Math.sqrt(Math.max(1, L))) * 180) / Math.PI;
}

/** 偶极场线（偶极坐标系：z = 磁轴，经度 φ），从南足点到北足点，单位 Re。 */
export function dipoleFieldLine(L: number, phiRad: number, n = 40): [number, number, number][] {
  const lam = Math.acos(1 / Math.sqrt(L));
  const out: [number, number, number][] = [];
  for (let k = 0; k < n; k++) {
    const l = -lam + (2 * lam * k) / (n - 1);
    const r = L * Math.cos(l) ** 2;
    out.push([r * Math.cos(l) * Math.cos(phiRad), r * Math.cos(l) * Math.sin(phiRad), r * Math.sin(l)]);
  }
  return out;
}

/** 磁偶极北极（地理）在 ICRF 中的单位向量：地固系 → 绕 z 转 GMST（忽略岁差章动，约 0.3°）。 */
export function dipoleAxisIcrf(ms: number): [number, number, number] {
  const d = ms / 86_400_000 + 2440587.5 - 2451545.0;
  const gmst = (((280.46061837 + 360.98564736629 * d) % 360) + 360) % 360;
  const la = (DIPOLE_POLE.lat * Math.PI) / 180, lo = ((DIPOLE_POLE.lon + gmst) * Math.PI) / 180;
  return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
}

export interface MagnetoState {
  time: number; n: number | null; v: number | null; bz: number | null; dp: number | null;
  r0: number | null; alpha: number | null; bowShock: number | null; kp: number | null; kpMax24: number | null; lpp: number | null;
  geoExposed: boolean | null;
}

export interface CondRow { time: string; speed: number | null; density?: number | null; bz?: number | null; kp: number | null }

/** 逐小时序列 → 磁层状态序列（缺测的小时相应字段为 null，不插值）。 */
export function magnetoSeries(rows: CondRow[]): MagnetoState[] {
  const sorted = [...rows].sort((a, b) => a.time.localeCompare(b.time));
  const t = sorted.map((r) => Date.parse(r.time));
  return sorted.map((r, k) => {
    let kpMax: number | null = null;
    for (let j = k; j >= 0 && t[k] - t[j] < 24 * 3_600_000; j--) {
      const v = sorted[j].kp;
      if (v != null) kpMax = kpMax == null ? v : Math.max(kpMax, v);
    }
    const dp = r.density != null && r.speed != null ? dynamicPressure(r.density, r.speed) : null;
    const m = dp != null && r.bz != null ? shue(dp, r.bz) : null;
    return {
      time: t[k], n: r.density ?? null, v: r.speed, bz: r.bz ?? null, dp,
      r0: m?.r0 ?? null, alpha: m?.alpha ?? null, bowShock: m ? bowShockStandoff(m.r0) : null,
      kp: r.kp, kpMax24: kpMax, lpp: kpMax != null ? plasmapauseL(kpMax) : null,
      geoExposed: m ? m.r0 < GEO_RE : null,
    };
  });
}

/** 磁层顶压入地球静止轨道以内的时段（间隔不超过 3 小时的合并，缺测的一两小时不把一次事件拆成几段）。 */
export function geoExposures(series: MagnetoState[]): { start: number; end: number; minR0: number }[] {
  const out: { start: number; end: number; minR0: number }[] = [];
  for (const s of series) {
    if (!s.geoExposed || s.r0 == null) continue;
    const last = out[out.length - 1];
    if (last && s.time - last.end <= 3 * 3_600_000) { last.end = s.time; last.minR0 = Math.min(last.minR0, s.r0); }
    else out.push({ start: s.time, end: s.time, minR0: s.r0 });
  }
  return out;
}

/** 取某时刻（±2 小时内最近的有值记录）的磁层状态。 */
export function magnetoAt(series: MagnetoState[], ms: number): MagnetoState | null {
  let best: MagnetoState | null = null, dt = Infinity;
  for (const s of series) {
    const d = Math.abs(s.time - ms);
    if (s.r0 != null && d < dt) { best = s; dt = d; }
  }
  return best && dt <= 2 * 3_600_000 ? best : null;
}
