/**
 * DetailPanel 的补充目录（第 6 期）：台风分支里后端下发中文字段的 id→译名映射。
 *
 * 后端 /osint/cyclones 返回的 catname / basin_zh / dir_zh 都是中文字符串；
 * 按约定不做任意中文字符串匹配，而是用后端同时下发的枚举 id
 * （category 等级代码、basin 海域代码）与 dir_deg 角度在前端查表取名。
 * 查不到 id 时回退后端原文（保留为数据）。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

/** Saffir-Simpson 等级代码 → 目录键。 */
export const CYC_CAT_ID: Record<string, string> = {
  TC: "cycCat.TC",
  TD: "cycCat.TD",
  TS: "cycCat.TS",
  "1": "cycCat.1",
  "2": "cycCat.2",
  "3": "cycCat.3",
  "4": "cycCat.4",
  "5": "cycCat.5",
};

/** 海域代码 → 目录键（AL/IO 为别名，合并到 NA/NI）。 */
export const CYC_BASIN_ID: Record<string, string> = {
  WP: "cycBasin.WP",
  EP: "cycBasin.EP",
  CP: "cycBasin.CP",
  NA: "cycBasin.NA",
  AL: "cycBasin.NA",
  NI: "cycBasin.NI",
  IO: "cycBasin.NI",
  SI: "cycBasin.SI",
  SP: "cycBasin.SP",
  SA: "cycBasin.SA",
};

export const DETAIL_PANEL_UI: Record<string, Trio> = {
  "cycCat.TC": r("热带气旋", "Tropical cyclone", "熱帯低気圧"),
  "cycCat.TD": r("热带低压", "Tropical depression", "熱帯低気圧（TD）"),
  "cycCat.TS": r("热带风暴", "Tropical storm", "熱帯嵐"),
  "cycCat.1": r("一级飓风", "Category 1 hurricane", "カテゴリー1 ハリケーン"),
  "cycCat.2": r("二级飓风", "Category 2 hurricane", "カテゴリー2 ハリケーン"),
  "cycCat.3": r("三级飓风", "Category 3 hurricane", "カテゴリー3 ハリケーン"),
  "cycCat.4": r("四级飓风", "Category 4 hurricane", "カテゴリー4 ハリケーン"),
  "cycCat.5": r("五级飓风", "Category 5 hurricane", "カテゴリー5 ハリケーン"),

  "cycBasin.WP": r("西北太平洋", "NW Pacific", "北西太平洋"),
  "cycBasin.EP": r("东北太平洋", "NE Pacific", "北東太平洋"),
  "cycBasin.CP": r("中太平洋", "Central Pacific", "中部太平洋"),
  "cycBasin.NA": r("北大西洋", "North Atlantic", "北大西洋"),
  "cycBasin.NI": r("北印度洋", "North Indian Ocean", "北インド洋"),
  "cycBasin.SI": r("南印度洋", "South Indian Ocean", "南インド洋"),
  "cycBasin.SP": r("南太平洋", "South Pacific", "南太平洋"),
  "cycBasin.SA": r("南大西洋", "South Atlantic", "南大西洋"),
};

/** 16 方位（与后端 _COMPASS16 同一角度分档）→ 目录键。 */
export const CYC_DIR16_ID: Record<number, string> = {
  0: "cycDir.0", 1: "cycDir.1", 2: "cycDir.2", 3: "cycDir.3",
  4: "cycDir.4", 5: "cycDir.5", 6: "cycDir.6", 7: "cycDir.7",
  8: "cycDir.8", 9: "cycDir.9", 10: "cycDir.10", 11: "cycDir.11",
  12: "cycDir.12", 13: "cycDir.13", 14: "cycDir.14", 15: "cycDir.15",
};

/** 角度 → 16 方位序号（0=北，每 22.5° 一档，与后端同口径）。 */
export function cycDirIndex(deg: number): number {
  return Math.floor((((deg % 360) + 360) % 360 + 11.25) / 22.5) % 16;
}

const DIR16_ZH = ["北", "北北东", "东北", "东北东", "东", "东南东", "东南", "南南东",
  "南", "南南西", "西南", "西南西", "西", "西北西", "西北", "北北西"];
const DIR16_EN = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
  "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
const DIR16_JA = ["北", "北北東", "北東", "東北東", "東", "東南東", "南東", "南南東",
  "南", "南南西", "南西", "西南西", "西", "西北西", "北西", "北北西"];

for (let i = 0; i < 16; i++) {
  DETAIL_PANEL_UI[`cycDir.${i}`] = r(DIR16_ZH[i], DIR16_EN[i], DIR16_JA[i]);
}
