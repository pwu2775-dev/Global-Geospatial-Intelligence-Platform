/**
 * 太阳位置与晨昏线/暮光带计算（纯函数，供 TerminatorLayer.tsx 消费）。
 * 基础晨昏线用太阳地平高度角=0°的边界；高级视效额外叠加民用/航海/天文
 * 暮光带（-6°/-12°/-18°），越靠近夜半球中心叠加越深，形成渐变而非硬边。
 */

const D2R = Math.PI / 180, R2D = 180 / Math.PI;

export function julian(date: number) { return date / 86400000 + 2440587.5; }
export function gmst(j: number) { const d = j - 2451545.0; return (18.697374558 + 24.06570982441908 * d) % 24; }
export function sunEquatorial(j: number) {
  const n = j - 2451545.0;
  const L = (280.460 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * D2R;
  const lambda = (L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * D2R;
  const eps = (23.439 - 0.0000004 * n) * D2R;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda)) * R2D;
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda)) * R2D;
  return { ra, dec };
}

/** 把角度（弧度）归一化到 (-π, π]。 */
function wrapPi(a: number): number {
  const twoPi = 2 * Math.PI;
  let w = ((a + Math.PI) % twoPi + twoPi) % twoPi - Math.PI;
  return w;
}

/**
 * 给定时角/赤纬，求"太阳地平高度角恰为 elevDeg"的纬度边界。
 * 解 A·sin(lat) + B·cos(lat) = C 形式的方程（A=sin(dec), B=cos(dec)cos(ha), C=sin(elev)），
 * 用 R·sin(lat+phi)=C 的辅助角公式求解；每个周期内有两个数学解
 * （lat+phi = asin(ratio) 或 π-asin(ratio)），只有落在合法纬度范围 [-90°,90°]
 * 内的那一个才是地理纬度——两个候选解都算出来后取落在范围内的那个
 * （2026-09-03：只取第一个候选分支曾在部分经纬组合下算出 |lat|>90° 的非法纬度）。
 * |C/R|>1（该经线上全天不可能达到该高度角，极昼/极夜）时返回 null。
 */
export function solveLatForElevation(haRad: number, decRad: number, elevRad: number): number | null {
  const A = Math.sin(decRad), B = Math.cos(decRad) * Math.cos(haRad), C = Math.sin(elevRad);
  const R = Math.hypot(A, B);
  if (R < 1e-9) return null;
  const ratio = C / R;
  if (ratio < -1 || ratio > 1) return null;
  const phi = Math.atan2(B, A);
  const asinR = Math.asin(ratio);
  const cand1 = wrapPi(asinR - phi);
  const cand2 = wrapPi(Math.PI - asinR - phi);
  const halfPi = Math.PI / 2;
  if (Math.abs(cand1) <= halfPi + 1e-9) return cand1;
  if (Math.abs(cand2) <= halfPi + 1e-9) return cand2;
  return null;
}

/** 太阳地平高度角（度），用于回归校验 solveLatForElevation 的往返一致性。 */
export function sunElevationDeg(latRad: number, haRad: number, decRad: number): number {
  const s = Math.sin(latRad) * Math.sin(decRad) + Math.cos(latRad) * Math.cos(decRad) * Math.cos(haRad);
  return Math.asin(Math.max(-1, Math.min(1, s))) * R2D;
}

/**
 * 给定"太阳高度角=elevDeg"边界，沿经度采样出闭合的夜侧多边形（含边界折线）。
 * 注意：对深度负值（如 -18°天文暮光），同一经线上纬度方向可能有两个高度角
 * 交点（该经线的高度角曲线在 [-90°,90°] 区间内先降后升/先升后降，两端都在阈值
 * 同侧但中段越过阈值）——solveLatForElevation 每次只按固定优先级取其中一支，
 * 相邻经度采样点之间会在两支之间跳变，画出自相交的尖劈状伪影
 * （2026-09-04 用户反馈：南极附近出现黑色扇形拉丝）。这个函数本身对 elev=0
 * （唯一一次交点，物理上不会有第二支）是安全的，仍用于经典晨昏线；对更深的
 * 暮光阈值改用下方 computeTwilightBands 的"整体平移"近似，不再调用本函数。
 */
export function computeElevationBoundary(now: number, elevDeg: number): { night: number[][]; line: number[][] } {
  const j = julian(now);
  const { ra, dec } = sunEquatorial(j);
  const gst = gmst(j);
  const decRad = dec * D2R;
  const line: number[][] = [];
  for (let lon = -180; lon <= 180; lon += 2) {
    const ha = (gst * 15 + lon - ra) * D2R;
    const latRad = solveLatForElevation(ha, decRad, elevDeg * D2R);
    // 该经线上全天不越过此高度角（极区）：贴到当前夜侧极点，保持多边形闭合不出现缺口
    const lat = latRad === null ? (dec > 0 ? -90 : 90) : latRad * R2D;
    line.push([lon, lat]);
  }
  const darkPole = dec > 0 ? -90 : 90;
  const night = [...line, [180, darkPole], [-180, darkPole], line[0]];
  return { night, line };
}

/** 经典晨昏线（elev=0°），保持与既有 terminatorFC 输出一致。 */
export function computeTerminator(now: number) { return computeElevationBoundary(now, 0); }

export interface TwilightBand { elevDeg: number; night: number[][] }

/** 民用(-6°)/航海(-12°)/天文(-18°) 暮光带，由浅入深依次叠加。 */
export const TWILIGHT_ELEVATIONS = [0, -6, -12, -18];

/**
 * 暮光带几何：不对 -6°/-12°/-18° 分别解方程（见 computeElevationBoundary 顶部
 * 注释——深阈值在两极附近会有双解，导致自相交伪影），而是把已验证稳定、
 * 单解安全的经典晨昏线（elev=0）逐点朝夜侧极点方向平移固定纬度数
 * （6°/12°/18°，用 elevDeg 的绝对值近似——纬度差与太阳高度角差并非严格 1:1，
 * 但这里只是装饰性的渐变过渡带，不追求天文精度，与日期变更线一样标注为
 * "近似"）。平移+夹到 [-90,90] 是对已闭合曲线的连续形变，不会产生新的自
 * 相交，从根本上避开了双解问题。
 */
export function computeTwilightBands(now: number): TwilightBand[] {
  const { line, night: night0 } = computeElevationBoundary(now, 0);
  const j = julian(now);
  const { dec } = sunEquatorial(j);
  const darkPole = dec > 0 ? -90 : 90;
  const dir = darkPole > 0 ? 1 : -1;
  return TWILIGHT_ELEVATIONS.map((elevDeg) => {
    if (elevDeg === 0) return { elevDeg, night: night0 };
    const shiftDeg = -elevDeg; // 6 / 12 / 18
    const shifted = line.map(([lon, lat]) => [lon, Math.max(-90, Math.min(90, lat + dir * shiftDeg))]);
    const night = [...shifted, [180, darkPole], [-180, darkPole], shifted[0]];
    return { elevDeg, night };
  });
}
