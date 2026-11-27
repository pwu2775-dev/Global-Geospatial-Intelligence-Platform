/**
 * 气候图表共用：作用域配色令牌（沿用城市热环境看板的 --ut-* 名称，以便复用其 ChartFrame/Tip）、
 * 数字格式化、来源/更新时间脚注。
 * 界面文案走 climateTrendsUi 三语目录；数字与日期走 Intl（随当前语言）。
 */

import type { ReactNode } from "react";
import { useCatalog } from "../../../i18n/catalog";
import { currentLanguage, localeTag, useLanguage, type Language } from "../../../i18n";
import { CLIMATE_TRENDS_UI } from "../../../i18n/catalogs/climateTrendsUi";
import { climateSource } from "../../../i18n/catalogs/p7Climate";

/** 目录查表函数（渲染期由 useCatalog 生成；模块顶层不要创建）。 */
export type Tx = (id: string, values?: Record<string, string | number>) => string;

export const CLIMATE_THEME_CSS = `
.cl-root {
  --ut-surface: #161616; --ut-tipbg: #0c0c0c;
  --ut-ink: #ffffff; --ut-ink2: #c3c2b7; --ut-muted: #898781;
  --ut-grid: #2c2c2a; --ut-axis: #4a4a47; --ut-night: #202020;
  --ut-s1: #3987e5; --ut-s2: #d95926; --ut-s3: #199e70; --ut-s4: #c98500;
  --ut-band: rgba(137,135,129,0.28);
  color-scheme: dark;
}
:root[data-theme="light"] .cl-root {
  --ut-surface: #fcfcfb; --ut-tipbg: #ffffff;
  --ut-ink: #0b0b0b; --ut-ink2: #52514e; --ut-muted: #6b6a66;
  --ut-grid: #e1e0d9; --ut-axis: #c3c2b7; --ut-night: #eeede8;
  --ut-s1: #2a78d6; --ut-s2: #eb6834; --ut-s3: #1baf7a; --ut-s4: #eda100;
  --ut-band: rgba(107,106,102,0.22);
  color-scheme: light;
}
`;

/** 年份叠加图的固定分类色顺序（先加先得） */
export const YEAR_COLORS = ["var(--ut-s2)", "var(--ut-s1)", "var(--ut-s3)", "var(--ut-s4)", "#a67cf0", "#e0629b"];

/** 千分位 + 固定小数位；非有限值 → "—"。数字分组随语言（Intl）。 */
export function fmtNum(v: number | null | undefined, digits = 1, lang: Language = currentLanguage()): string {
  if (v == null || !Number.isFinite(v)) return "—";
  const s = v.toLocaleString(localeTag(lang), { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return /^-0(\.0+)?$/.test(s) ? s.slice(1) : s;
}

export function fmtSigned(v: number | null | undefined, digits = 1, lang: Language = currentLanguage()): string {
  const s = fmtNum(v, digits, lang);
  if (s === "—") return s;
  return v! > 0 && Number(s.replace(/[^0-9.-]/g, "")) !== 0 ? `+${s}` : s;
}

/** 按量级自适应小数位（用于指标卡主数值）。 */
export function autoDigits(v: number): number {
  const a = Math.abs(v);
  return a >= 1000 ? 0 : a >= 100 ? 1 : a >= 10 ? 2 : 3;
}

/**
 * 日期（YYYY-MM-DD）。缺测/非法值由调用方给出该语言的「未知」文案，
 * 不在本函数里硬编码任何一种语言。
 */
export function fmtDate(iso: string | null | undefined, unknownText = "—"): string {
  if (!iso) return unknownText;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** 闰年历（366 格）的 0 起 day-of-year → 月份(1–12) / 日(1–31)。 */
const MONTH_LEN = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function dayParts(dayIndex: number): { m: number; d: number } {
  let d = Math.max(0, Math.round(dayIndex));
  for (let m = 0; m < 12; m++) {
    if (d < MONTH_LEN[m]) return { m: m + 1, d: d + 1 };
    d -= MONTH_LEN[m];
  }
  return { m: 12, d: 31 };
}

const MONTH_SHORT = new Map<Language, Intl.DateTimeFormat>();

/** 月份缩写（仅英文等需要月名的语言用；中文/日文用数字月份）。 */
function monthShort(m: number, lang: Language): string {
  let f = MONTH_SHORT.get(lang);
  if (!f) { f = new Intl.DateTimeFormat(localeTag(lang), { month: "short", timeZone: "UTC" }); MONTH_SHORT.set(lang, f); }
  return f.format(new Date(Date.UTC(2020, m - 1, 1)));
}

/** day-of-year → 该语言的「M 月 D 日」/「Mon D」/「M月D日」。 */
export function fmtDay(dayIndex: number, lang: Language, tx: Tx): string {
  const { m, d } = dayParts(dayIndex);
  return tx("dayLabel", { m, d, mon: monthShort(m, lang) });
}

/** 图表脚注：来源名(可点)、数据更新时间，可附加说明。 */
export function SourceNote({ name, url, fetchedAt, extra }: { name: string; url?: string | null; fetchedAt: string | null | undefined; extra?: ReactNode }) {
  const tx = useCatalog(CLIMATE_TRENDS_UI, "climateTrends");
  const lang = useLanguage();
  const localizedName = climateSource(lang, name, name);
  return (
    <>
      {tx("sourceLabel")}{url ? <a href={/^https?:\/\//i.test(url) ? url : "#"} target="_blank" rel="noreferrer" style={{ color: "inherit", textDecoration: "underline" }}>{localizedName}</a> : localizedName}
      {tx("sepDot")}{tx("updatedLabel")}{fmtDate(fetchedAt, tx("unknownDate"))}
      {extra ? <><br />{extra}</> : null}
    </>
  );
}

/** 状态提示条：加载中 / 失败原因 */
export function StatusLine({ kind, children }: { kind: "loading" | "error" | "empty"; children: ReactNode }) {
  const color = kind === "error" ? "var(--danger, #e66767)" : "var(--text-3)";
  return (
    <div role={kind === "error" ? "alert" : "status"} style={{
      fontSize: 11, lineHeight: 1.6, color, padding: "8px 10px",
      border: "1px solid var(--border-2, #2c2c2a)", background: "var(--surface-2, transparent)",
    }}>{children}</div>
  );
}
