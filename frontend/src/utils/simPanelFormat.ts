/**
 * 灾害推演面板共用的「随语言」格式化：距离、人数、方位。
 *
 * 为什么不用 utils/nuclearSim 里的 formatDistance / formatPeople /
 * bearingToCompass：那三个是中文口径的（亿/万、八方位中文名），核打击面板
 * 早期就在用，直接改会让既有面板行为漂移。这里另开一组按 Language 取词的
 * 版本，只给三语化后的面板用，数字一律走 i18n/format 的 Intl 实现。
 *
 * 单位 m / km 三语写法一致，不翻译；人数在 en 用 Intl compact（1.2M）而不是
 * 「12K 万人」这种混排，日文沿用 万 / 億（与中文同为四位分级，不需要换算）。
 */

import { formatDecimal, formatNumber } from "../i18n/format";
import type { Language } from "../i18n/types";

/** 距离：不足 1 km 用米，避免「0.017 km」这种没有分辨力的写法。 */
export function fmtDistance(km: number, lang: Language): string {
  if (!Number.isFinite(km) || km < 0) return "—";
  if (km < 1) return `${formatNumber(Math.round(km * 1000), lang)} m`;
  return `${formatDecimal(km, lang, km < 10 ? 2 : 1)} km`;
}

/**
 * 人数：中文/日文按 万 / 億 分级，英文走 Intl compact（12.3K / 1.2M）。
 * 伤亡数字必须一眼读得出量级——这是这类推演最需要传达的信息。
 */
export function fmtPeople(n: number, lang: Language): string {
  if (!Number.isFinite(n) || n < 0) return "—";
  const v = Math.round(n);
  if (lang === "en") {
    if (v < 1000) return formatNumber(v, lang);
    return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(v);
  }
  // 日文习惯不留空格（1.2万人），中文留（1.2 万）
  const gap = lang === "ja" ? "" : " ";
  if (v >= 1e8) return `${formatDecimal(v / 1e8, lang, 2)}${gap}${lang === "ja" ? "億" : "亿"}`;
  if (v >= 1e4) return `${formatDecimal(v / 1e4, lang, v >= 1e6 ? 0 : 1)}${gap}万`;
  return formatNumber(v, lang);
}

/** 八方位：顺序 N→NE→E→…；中文、英文缩写、日文汉字各一列。 */
const COMPASS: readonly (readonly [string, string, string])[] = [
  ["北", "N", "北"],
  ["东北", "NE", "北東"],
  ["东", "E", "東"],
  ["东南", "SE", "南東"],
  ["南", "S", "南"],
  ["西南", "SW", "南西"],
  ["西", "W", "西"],
  ["西北", "NW", "北西"],
];

/** 方位角 → 当前语言的八方位名（不用中文八方位再二次匹配）。 */
export function fmtCompass(deg: number, lang: Language): string {
  if (!Number.isFinite(deg)) return "—";
  const index = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  const row = COMPASS[index];
  return lang === "zh-CN" ? row[0] : lang === "en" ? row[1] : row[2];
}
