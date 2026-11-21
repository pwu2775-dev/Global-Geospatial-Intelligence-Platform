/**
 * 拉格朗日点与希尔球（圆型限制性三体问题）。纯函数，不依赖场景。
 * 旋转系：质心为原点，主天体在 (−μ, 0)，次天体在 (1−μ, 0)，长度以两者距离为单位。
 */

export type Vec3 = [number, number, number];

/** GM（km³/s²，DE440）。日–地系统的次天体取地月合计。 */
export const GM = {
  sun: 132_712_440_041.9, mercury: 22_031.87, venus: 324_858.59, earthMoon: 403_503.24, earth: 398_600.44, moon: 4_902.80,
  mars: 42_828.37, jupiter: 126_712_764.1, saturn: 37_940_584.8, uranus: 5_794_556.4, neptune: 6_836_527.1,
} as const;

export interface LagrangeSystem {
  key: string; label: string; primaryId: number; secondaryId: number; gm1: number; gm2: number;
  /** 已知特洛伊天体（L4+L5），近似值，取自 MPC 名录 2025 年前后。 */
  trojans: string;
}

export const SYSTEMS: LagrangeSystem[] = [
  { key: "sun-mercury", label: "日–水", primaryId: 10, secondaryId: 199, gm1: GM.sun, gm2: GM.mercury, trojans: "未发现" },
  { key: "sun-venus", label: "日–金", primaryId: 10, secondaryId: 299, gm1: GM.sun, gm2: GM.venus, trojans: "1（2013 ND15）" },
  { key: "sun-earth", label: "日–地", primaryId: 10, secondaryId: 399, gm1: GM.sun, gm2: GM.earthMoon, trojans: "2（2010 TK7、2020 XL5）" },
  { key: "sun-mars", label: "日–火", primaryId: 10, secondaryId: 499, gm1: GM.sun, gm2: GM.mars, trojans: "约 17（以 L5 为主）" },
  { key: "sun-jupiter", label: "日–木", primaryId: 10, secondaryId: 599, gm1: GM.sun, gm2: GM.jupiter, trojans: "约 1.5 万（露西号探访中）" },
  { key: "sun-saturn", label: "日–土", primaryId: 10, secondaryId: 699, gm1: GM.sun, gm2: GM.saturn, trojans: "1（2019 UO14，暂时性）" },
  { key: "sun-uranus", label: "日–天王", primaryId: 10, secondaryId: 799, gm1: GM.sun, gm2: GM.uranus, trojans: "2（2011 QF99、2014 YX49）" },
  { key: "sun-neptune", label: "日–海王", primaryId: 10, secondaryId: 899, gm1: GM.sun, gm2: GM.neptune, trojans: "约 30" },
  { key: "earth-moon", label: "地–月", primaryId: 399, secondaryId: 301, gm1: GM.earth, gm2: GM.moon, trojans: "无（L4/L5 仅有尘埃云的争议观测）" },
];

export const massRatio = (gm1: number, gm2: number) => gm2 / (gm1 + gm2);

/** 共线点的旋转系 x 坐标（L1、L2、L3）。 */
export function collinearPoints(mu: number): [number, number, number] {
  const f = (x: number) => {
    const r1 = x + mu, r2 = x - 1 + mu;
    return x - ((1 - mu) * r1) / Math.abs(r1) ** 3 - (mu * r2) / Math.abs(r2) ** 3;
  };
  const df = (x: number) => 1 + (2 * (1 - mu)) / Math.abs(x + mu) ** 3 + (2 * mu) / Math.abs(x - 1 + mu) ** 3;
  const solve = (x0: number) => {
    let x = x0;
    for (let k = 0; k < 60; k++) { const dx = f(x) / df(x); x -= dx; if (Math.abs(dx) < 1e-15) break; }
    return x;
  };
  const h = Math.cbrt(mu / 3);
  return [solve(1 - mu - h), solve(1 - mu + h), solve(-1 - (5 * mu) / 12)];
}

/** 五个点的旋转系坐标（z = 0）。 */
export function lagrangePoints(mu: number): [number, number][] {
  const [x1, x2, x3] = collinearPoints(mu);
  const s = Math.sqrt(3) / 2;
  return [[x1, 0], [x2, 0], [x3, 0], [0.5 - mu, s], [0.5 - mu, -s]];
}

/** 雅可比常数 C = x²+y² + 2(1−μ)/r₁ + 2μ/r₂（旋转系、速度为零时）。 */
export function jacobi(mu: number, x: number, y: number): number {
  const r1 = Math.hypot(x + mu, y), r2 = Math.hypot(x - 1 + mu, y);
  return x * x + y * y + (2 * (1 - mu)) / r1 + (2 * mu) / r2;
}

/** Routh 判据：L4/L5 线性稳定当且仅当 μ < μ_c = (1 − √(23/27))/2 ≈ 0.03852。 */
export const ROUTH_MU = (1 - Math.sqrt(23 / 27)) / 2;

export const hillRadius = (r: number, mu: number) => r * Math.cbrt(mu / 3);

const ECL_POLE: Vec3 = [0, -Math.sin(23.4392911 * Math.PI / 180), Math.cos(23.4392911 * Math.PI / 180)];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => { const n = Math.hypot(...a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };

/**
 * 惯性系下五个点的位置：由主、次天体位置定 x 轴，轨道法向取黄道北极（行星与月球都是顺行，L4 领先次天体）。
 * 单位与输入一致。
 */
export function placePoints(primary: Vec3, secondary: Vec3, mu: number, normal: Vec3 = ECL_POLE): Vec3[] {
  const d = sub(secondary, primary), r = Math.hypot(...d);
  const u = unit(d);
  const v = unit(cross(normal, u));          // 顺行方向
  const bary: Vec3 = [primary[0] + mu * d[0], primary[1] + mu * d[1], primary[2] + mu * d[2]];
  return lagrangePoints(mu).map(([x, y]) => [
    bary[0] + r * (x * u[0] + y * v[0]), bary[1] + r * (x * u[1] + y * v[1]), bary[2] + r * (x * u[2] + y * v[2]),
  ]);
}

export interface SystemStats {
  mu: number; r: number; hill: number;
  /** 各点到次天体的距离（与 r 同单位）；L3、L4、L5 改给到主天体。 */
  l1: number; l2: number; l3: number; l45: number;
  jacobi: number[]; stable45: boolean;
}

export function systemStats(gm1: number, gm2: number, r: number): SystemStats {
  const mu = massRatio(gm1, gm2);
  const [x1, x2, x3] = collinearPoints(mu);
  const pts = lagrangePoints(mu);
  return {
    mu, r, hill: hillRadius(r, mu),
    l1: (1 - mu - x1) * r, l2: (x2 - 1 + mu) * r, l3: (x3 + mu) * -r, l45: r,
    jacobi: pts.map(([x, y]) => jacobi(mu, x, y)), stable45: mu < ROUTH_MU,
  };
}

/** 雅可比常数网格（第一维 = x，第二维 = y，与 contourSegments 一致），用于零速度曲线；靠近天体处截断防止发散。 */
export function jacobiGrid(mu: number, cx: number, cy: number, half: number, n: number, cap: number): number[][] {
  const g: number[][] = [];
  for (let i = 0; i < n; i++) {
    const row: number[] = [];
    const x = cx - half + (2 * half * i) / (n - 1);
    for (let j = 0; j < n; j++) row.push(Math.min(cap, jacobi(mu, x, cy - half + (2 * half * j) / (n - 1))));
    g.push(row);
  }
  return g;
}
