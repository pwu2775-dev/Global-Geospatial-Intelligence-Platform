/**
 * 全球气候分析纯函数：线性趋势 / 近 N 年增速 / 当前值排名 / 基线偏差 / 年份叠加统计 / 排放占比。
 * 全部由真实序列现算，不含硬编码结论；无副作用，便于单测（见 analysis.test.ts）。
 */

import { fill, textOf } from "../../i18n/catalog";
import { P6D_ANALYSIS_FORMAT_TEXT } from "../../i18n/catalogs/p6dAnalysisFormat";
import { currentLanguage } from "../../i18n/store";
import type { Language } from "../../i18n/types";

export interface TrendResult {
  /** 斜率：每「年」的变化量（x 为十进制年份） */
  slopePerYear: number;
  slopePerDecade: number;
  intercept: number;
  /** 决定系数 R²，样本方差为 0 时为 0 */
  r2: number;
  n: number;
  /** 所用区间（十进制年份，含首尾） */
  x0: number;
  x1: number;
}

/** 最小二乘直线拟合 y = a + b·x。少于 2 个有限点或 x 全相同 → null。 */
export function linearTrend(xs: number[], ys: number[]): TrendResult | null {
  const px: number[] = [], py: number[] = [];
  const len = Math.min(xs.length, ys.length);
  for (let i = 0; i < len; i++) {
    if (Number.isFinite(xs[i]) && Number.isFinite(ys[i])) { px.push(xs[i]); py.push(ys[i]); }
  }
  const n = px.length;
  if (n < 2) return null;
  const mx = px.reduce((a, b) => a + b, 0) / n;
  const my = py.reduce((a, b) => a + b, 0) / n;
  let sxx = 0, sxy = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = px[i] - mx, dy = py[i] - my;
    sxx += dx * dx; sxy += dx * dy; syy += dy * dy;
  }
  if (sxx === 0) return null;
  const slope = sxy / sxx;
  const r2 = syy === 0 ? 0 : (sxy * sxy) / (sxx * syy);
  return {
    slopePerYear: slope, slopePerDecade: slope * 10, intercept: my - slope * mx, r2, n,
    x0: Math.min(...px), x1: Math.max(...px),
  };
}

/** "YYYY-MM" -> 年 + (月-0.5)/12；"YYYY" -> 年 + 0.5。无法解析 → NaN。 */
export function decimalYear(t: string): number {
  const m = /^(\d{4})(?:-(\d{1,2}))?$/.exec(t.trim());
  if (!m) return NaN;
  const y = Number(m[1]);
  return m[2] ? y + (Number(m[2]) - 0.5) / 12 : y + 0.5;
}

export interface SeriesPoint { t: string; v: number | null }
export interface TrendWindow extends TrendResult {
  /** 区间首尾的原始标签（如 "2016-07" / "1996"） */
  fromLabel: string;
  toLabel: string;
}

/**
 * 取序列最后一个有效点往前 `years` 年的窗口做最小二乘。
 * 月序列窗口 = 最新时点 - years（含端点附近月份）；年序列取「年份 >= 最新年 - years + 1」共 years 个点。
 */
export function trendOverLastYears(points: SeriesPoint[], years: number): TrendWindow | null {
  const valid = points
    .map((p) => ({ t: p.t, x: decimalYear(p.t), v: p.v }))
    .filter((p): p is { t: string; x: number; v: number } => Number.isFinite(p.x) && p.v != null && Number.isFinite(p.v));
  if (valid.length < 2) return null;
  const last = valid[valid.length - 1];
  const monthly = last.t.includes("-");
  const lower = monthly ? last.x - years : last.x - years + 1;
  const win = valid.filter((p) => p.x > lower - 1e-9);
  const tr = linearTrend(win.map((p) => p.x), win.map((p) => p.v));
  if (!tr) return null;
  return { ...tr, fromLabel: win[0].t, toLabel: win[win.length - 1].t };
}

export interface RankResult {
  /** 1 = 历史最高；并列取较靠前名次（严格大于当前值的个数 + 1） */
  rankHigh: number;
  /** 1 = 历史最低 */
  rankLow: number;
  /** 样本总数（含当前值） */
  total: number;
  /** 百分位：样本中不高于当前值的比例 0–100（含自身，取平均并列） */
  percentile: number;
}

/** 当前值在「历史同日序列」中的位置。history 不含当前值本身；非有限值被忽略。 */
export function rankInHistory(value: number, history: Array<number | null | undefined>): RankResult | null {
  if (!Number.isFinite(value)) return null;
  const h = history.filter((v): v is number => v != null && Number.isFinite(v));
  if (h.length === 0) return null;
  const higher = h.filter((v) => v > value).length;
  const lower = h.filter((v) => v < value).length;
  const equal = h.length - higher - lower;
  const total = h.length + 1;
  return {
    rankHigh: higher + 1,
    rankLow: lower + 1,
    total,
    // 不高于当前值：低于的 + 相同的一半 + 自身的一半（并列取中位）
    percentile: ((lower + equal / 2 + 0.5) / total) * 100,
  };
}

/** 相对基线的偏差；基线缺失 → null。 */
export function deviationFrom(value: number | null | undefined, baseline: number | null | undefined): number | null {
  if (value == null || baseline == null || !Number.isFinite(value) || !Number.isFinite(baseline)) return null;
  return value - baseline;
}

export interface YearSeries { year: number; values: (number | null)[] }

export interface Baseline {
  mean: (number | null)[];
  min: (number | null)[];
  max: (number | null)[];
  /** 实际参与的年份数 */
  yearsUsed: number;
}

/** 基线期（含首尾年）逐日均值 / 极值包络；某日无任何有效值 → null。 */
export function baselineByDay(years: YearSeries[], from = 1991, to = 2020, days = 366): Baseline {
  const sel = years.filter((y) => y.year >= from && y.year <= to);
  const mean: (number | null)[] = [], min: (number | null)[] = [], max: (number | null)[] = [];
  for (let d = 0; d < days; d++) {
    let s = 0, c = 0, lo = Infinity, hi = -Infinity;
    for (const y of sel) {
      const v = y.values[d];
      if (v == null || !Number.isFinite(v)) continue;
      s += v; c++; if (v < lo) lo = v; if (v > hi) hi = v;
    }
    mean.push(c ? s / c : null);
    min.push(c ? lo : null);
    max.push(c ? hi : null);
  }
  return { mean, min, max, yearsUsed: sel.length };
}

/** 该年最后一个有效日的下标；全空 → -1。 */
export function lastValidIndex(values: (number | null)[]): number {
  for (let i = values.length - 1; i >= 0; i--) {
    const v = values[i];
    if (v != null && Number.isFinite(v)) return i;
  }
  return -1;
}

export interface DailySummary {
  year: number;
  /** 0 起的 day-of-year 下标 */
  dayIndex: number;
  value: number;
  rank: RankResult | null;
  baseline: number | null;
  deviation: number | null;
  /** 同日历史最高 / 最低（不含当前年）的年份与值 */
  highest: { year: number; value: number } | null;
  lowest: { year: number; value: number } | null;
  /** 参与比较的其他年份数 */
  compared: number;
}

/**
 * 以「最近一年最后一个有效日」为「今天」：与其他年份同一 day-of-year 比较，
 * 给出排名/百分位、相对基线偏差、同日最高/最低年。
 */
export function summarizeToday(years: YearSeries[], baseFrom = 1991, baseTo = 2020): DailySummary | null {
  const sorted = [...years].sort((a, b) => a.year - b.year);
  for (let k = sorted.length - 1; k >= 0; k--) {
    const cur = sorted[k];
    const idx = lastValidIndex(cur.values);
    if (idx < 0) continue;
    const value = cur.values[idx] as number;
    const others = sorted.filter((y) => y.year !== cur.year)
      .map((y) => ({ year: y.year, v: y.values[idx] }))
      .filter((o): o is { year: number; v: number } => o.v != null && Number.isFinite(o.v));
    let highest: DailySummary["highest"] = null, lowest: DailySummary["lowest"] = null;
    for (const o of others) {
      if (!highest || o.v > highest.value) highest = { year: o.year, value: o.v };
      if (!lowest || o.v < lowest.value) lowest = { year: o.year, value: o.v };
    }
    const base = baselineByDay(sorted, baseFrom, baseTo).mean[idx];
    return {
      year: cur.year, dayIndex: idx, value,
      rank: rankInHistory(value, others.map((o) => o.v)),
      baseline: base, deviation: deviationFrom(value, base),
      highest, lowest, compared: others.length,
    };
  }
  return null;
}

const MONTH_ABBR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** 0 起的 day-of-year(闰年历 366 格) → "M 月 D 日" */
export function dayLabel(dayIndex: number, lang: Language = currentLanguage()): string {
  const len = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const format = (m: number, d: number) =>
    fill(textOf(lang, P6D_ANALYSIS_FORMAT_TEXT.climateDayLabel, "p6dAnalysisFormat", "climateDayLabel"), {
      m, d, mon: MONTH_ABBR[m - 1],
    });
  let d = Math.max(0, Math.round(dayIndex));
  for (let m = 0; m < 12; m++) {
    if (d < len[m]) return format(m + 1, d + 1);
    d -= len[m];
  }
  return format(12, 31);
}

/** 占比（百分数）；总量非正或缺失 → null。 */
export function emissionShare(value: number, total: number | null | undefined): number | null {
  if (!Number.isFinite(value) || total == null || !Number.isFinite(total) || total <= 0) return null;
  return (value / total) * 100;
}

/** 从序列单位推断「百万吨」为单位的换算系数（Gt→1000，Mt→1）；无法识别 → null。 */
export function toMegatonFactor(unit: string): number | null {
  if (/Gt|十亿吨/.test(unit)) return 1000;
  if (/Mt|百万吨/.test(unit)) return 1;
  return null;
}
