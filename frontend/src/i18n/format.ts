/**
 * Intl 格式化助手：日期、数字、相对时间随当前语言变化。
 *
 * 与手写字符串不同，这里统一走 Intl，保证 en/ja 的数字分组、日期顺序、
 * 相对时间措辞都符合各自语言习惯，且不混入任何硬编码中文。
 */

import { currentLanguage } from "./store";
import type { Language } from "./types";

const LOCALE_TAG: Record<Language, string> = {
  "zh-CN": "zh-CN",
  en: "en",
  ja: "ja",
};

export function localeTag(lang: Language = currentLanguage()): string {
  return LOCALE_TAG[lang];
}

/** 数字（含千分位），随语言。 */
export function formatNumber(v: number, lang: Language = currentLanguage()): string {
  return v.toLocaleString(LOCALE_TAG[lang]);
}

const decimalFormats = new Map<string, Intl.NumberFormat>();

/** 固定小数位用于界面读数，默认不对坐标等精确读数分组。 */
export function formatDecimal(v: number, lang: Language, digits: number, useGrouping = false): string {
  const key = `${lang}:${digits}:${useGrouping}`;
  let formatter = decimalFormats.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(localeTag(lang), { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping });
    decimalFormats.set(key, formatter);
  }
  return formatter.format(v);
}

/** 日期时间，本地时区；风格可调。 */
export function formatDateTime(
  v: Date | number | string,
  lang: Language = currentLanguage(),
  opts: Intl.DateTimeFormatOptions = { hour12: false },
): string {
  const d = v instanceof Date ? v : new Date(v);
  return d.toLocaleString(LOCALE_TAG[lang], opts);
}

/** 短时刻（HH:mm:ss）。 */
export function formatTime(
  v: Date | number | string,
  lang: Language = currentLanguage(),
): string {
  const d = v instanceof Date ? v : new Date(v);
  return d.toLocaleTimeString(LOCALE_TAG[lang], { hour12: false });
}

/** 相对时间：用 Intl.RelativeTimeFormat，不足用近似值。 */
const RTF_CACHE = new Map<string, Intl.RelativeTimeFormat>();
function rtf(lang: Language): Intl.RelativeTimeFormat {
  const tag = LOCALE_TAG[lang];
  let f = RTF_CACHE.get(tag);
  if (!f) { f = new Intl.RelativeTimeFormat(tag, { numeric: "auto" }); RTF_CACHE.set(tag, f); }
  return f;
}

export interface RelativeOpts {
  /** 参考时间戳（毫秒），默认 Date.now()。 */
  now?: number;
  lang?: Language;
}

/** 相对时间文本（如「3 分钟前」「3 minutes ago」「3 分前」）。 */
export function formatRelative(
  input: Date | number | string,
  opts: RelativeOpts = {},
): string {
  const lang = opts.lang ?? currentLanguage();
  const t = (input instanceof Date ? input : new Date(input)).getTime();
  const now = opts.now ?? Date.now();
  if (!Number.isFinite(t)) return "—";
  const seconds = Math.floor((now - t) / 1000);
  const fmt = rtf(lang);
  if (Math.abs(seconds) < 10) return fmt.format(0, "second");
  if (Math.abs(seconds) < 60) return fmt.format(seconds, "second");
  const minutes = Math.round(seconds / 60);
  if (Math.abs(minutes) < 60) return fmt.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return fmt.format(hours, "hour");
  const days = Math.round(hours / 24);
  return fmt.format(days, "day");
}
