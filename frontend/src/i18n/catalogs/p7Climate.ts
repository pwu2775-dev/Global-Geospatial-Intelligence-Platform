import { fill, textOf, type Trio } from "../catalog";
import { formatDecimal } from "../format";
import { currentLanguage } from "../store";
import type { Language } from "../types";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export type ClimateParams = Record<string, string | number>;

export const CLIMATE_CHANGE: Record<string, Trio> = {
  monthly10y: r("较 10 年前同月 {{value}} {{unit}}", "Change from the same month 10 years ago: {{value}} {{unit}}", "10 年前の同月との差：{{value}} {{unit}}"),
  annual10y: r("较 10 年前 {{value}} {{unit}}", "Change from 10 years ago: {{value}} {{unit}}", "10 年前との差：{{value}} {{unit}}"),
  dailySameDay: r("较 {{baseStart}}–{{baseEnd}} 同日均值 {{value}} {{unit}}", "Change from the {{baseStart}}–{{baseEnd}} same-day mean: {{value}} {{unit}}", "{{baseStart}}～{{baseEnd}} 年の同日平均との差：{{value}} {{unit}}"),
  owidPct: r("较 10 年前 {{value}}%", "Change from 10 years ago: {{value}}%", "10 年前との差：{{value}}%"),
};

export const CLIMATE_NOTE: Record<string, Trio> = {
  noaaTrend: r("使用去季节化 trend 列(已剔除季节循环，便于看长期变化)", "Using the deseasonalized trend column (seasonal cycles removed to highlight long-term change)", "季節調整済み trend 列を使用（季節循環を除き、長期変化を見やすくした値）"),
  noaaAverage: r("文件无去季节化列，使用月均 average 列(含季节循环)", "No deseasonalized column; using the monthly average column (seasonal cycles included)", "季節調整済み列がないため、月平均 average 列を使用（季節循環を含む）"),
  gistempAnomalyAnnual: r("相对 1951–1980 的距平；仅取已完整的年份(J-D 年均)", "Anomaly relative to 1951–1980; only complete years (J–D annual mean) are included", "1951～1980 年を基準とした偏差。完全な年（J–D 年平均）のみを使用"),
  gistempAnomalySeries: r("相对 1951–1980 的年均距平", "Annual anomaly relative to 1951–1980", "1951～1980 年を基準とした年平均偏差"),
  secondaryAggregateFull: r("二手聚合(global-warming.org)，非官方直连；单位以源站为准", "Secondary aggregate (global-warming.org), not a direct official feed; units follow the source", "二次集計（global-warming.org）。公式の直接接続ではなく、単位は提供元に準拠"),
  secondaryAggregateShort: r("二手聚合(global-warming.org)，非官方直连", "Secondary aggregate (global-warming.org), not a direct official feed", "二次集計（global-warming.org）。公式の直接接続ではありません"),
  owidOverviewEmissions: r("Our World in Data 整理的全球化石燃料与水泥 CO₂ 排放，不含土地利用变化", "Global fossil-fuel and cement CO₂ emissions compiled by Our World in Data; land-use change excluded", "Our World in Data が整理した世界の化石燃料・セメント由来の CO₂ 排出量。土地利用変化は含みません"),
  owidSeriesWorldRow: r("OWID World 行，化石燃料与水泥 CO₂", "OWID World row; fossil fuels and cement CO₂", "OWID の World 行。化石燃料とセメント由来の CO₂"),
  staleUpstream: r("上游数据截至 {{as_of}}，已滞后 {{lag_days}} 天(数据源停更)，非当前值", "Upstream data ends {{as_of}}; {{lag_days}} days behind (source no longer updating). Not a current value", "上流データは {{as_of}} まで。{{lag_days}} 日遅延（提供元が更新停止）で、現在値ではありません"),
  dailySlotAlignment: r("values 按“月-日”对齐到 {{slots}} 个槽位(索引 {{leap_index}} 为 2 月 29 日，平年为 null)；最新一年未到日期的槽位为 null", "values are aligned by month-day into {{slots}} slots (index {{leap_index}} is Feb 29; null in common years); slots after the latest year's last date are null", "values は月日で {{slots}} スロットに配置（インデックス {{leap_index}} は 2 月 29 日、平年は null）。最新年の未到達日は null"),
  datasetUnavailable: r("数据不可用：{{detail}}", "Data unavailable: {{detail}}", "データを利用できません：{{detail}}"),
};

export const CLIMATE_REASON: Record<string, Trio> = {
  seaLevelUnavailable: r("尚未找到可直接读取的可靠公开数据文件，暂不提供", "No reliably readable public data file has been found yet, so this is not provided", "直接読み取り可能な信頼できる公開データファイルが見つからないため、現在は提供していません"),
};

export const CLIMATE_SOURCE: Record<string, Trio> = {
  "global-warming.org 聚合": r("global-warming.org 聚合", "global-warming.org aggregate", "global-warming.org 集計"),
  "二手聚合(global-warming.org)": r("二手聚合(global-warming.org)", "Secondary aggregate (global-warming.org)", "二次集計（global-warming.org）"),
  "Our World in Data": r("Our World in Data", "Our World in Data", "Our World in Data"),
  "NOAA GML": r("NOAA GML", "NOAA GML", "NOAA GML"),
  "NASA GISTEMP": r("NASA GISTEMP", "NASA GISTEMP", "NASA GISTEMP"),
  "Climate Reanalyzer": r("Climate Reanalyzer", "Climate Reanalyzer", "Climate Reanalyzer"),
  NSIDC: r("NSIDC", "NSIDC", "NSIDC"),
};

export const CLIMATE_UNIT: Record<string, Trio> = {
  "℃": r("℃", "°C", "℃"),
  "百万 km²": r("百万 km²", "million km²", "100万 km²"),
  "距平(源站原始单位)": r("距平(源站原始单位)", "anomaly (source unit)", "偏差（提供元の単位）"),
  ppm: r("ppm", "ppm", "ppm"),
  ppb: r("ppb", "ppb", "ppb"),
};

function localizeUnit(lang: Language, unit: string): string {
  const row = CLIMATE_UNIT[unit];
  return textOf(lang, row, "p7Climate", `unit:${unit}`, unit);
}

function signed(value: number, digits: number, lang: Language): string {
  const abs = formatDecimal(Math.abs(value), lang, digits, false);
  if (value > 0) return `+${abs}`;
  if (value < 0) return `-${abs}`;
  return abs;
}

export function climateNote(
  lang: Language = currentLanguage(),
  id?: string,
  params: ClimateParams = {},
  fallback = "",
): string {
  if (!id) return fallback;
  const template = textOf(lang, CLIMATE_NOTE[id], "p7Climate", id, fallback);
  return template === fallback ? fallback : fill(template, params);
}

export function climateChange(
  lang: Language = currentLanguage(),
  id?: string,
  params: ClimateParams = {},
  fallback: string | null = null,
): string | null {
  if (!id) return fallback;
  const value = Number(params.value);
  if (!Number.isFinite(value)) return fallback;
  const digits = Number(params.digits ?? (id === "monthly10y" || id === "owidPct" ? 1 : 2));
  const template = textOf(lang, CLIMATE_CHANGE[id], "p7Climate", id, "");
  if (!template) return fallback;
  const values: ClimateParams = {
    ...params,
    value: signed(value, digits, lang),
    unit: localizeUnit(lang, String(params.unit ?? "")),
  };
  return fill(template, values).trim();
}

export function climateReason(
  lang: Language = currentLanguage(),
  id?: string,
  fallback = "",
): string {
  if (!id) return fallback;
  return textOf(lang, CLIMATE_REASON[id], "p7Climate", id, fallback);
}

export function climateSource(
  lang: Language = currentLanguage(),
  name?: string | null,
  fallback = "",
): string {
  if (!name) return fallback;
  const row = CLIMATE_SOURCE[name];
  if (!row) return fallback || name;
  return textOf(lang, row, "p7Climate", `source:${name}`, name) || fallback || name;
}

export interface ClimateIndicatorTarget {
  note?: string | null;
  note_id?: string;
  note_params?: ClimateParams;
  change_label?: string | null;
  change_id?: string;
  change_params?: ClimateParams;
  source_name?: string;
}

export interface ClimateGapTarget {
  reason?: string;
  reason_id?: string;
}

export interface ClimateSeriesTarget {
  note?: string | null;
  note_id?: string;
  note_params?: ClimateParams;
  source_name?: string;
}

export function localizeClimateOverview<T extends { indicators: ClimateIndicatorTarget[]; gaps: ClimateGapTarget[] }>(
  data: T,
  lang: Language = currentLanguage(),
): T {
  return {
    ...data,
    indicators: data.indicators.map((i) => ({
      ...i,
      note: i.note_id ? climateNote(lang, i.note_id, i.note_params, i.note ?? undefined) : i.note,
      change_label: i.change_id ? climateChange(lang, i.change_id, i.change_params, i.change_label ?? null) : i.change_label,
      source_name: i.source_name ? climateSource(lang, i.source_name) : i.source_name,
    })),
    gaps: data.gaps.map((g) => ({
      ...g,
      reason: g.reason_id ? climateReason(lang, g.reason_id, g.reason ?? "") : g.reason,
    })),
  } as T;
}

export function localizeClimateSeries<T extends ClimateSeriesTarget>(
  data: T,
  lang: Language = currentLanguage(),
): T {
  return {
    ...data,
    note: data.note_id ? climateNote(lang, data.note_id, data.note_params, data.note ?? undefined) : data.note,
    source_name: data.source_name ? climateSource(lang, data.source_name) : data.source_name,
  } as T;
}
