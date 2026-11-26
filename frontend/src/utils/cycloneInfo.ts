/** 热带气旋详情面板的显示格式化（纯函数）。 */

import { fill, textOf } from "../i18n/catalog";
import { P6D_ANALYSIS_FORMAT_TEXT } from "../i18n/catalogs/p6dAnalysisFormat";
import { currentLanguage } from "../i18n/store";
import type { Language } from "../i18n/types";

/** "2026-09-26T12:00Z" → "09-26 12:00 UTC" */
export function fmtIsoUtc(iso: string | null | undefined): string {
  return iso && iso.length >= 16 ? `${iso.slice(5, 10)} ${iso.slice(11, 16)} UTC` : "—";
}

const LOCALE_TAG: Record<Language, string> = { "zh-CN": "zh-CN", en: "en-US", ja: "ja-JP" };
const fx = (id: string, lang: Language, values?: Record<string, string | number>): string => {
  const raw = textOf(lang, P6D_ANALYSIS_FORMAT_TEXT[id], "p6dAnalysisFormat", id);
  return values ? fill(raw, values) : raw;
};

/** 同一时刻的本地时间（浏览器时区），"09/26 20:00" */
export function fmtIsoLocal(iso: string | null | undefined, lang: Language = currentLanguage()): string {
  if (!iso) return fx("cycloneDash", lang);
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return fx("cycloneDash", lang);
  return d.toLocaleString(LOCALE_TAG[lang], { hour12: false, month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/** 已持续天数：<1 天用小时，其余保留一位小数 */
export function fmtAge(days: number | null | undefined, lang: Language = currentLanguage()): string {
  if (days == null) return fx("cycloneDash", lang);
  return days < 1
    ? fx("cycloneHours", lang, { n: Math.round(days * 24) })
    : fx("cycloneDays", lang, { n: days.toFixed(1) });
}

/** 24 小时强度变化，带符号；RI 标记单独判断 */
export function fmtChange(kmh: number | null | undefined): string {
  if (kmh == null) return "—";
  return `${kmh > 0 ? "+" : ""}${kmh} km/h`;
}

/** 预报时效 → "现在" / "+24 h" */
export const fmtTau = (tau: number, lang: Language = currentLanguage()) =>
  tau === 0 ? fx("cycloneNow", lang) : `+${tau} h`;
