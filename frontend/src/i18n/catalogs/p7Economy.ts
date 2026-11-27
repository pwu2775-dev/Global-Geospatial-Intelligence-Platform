import type { Trio } from "../catalog";
import type { Language } from "../types";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const P7_ENERGY_SERIES: Record<string, Trio> = {
  RWTC: r("WTI 原油现货", "WTI Crude Oil Spot Price", "WTI 原油現物価格"),
  RBRTE: r("Brent 原油现货", "Brent Crude Oil Spot Price", "ブレント原油現物価格"),
  RNGWHHD: r("亨利港天然气", "Henry Hub Natural Gas Spot Price", "ヘンリーハブ天然ガス現物価格"),
};

export const P7_ENERGY_UNITS: Record<string, Trio> = {
  "美元/桶": r("美元/桶", "USD/barrel", "米ドル/バレル"),
  "美元/百万英热": r("美元/百万英热", "USD/MMBtu", "米ドル/MMBtu"),
};

const series = P7_ENERGY_SERIES as Record<string, Trio | undefined>;
const units = P7_ENERGY_UNITS as Record<string, Trio | undefined>;

export function p7EnergySeriesName(id: string | null | undefined, language: Language): string | undefined {
  if (!id) return undefined;
  return series[id.toUpperCase()]?.[language];
}

export function p7EnergyUnit(unit: string | null | undefined, language: Language): string | undefined {
  if (!unit) return undefined;
  return units[unit]?.[language];
}
