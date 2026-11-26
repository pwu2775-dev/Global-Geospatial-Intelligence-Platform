/**
 * Open-Meteo 的逐小时/逐日时间字符串解析。
 *
 * 后端请求 timezone=auto，字符串本身已经是该经纬度的本地时刻（无时区后缀），
 * 所以这里全部走字符串切片，绝不经过 `new Date(str)` 再解析——
 * 那样会被浏览器自身所在时区二次误判（"YYYY-MM-DDTHH:MM" 按本地时间解析，
 * "YYYY-MM-DD" 纯日期按 UTC 零点解析后再用本地 getDay() 读，两种规则不一致，
 * 容易在日界附近把星期几读错，或者把这串"当地时刻"误当成别的时区）。
 */

import { textOf } from "../i18n/catalog";
import { P6D_ANALYSIS_TEXT } from "../i18n/catalogs/p6dAnalysis";
import { currentLanguage } from "../i18n/store";
import type { Language } from "../i18n/types";

const WEEKDAY_ZH = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
const WEEKDAY_KEY = ["weekdaySun", "weekdayMon", "weekdayTue", "weekdayWed", "weekdayThu", "weekdayFri", "weekdaySat"] as const;

/** "YYYY-MM-DDTHH:MM" → 小时数 (0-23)。 */
export function hourOf(t: string): number {
  return Number(t.slice(11, 13));
}

/** "YYYY-MM-DDTHH:MM" → "M/D"。 */
export function dateLabelOf(t: string): string {
  return `${Number(t.slice(5, 7))}/${Number(t.slice(8, 10))}`;
}

/** "YYYY-MM-DDTHH:MM" → "HH:MM"。 */
export function hmLabelOf(t: string): string {
  return t.slice(11, 16);
}

/**
 * "YYYY-MM-DD" → 中文星期几。用 Date 的本地时构造器 `new Date(y, m-1, d)`，
 * 不传字符串给 Date()，所以不会被当成 UTC 零点再按浏览器时区回读，
 * 在西半球时区也不会在日界附近整体错开一天。
 */
export function weekdayLabel(dateOnly: string, lang: Language = currentLanguage()): string {
  const [y, m, d] = dateOnly.split("-").map(Number);
  const idx = new Date(y, m - 1, d).getDay();
  const key = WEEKDAY_KEY[idx];
  return textOf(lang, P6D_ANALYSIS_TEXT[key], "p6dAnalysis", key, WEEKDAY_ZH[idx]);
}

export function weekdayZh(dateOnly: string): string {
  return weekdayLabel(dateOnly, "zh-CN");
}
