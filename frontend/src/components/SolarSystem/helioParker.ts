/**
 * 帕克螺旋（行星际磁场的理想形状）与 SEP 磁连通，做法同 Solar-MACH（Gieseler et al. 2023）：
 * 在太阳赤道惯性系里，经过观测者的场线满足 φ(r) = φ_obs + Ω·(r_obs − r)/V，纬度不变；
 * 足点（r = R☉）经度 = φ_obs + Ω·(r_obs − R☉)/V，位于观测者西侧。足点与耀斑源的经度差越小，
 * 高能粒子越容易沿场线直接到达该观测者。
 */

import { AU_KM, OMEGA_SUN, R_SUN_KM, heeqBasis, icrfToHeeq, norm, type Basis, type Vec3 } from "./helioCoords";

const D2R = Math.PI / 180;

export const wrap180 = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;
export const lonSeparation = (a: number, b: number) => wrap180(a - b);

/** 观测者足点的 HEEQ 经度（度）。obs 为 ICRF 日心坐标（AU），V 为太阳风速（km/s）。 */
export function footpointHeeqLon(obs: Vec3, V: number, ms: number, basis: Basis = heeqBasis(ms)): number {
  const rKm = norm(obs) * AU_KM;
  const { lon } = icrfToHeeq(obs, ms, basis);
  return wrap180(lon + (OMEGA_SUN * (rKm - R_SUN_KM) / V) / D2R);
}

/**
 * 从太阳表面到观测者的场线折线（ICRF，AU）。φ 随 r 线性变化，所以按 r 等距采样、
 * 点数按总缠绕角每 ≤ 3° 一个点（外日球层的观测者要绕好几圈，固定点数会变成锯齿）。
 */
export function parkerLine(obs: Vec3, V: number, ms: number, minPoints = 32, basis: Basis = heeqBasis(ms)): Vec3[] {
  const rObsKm = norm(obs) * AU_KM;
  if (rObsKm <= R_SUN_KM * 1.01) return [];
  const { lon, lat } = icrfToHeeq(obs, ms, basis);
  const la = lat * D2R, c = Math.cos(la), s = Math.sin(la);
  const { x, y, z } = basis;
  const total = (OMEGA_SUN * (rObsKm - R_SUN_KM)) / V;
  const n = Math.max(minPoints, Math.ceil(total / (3 * D2R)) + 1);
  const pts: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const rKm = R_SUN_KM + ((rObsKm - R_SUN_KM) * i) / (n - 1);
    const phi = lon * D2R + (OMEGA_SUN * (rObsKm - rKm)) / V;
    const r = rKm / AU_KM;
    const cp = Math.cos(phi) * c, sp = Math.sin(phi) * c;
    pts.push([
      r * (cp * x[0] + sp * y[0] + s * z[0]),
      r * (cp * x[1] + sp * y[1] + s * z[1]),
      r * (cp * x[2] + sp * y[2] + s * z[2]),
    ]);
  }
  return pts;
}
