/**
 * 航空气象的共用呈现约定：飞行类别与 SIGMET 危险区的配色、中文名。
 *
 * 为什么单独成文件：两个图层（机场实测飞行类别、全球 SIGMET 危险区）与分析面板的航空气象节
 * 都要用同一套色表与中文名。放在任一层组件里都会让另外两处反向依赖一个地图组件，
 * 且三处各维护一份色表迟早出现口径不一致。
 *
 * 飞行类别沿用航空界通行四档判据（VFR/MVFR/IFR/LIFR）与习惯配色（绿/蓝/红/紫）。
 *
 * **硬约定**：类别缺失（上游给字面量 "null" 或空串）必须返回 null，由调用方决定"不画"。
 * 绝不能回退成 VFR 的颜色——那等于把"没有观测"画成"天气良好"。
 */

import { textOf } from "../i18n/catalog";
import { P6D_ANALYSIS_TEXT } from "../i18n/catalogs/p6dAnalysis";
import { currentLanguage } from "../i18n/store";
import type { Language } from "../i18n/types";

export type FlightCategory = "VFR" | "MVFR" | "IFR" | "LIFR";

export const FLIGHT_CATEGORIES: readonly FlightCategory[] = ["VFR", "MVFR", "IFR", "LIFR"];

export const FLIGHT_CATEGORY_COLORS: Record<FlightCategory, string> = {
  VFR: "#2ecc71",
  MVFR: "#3aa0ff",
  IFR: "#e74c3c",
  LIFR: "#b06bd6",
};

export const FLIGHT_CATEGORY_ZH: Record<FlightCategory, string> = {
  VFR: "目视飞行",
  MVFR: "边缘目视",
  IFR: "仪表飞行",
  LIFR: "低于仪表标准",
};

/** 上游把缺失写成字面量 "null"，这里统一收敛。 */
const MISSING = new Set(["", "null", "undefined", "n/a", "-"]);

export function normalizeCategory(value: unknown): FlightCategory | null {
  if (value == null) return null;
  const v = String(value).trim();
  if (MISSING.has(v.toLowerCase())) return null;
  const up = v.toUpperCase();
  return (FLIGHT_CATEGORIES as readonly string[]).includes(up) ? (up as FlightCategory) : null;
}

export function isFlightCategory(value: unknown): value is FlightCategory {
  return normalizeCategory(value) !== null;
}

/** 未知或缺失一律 null，调用方据此不画该点。 */
export function categoryColor(value: unknown): string | null {
  const c = normalizeCategory(value);
  return c ? FLIGHT_CATEGORY_COLORS[c] : null;
}

/** 中文名；缺失返回「无类别」，未知返回原值（不臆造）。 */
export function categoryNameZh(value: unknown): string {
  return categoryName(value, "zh-CN");
}

const FLIGHT_CATEGORY_KEY: Record<FlightCategory, string> = {
  VFR: "flightVFR", MVFR: "flightMVFR", IFR: "flightIFR", LIFR: "flightLIFR",
};

export function categoryName(value: unknown, lang: Language = currentLanguage()): string {
  const c = normalizeCategory(value);
  if (!c) return textOf(lang, P6D_ANALYSIS_TEXT.categoryNone, "p6dAnalysis", "categoryNone");
  const key = FLIGHT_CATEGORY_KEY[c];
  return textOf(lang, P6D_ANALYSIS_TEXT[key], "p6dAnalysis", key, FLIGHT_CATEGORY_ZH[c]);
}

export const HAZARD_ZH: Record<string, string> = {
  VA: "火山灰",
  TS: "雷暴",
  TURB: "颠簸",
  ICE: "积冰",
  TC: "热带气旋",
  MTW: "山地波",
  DS: "尘暴",
  SS: "沙暴",
  RDOACT: "放射性云",
  GR: "冰雹",
};

export const HAZARD_COLORS: Record<string, string> = {
  VA: "#c9a227",
  TS: "#e74c3c",
  TURB: "#e08a2e",
  ICE: "#4fc3f7",
  TC: "#d357d3",
  MTW: "#a08050",
  DS: "#c0a060",
  SS: "#d0b070",
  RDOACT: "#9be15d",
  GR: "#7fb8d8",
};

/** 未收录的危险区类型：固定中性色，保证有形状可见但不会被误读成某个已知类别。 */
export const UNKNOWN_HAZARD_COLOR = "#8a8f98";

function hazardCode(value: unknown): string {
  return value == null ? "" : String(value).trim().toUpperCase();
}

/** 未收录的类型原样回退代码，不编造中文名。 */
export function hazardNameZh(value: unknown): string {
  return hazardName(value, "zh-CN");
}

const HAZARD_KEY: Record<string, string> = {
  VA: "hazardVA", TS: "hazardTS", TURB: "hazardTURB", ICE: "hazardICE", TC: "hazardTC",
  MTW: "hazardMTW", DS: "hazardDS", SS: "hazardSS", RDOACT: "hazardRDOACT", GR: "hazardGR",
};

export function hazardName(value: unknown, lang: Language = currentLanguage()): string {
  const code = hazardCode(value);
  if (!code) return textOf(lang, P6D_ANALYSIS_TEXT.hazardUnknown, "p6dAnalysis", "hazardUnknown");
  const key = HAZARD_KEY[code];
  return key ? textOf(lang, P6D_ANALYSIS_TEXT[key], "p6dAnalysis", key, HAZARD_ZH[code] ?? code) : code;
}

export function hazardColor(value: unknown): string {
  return HAZARD_COLORS[hazardCode(value)] ?? UNKNOWN_HAZARD_COLOR;
}

/** 火山灰与热带气旋对飞行最致命，绘制时给更高的不透明度。 */
export function hazardFillOpacity(value: unknown): number {
  const code = hazardCode(value);
  return code === "VA" || code === "TC" ? 0.42 : 0.28;
}
