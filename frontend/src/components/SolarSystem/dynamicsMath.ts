import { textOf } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { SOLAR_BODY_TEXT } from "../../i18n/catalogs/solarSystemWorkspaceUi";

/** 天体动力学面板的纯函数：等值线（marching squares）、色标、网格查询、格式化。 */

export type Grid = (number | null)[][];
export type Seg = [number, number, number, number];   // 网格坐标 (i0, j0) → (i1, j1)，i 为第一维

/**
 * 单个等值线级别的线段（marching squares，线性插值）。null 格子所在的方格跳过。
 * 坐标单位为网格下标（可为小数），调用方再映射到像素。
 */
export function contourSegments(g: Grid, level: number): Seg[] {
  const out: Seg[] = [];
  const n = g.length, m = g[0]?.length ?? 0;
  const lerp = (a: number, b: number) => (level - a) / (b - a);
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < m - 1; j++) {
      const a = g[i][j], b = g[i + 1][j], c = g[i + 1][j + 1], d = g[i][j + 1];
      if (a == null || b == null || c == null || d == null) continue;
      // 角点顺序：a(i,j) b(i+1,j) c(i+1,j+1) d(i,j+1)
      const pts: [number, number][] = [];
      if ((a < level) !== (b < level)) pts.push([i + lerp(a, b), j]);
      if ((b < level) !== (c < level)) pts.push([i + 1, j + lerp(b, c)]);
      if ((c < level) !== (d < level)) pts.push([i + 1 - lerp(c, d), j + 1]);
      if ((d < level) !== (a < level)) pts.push([i, j + 1 - lerp(d, a)]);
      if (pts.length === 2) out.push([pts[0][0], pts[0][1], pts[1][0], pts[1][1]]);
      else if (pts.length === 4) { out.push([pts[0][0], pts[0][1], pts[1][0], pts[1][1]]); out.push([pts[2][0], pts[2][1], pts[3][0], pts[3][1]]); }
    }
  }
  return out;
}

/** 等值线级别：在色标范围内挑 count 个左右「整」值（最小值上方）。 */
export function contourLevels(g: Grid, count = 6, range: [number, number] | null = colorRange(g)): number[] {
  if (!range) return [];
  const [lo, hi] = range;
  const raw = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(raw || 1));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi && out.length < count + 2; v += step) if (v > lo) out.push(Math.round(v * 1000) / 1000);
  return out;
}

/** 低值亮（好窗口）→ 高值暗的色标：黄 → 橙 → 紫 → 深蓝。t ∈ [0,1]。 */
const STOPS: [number, [number, number, number]][] = [
  [0, [255, 236, 120]], [0.18, [255, 170, 60]], [0.4, [225, 90, 80]], [0.65, [140, 60, 150]], [1, [28, 32, 78]],
];
export function rampColor(t: number): [number, number, number] {
  const x = Math.max(0, Math.min(1, t));
  for (let k = 1; k < STOPS.length; k++) {
    if (x <= STOPS[k][0]) {
      const [t0, c0] = STOPS[k - 1], [t1, c1] = STOPS[k];
      const f = (x - t0) / (t1 - t0);
      return [0, 1, 2].map((q) => Math.round(c0[q] + (c1[q] - c0[q]) * f)) as [number, number, number];
    }
  }
  return STOPS[STOPS.length - 1][1];
}
export const rampCss = (t: number) => `rgb(${rampColor(t).join(",")})`;

/**
 * 色标范围：[最小值, min(中位数, 3·最小值 + 5)]。猪排图高值区很大（180° 转移附近还有奇点），
 * 按分位数拉伸会把好窗口压成一个点；好窗口通常在最小值的 2–3 倍以内。
 */
export function colorRange(g: Grid): [number, number] | null {
  const vals = g.flat().filter((v): v is number => v != null && Number.isFinite(v)).sort((a, b) => a - b);
  if (!vals.length) return null;
  const lo = vals[0];
  const hi = Math.max(lo + 1e-6, Math.min(vals[Math.floor(vals.length / 2)], lo * 3 + 5));
  return [lo, hi];
}

/** 把任意日期映射到网格坐标（线性）；越界返回 null。 */
export function axisIndex(axis: number[], ms: number): number | null {
  const n = axis.length;
  if (n < 2 || ms < axis[0] || ms > axis[n - 1]) return null;
  return ((ms - axis[0]) / (axis[n - 1] - axis[0])) * (n - 1);
}

export const fmtDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const fmtNum = (v: number | null | undefined, d = 2) => (v == null || !Number.isFinite(v) ? "—" : v.toFixed(d));

/** 可选行星（NAIF id）；显示名在渲染时按当前语言取。 */
export const PLANET_IDS: readonly number[] = [199, 299, 399, 499, 599, 699, 799, 899];
export const planetName = (id: number) => {
  const k = String(id);
  return SOLAR_BODY_TEXT[k] ? textOf(currentLanguage(), SOLAR_BODY_TEXT[k], "solarSystemWorkspace", k, k) : String(id);
};

/** 公转周期（天）与会合周期（天），与后端同一公式，用于默认出发范围。 */
const A_AU: Record<number, number> = { 199: 0.387, 299: 0.723, 399: 1, 499: 1.524, 599: 5.203, 699: 9.537, 799: 19.19, 899: 30.07 };
export function synodicDays(a: number, b: number): number {
  const pa = 365.25 * A_AU[a] ** 1.5, pb = 365.25 * A_AU[b] ** 1.5;
  return Math.abs(1 / (1 / pa - 1 / pb));
}
/** 默认出发范围：以 ms 为中心 ±0.55 个会合周期，夹在 90–1000 天之间。 */
export function defaultDepartureRange(origin: number, target: number, ms: number): [number, number] {
  const half = Math.min(500, Math.max(45, synodicDays(origin, target) * 0.55)) * 86_400_000;
  return [ms - half, ms + half];
}
