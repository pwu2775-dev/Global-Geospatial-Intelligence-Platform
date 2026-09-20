/**
 * 城市热环境看板图表的纯函数工具：线性比例尺、nice ticks、发散/顺序色阶、数值格式化。
 * 颜色不写死具体十六进制：返回 CSS color-mix() 表达式，引用看板作用域内随亮/暗模式切换的
 * 自定义属性（--ut-pos / --ut-neg / --ut-mid / --ut-seq），因此亮暗两套色各自选定。
 */

export interface LinearScale {
  (v: number): number;
  domain: [number, number];
  range: [number, number];
  invert: (px: number) => number;
}

/** 线性比例尺；domain 退化（d0===d1）时映射到 range 中点。 */
export function linearScale(domain: [number, number], range: [number, number]): LinearScale {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const span = d1 - d0;
  const f = ((v: number) => (span === 0 ? (r0 + r1) / 2 : r0 + ((v - d0) / span) * (r1 - r0))) as LinearScale;
  f.domain = domain;
  f.range = range;
  f.invert = (px: number) => (r1 === r0 ? d0 : d0 + ((px - r0) / (r1 - r0)) * span);
  return f;
}

/** 把 raw 步长规整为 1/2/5×10^k。 */
function niceStep(raw: number): number {
  const exp = Math.floor(Math.log10(raw));
  const base = 10 ** exp;
  const frac = raw / base;
  const nice = frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 5 ? 5 : 10;
  return nice * base;
}

/** 消除浮点尾差（0.30000000000000004 → 0.3）。 */
function clean(v: number, step: number): number {
  const digits = Math.max(0, -Math.floor(Math.log10(step)) + 2);
  return Number(v.toFixed(Math.min(12, digits)));
}

/**
 * 在 [min,max] 内生成约 count 个「整」刻度（步长 1/2/5×10^k）。
 * 返回刻度数组以及覆盖数据范围的 niceMin/niceMax（可直接作 domain）。
 */
export function niceTicks(min: number, max: number, count = 5): { ticks: number[]; niceMin: number; niceMax: number } {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { ticks: [0, 1], niceMin: 0, niceMax: 1 };
  if (min > max) [min, max] = [max, min];
  if (min === max) {
    const pad = Math.abs(min) > 1 ? Math.abs(min) * 0.1 : 1;
    min -= pad; max += pad;
  }
  const step = niceStep((max - min) / Math.max(1, count));
  const niceMin = clean(Math.floor(min / step) * step, step);
  const niceMax = clean(Math.ceil(max / step) * step, step);
  const ticks: number[] = [];
  const n = Math.round((niceMax - niceMin) / step);
  for (let i = 0; i <= n; i++) ticks.push(clean(niceMin + i * step, step));
  return { ticks, niceMin, niceMax };
}

/** 数组中有限数的 [min,max]；无有限值返回 null。 */
export function finiteExtent(values: Iterable<number | null | undefined>): [number, number] | null {
  let lo = Infinity, hi = -Infinity;
  for (const v of values) {
    if (v == null || !Number.isFinite(v)) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return lo === Infinity ? null : [lo, hi];
}

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/**
 * 发散色阶：v 相对 0 对称，|v|/maxAbs 决定向极色混合的比例（0..100）。
 * 正值 → 暖极（--ut-pos），负值 → 冷极（--ut-neg），0 → 中性灰（--ut-mid）。
 */
export function divergingMix(v: number, maxAbs: number): { pole: "pos" | "neg" | "mid"; pct: number } {
  if (!Number.isFinite(v) || !(maxAbs > 0)) return { pole: "mid", pct: 0 };
  const t = clamp01(Math.abs(v) / maxAbs);
  const pct = Math.round(t * 100);
  if (pct === 0) return { pole: "mid", pct: 0 };
  return { pole: v > 0 ? "pos" : "neg", pct };
}

export function divergingColor(v: number, maxAbs: number): string {
  const { pole, pct } = divergingMix(v, maxAbs);
  if (pole === "mid") return "var(--ut-mid)";
  return `color-mix(in srgb, var(--ut-${pole}) ${pct}%, var(--ut-mid))`;
}

/** 顺序色阶（单色相，t∈[0,1]，0 近表面、1 最深/最亮的 --ut-seq）。 */
export function sequentialColor(t: number): string {
  const pct = Math.round(clamp01(t) * 100);
  return `color-mix(in srgb, var(--ut-seq) ${pct}%, var(--ut-mid))`;
}

/** 数值格式化：固定小数位，负零归一，非有限值 → "—"。 */
export function formatNumber(v: number | null | undefined, digits = 1): string {
  if (v == null || !Number.isFinite(v)) return "—";
  const s = v.toFixed(digits);
  return /^-0(\.0+)?$/.test(s) ? s.slice(1) : s;
}

/** 带符号（异常量等）：正数前加 +。 */
export function formatSigned(v: number | null | undefined, digits = 1): string {
  const s = formatNumber(v, digits);
  if (s === "—") return s;
  return v! > 0 && !s.startsWith("-") && Number(s) !== 0 ? `+${s}` : s;
}

export const formatTemp = (v: number | null | undefined, digits = 1) =>
  v == null || !Number.isFinite(v) ? "—" : `${formatNumber(v, digits)} °C`;

export const formatHour = (h: number) => `${String(((Math.round(h) % 24) + 24) % 24).padStart(2, "0")}:00`;

/** 由 shortwave（W/m²）阈值推得白天区间：返回连续的 [startHour, endHour]（含首不含尾）列表。 */
export function daylightSpans(shortwave: ArrayLike<number>, threshold = 10): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  let start = -1;
  for (let h = 0; h < shortwave.length; h++) {
    const day = shortwave[h] > threshold;
    if (day && start < 0) start = h;
    if (!day && start >= 0) { spans.push([start, h]); start = -1; }
  }
  if (start >= 0) spans.push([start, shortwave.length]);
  return spans;
}
