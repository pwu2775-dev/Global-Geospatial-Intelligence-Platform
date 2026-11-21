/**
 * 到达时间预报验证，口径同 CCMC CME Scoreboard（Riley et al. 2018；Kay et al. 2024）：
 * 误差 = 实测到达 − 预报到达（小时）：正值 = 实测晚于预报（预报偏早），负值 = 预报偏晚。
 * 命中：|误差| < 30 h（同 CCMC 2010–2016 WSA-ENLIL+Cone 验证）。
 */

export interface VerifyStats { n: number; bias: number | null; mae: number | null; sd: number | null; hitRate: number | null }

/** Scoreboard 基准（Kay et al. 2024，1702 次预报）。 */
export const SCOREBOARD = { bias: -2.5, mae: 13.2, sd: 17.4 } as const;
export const HIT_HOURS = 30;

export function verify(errorsHours: readonly number[]): VerifyStats {
  const e = errorsHours.filter(Number.isFinite);
  const n = e.length;
  if (!n) return { n: 0, bias: null, mae: null, sd: null, hitRate: null };
  const bias = e.reduce((a, b) => a + b, 0) / n;
  const mae = e.reduce((a, b) => a + Math.abs(b), 0) / n;
  const sd = n > 1 ? Math.sqrt(e.reduce((a, b) => a + (b - bias) ** 2, 0) / (n - 1)) : null;
  const hitRate = e.filter((x) => Math.abs(x) < HIT_HOURS).length / n;
  return { n, bias, mae, sd, hitRate };
}
