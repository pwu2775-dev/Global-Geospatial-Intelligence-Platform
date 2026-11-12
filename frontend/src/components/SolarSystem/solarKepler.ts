/**
 * 二体开普勒传播：把后端目录里的轨道根数快照换算成任意时刻的 ICRF 位置。
 * - 日心小天体（JPL SBDB）：黄道 J2000 吻切根数 q / e / i / Ω / ω / Tp，支持椭圆与双曲线；
 * - 行星卫星（JPL Horizons 拟合）：相对母星的平根数 a / e / i / Ω / ϖ / L0 / n，ICRF 赤道系。
 * 只用于可视化定位：远离历元时精度下降，界面须如实标注「根数传播（近似）」。
 */
export interface OrbitElements {
  frame: "ECLIPJ2000" | "ICRF";
  /** 10 = 太阳；其余为母星目录 id。 */
  center: number;
  epoch_jd: number;
  e: number;
  i: number;
  om: number;
  q_au?: number;
  w?: number;
  tp_jd?: number;
  a_km?: number;
  varpi?: number;
  l0?: number;
  n_deg_day?: number;
  period_days?: number;
  source?: string;
}

export const AU_KM = 149_597_870.7;
/** 高斯引力常数（rad/day，a 以 AU 计）。 */
const GAUSS_K = 0.01720209895;
const OBLIQUITY = (23.4392911 * Math.PI) / 180;
const COS_OBL = Math.cos(OBLIQUITY);
const SIN_OBL = Math.sin(OBLIQUITY);
const RAD = Math.PI / 180;

export type Vec3 = [number, number, number];

/** UTC 毫秒 → 儒略日（忽略 TDB−UTC 的约 69 秒，对可视化无影响）。 */
export function jdFromMs(ms: number): number {
  return ms / 86_400_000 + 2_440_587.5;
}

export function solveElliptic(meanAnomaly: number, e: number): number {
  const m = Math.atan2(Math.sin(meanAnomaly), Math.cos(meanAnomaly));
  let ecc = e < 0.8 ? m : Math.PI * Math.sign(m || 1);
  for (let k = 0; k < 30; k++) {
    const delta = (ecc - e * Math.sin(ecc) - m) / (1 - e * Math.cos(ecc));
    ecc -= delta;
    if (Math.abs(delta) < 1e-12) break;
  }
  return ecc;
}

export function solveHyperbolic(meanAnomaly: number, e: number): number {
  let h = Math.asinh(meanAnomaly / e);
  for (let k = 0; k < 50; k++) {
    const delta = (e * Math.sinh(h) - h - meanAnomaly) / (e * Math.cosh(h) - 1);
    h -= delta;
    if (Math.abs(delta) < 1e-12) break;
  }
  return h;
}

/** 轨道面坐标 (x 指向近点) → 参考系；ECLIPJ2000 再转到 ICRF 赤道系。 */
function toFrame(el: OrbitElements, argPeri: number, x: number, y: number): Vec3 {
  const w = argPeri * RAD, om = el.om * RAD, inc = el.i * RAD;
  const cw = Math.cos(w), sw = Math.sin(w), co = Math.cos(om), so = Math.sin(om), ci = Math.cos(inc), si = Math.sin(inc);
  const X = (co * cw - so * sw * ci) * x + (-co * sw - so * cw * ci) * y;
  const Y = (so * cw + co * sw * ci) * x + (-so * sw + co * cw * ci) * y;
  const Z = sw * si * x + cw * si * y;
  if (el.frame === "ICRF") return [X, Y, Z];
  return [X, Y * COS_OBL - Z * SIN_OBL, Y * SIN_OBL + Z * COS_OBL];
}

const isMoonLike = (el: OrbitElements) => el.a_km !== undefined && el.l0 !== undefined && el.n_deg_day !== undefined;

/** 相对 center 的位置（AU，ICRF）。根数不完整返回 null。 */
export function elementPositionAu(el: OrbitElements, jd: number): Vec3 | null {
  if (isMoonLike(el)) {
    const a = el.a_km! / AU_KM;
    const varpi = el.varpi ?? el.om;
    const mean = ((el.l0! + el.n_deg_day! * (jd - el.epoch_jd) - varpi) % 360) * RAD;
    const ecc = solveElliptic(mean, el.e);
    return toFrame(el, varpi - el.om, a * (Math.cos(ecc) - el.e), a * Math.sqrt(1 - el.e * el.e) * Math.sin(ecc));
  }
  if (el.q_au === undefined || el.w === undefined || el.tp_jd === undefined) return null;
  const dt = jd - el.tp_jd;
  if (el.e < 1) {
    const a = el.q_au / (1 - el.e);
    const ecc = solveElliptic((GAUSS_K / Math.pow(a, 1.5)) * dt, el.e);
    return toFrame(el, el.w, a * (Math.cos(ecc) - el.e), a * Math.sqrt(1 - el.e * el.e) * Math.sin(ecc));
  }
  const a = el.q_au / Math.max(1e-9, el.e - 1);
  const h = solveHyperbolic((GAUSS_K / Math.pow(a, 1.5)) * dt, el.e);
  return toFrame(el, el.w, a * (el.e - Math.cosh(h)), a * Math.sqrt(el.e * el.e - 1) * Math.sinh(h));
}

/** 轨道折线（AU，ICRF，相对 center）。椭圆闭合；双曲线取 maxAu 以内的一段弧。 */
export function elementOrbitAu(el: OrbitElements, segments = 256, maxAu = 90): Vec3[] {
  const points: Vec3[] = [];
  if (isMoonLike(el)) {
    const a = el.a_km! / AU_KM, b = a * Math.sqrt(1 - el.e * el.e), arg = (el.varpi ?? el.om) - el.om;
    for (let k = 0; k <= segments; k++) {
      const ecc = (k / segments) * Math.PI * 2;
      points.push(toFrame(el, arg, a * (Math.cos(ecc) - el.e), b * Math.sin(ecc)));
    }
    return points;
  }
  if (el.q_au === undefined || el.w === undefined) return points;
  if (el.e < 1) {
    const a = el.q_au / (1 - el.e), b = a * Math.sqrt(1 - el.e * el.e);
    for (let k = 0; k <= segments; k++) {
      // 偏近点角在近日点附近加密，高偏心率彗星的近日弧才不会折成多边形。
      const u = (k / segments) * 2 - 1;
      const ecc = Math.PI * (el.e > 0.6 ? Math.sign(u) * Math.pow(Math.abs(u), 1.6) : u);
      points.push(toFrame(el, el.w, a * (Math.cos(ecc) - el.e), b * Math.sin(ecc)));
    }
    return points;
  }
  const a = el.q_au / Math.max(1e-9, el.e - 1);
  const hMax = Math.acosh(Math.max(1.0001, (maxAu / a + 1) / el.e));
  const b = a * Math.sqrt(el.e * el.e - 1);
  for (let k = 0; k <= segments; k++) {
    const h = ((k / segments) * 2 - 1) * hMax;
    points.push(toFrame(el, el.w, a * (el.e - Math.cosh(h)), b * Math.sinh(h)));
  }
  return points;
}

/**
 * 以天体当前位置为中心的局部加密轨道：椭圆按偏近点角、双曲线按双曲近点角，离当前点的偏角取立方分布，
 * 越靠近天体越密。全周均匀取样的弦高误差在几十 AU 外的天体上可达数千场景单位（几千公里），
 * 镜头贴近小天体时看起来「不在自己的轨道上」；局部加密后近处误差降到可忽略。
 * 卫星（相对母星的平根数）仍用整圈取样，返回 null。
 */
export function elementOrbitLocalAu(el: OrbitElements, jd: number, half = 1200, maxAu = 90): Vec3[] | null {
  if (isMoonLike(el)) return null;
  if (el.q_au === undefined || el.w === undefined || el.tp_jd === undefined) return null;
  const points: Vec3[] = [];
  const dt = jd - el.tp_jd;
  if (el.e < 1) {
    const a = el.q_au / (1 - el.e), b = a * Math.sqrt(1 - el.e * el.e);
    const e0 = solveElliptic((GAUSS_K / Math.pow(a, 1.5)) * dt, el.e);
    for (let k = -half; k <= half; k++) {
      const x = k / half;
      const ecc = e0 + Math.sign(x) * Math.pow(Math.abs(x), 3) * Math.PI;
      points.push(toFrame(el, el.w, a * (Math.cos(ecc) - el.e), b * Math.sin(ecc)));
    }
    return points;
  }
  const a = el.q_au / Math.max(1e-9, el.e - 1), b = a * Math.sqrt(el.e * el.e - 1);
  const hMax = Math.acosh(Math.max(1.0001, (maxAu / a + 1) / el.e));
  const h0 = solveHyperbolic((GAUSS_K / Math.pow(a, 1.5)) * dt, el.e);
  const up = Math.max(0, hMax - h0), down = Math.max(0, h0 + hMax);
  for (let k = -half; k <= half; k++) {
    const x = k / half;
    const h = x >= 0 ? h0 + Math.pow(x, 3) * up : h0 - Math.pow(-x, 3) * down;
    points.push(toFrame(el, el.w, a * (el.e - Math.cosh(h)), b * Math.sinh(h)));
  }
  return points;
}

/** 平近点角每天的变化量（rad/天）：局部轨道要在天体走过一小段后重建。 */
export function meanMotionRadPerDay(el: OrbitElements): number {
  if (el.q_au === undefined) return 0;
  const a = el.e < 1 ? el.q_au / (1 - el.e) : el.q_au / Math.max(1e-9, el.e - 1);
  return GAUSS_K / Math.pow(Math.abs(a), 1.5);
}
