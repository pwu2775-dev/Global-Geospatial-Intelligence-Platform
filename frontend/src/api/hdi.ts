/**
 * UNDP 人类发展指数（HDI / IHDI）前端接口。
 *
 * 字段名与结构**严格对齐**后端实际返回（`hdi.py` `/countries` `/series` `/snapshot`），
 * 不臆造字段。后端 note 是诚实口径全文，前端必须**原样传达**：
 *   · HDI 是健康/教育/生活水平三项的综合指数，**不是民权/自由/治理评分**，不把 HDI 当自由度；
 *   · IHDI 是**不平等调整后** HDI，仅 2010 年起有值，缺失年份不代表 0；
 *   · 缺失 = null = 前端显示 `—`，**绝不写 0**（0.0 是合法下界）。
 *
 * 超时 60s：首次请求会触发后端下载约 1.9MB 的 CSV 并解析，较慢。
 */

import apiClient from "./client";
import { currentLanguage } from "../i18n/store";

/** HDI 指标与单位的三语译名（后端只给中文 label / unit）。 */
const HDI_TEXT: Record<string, { label: [string, string]; unit: [string, string] }> = {
  hdi: { label: ["Human Development Index (HDI)", "人間開発指数（HDI）"], unit: ["index (0–1)", "指数（0～1）"] },
  ihdi: { label: ["Inequality-adjusted HDI (IHDI)", "不平等調整済み HDI（IHDI）"], unit: ["index (0–1)", "指数（0～1）"] },
  gnipc: { label: ["GNI per capita", "一人当たり GNI"], unit: ["2021 PPP USD", "2021 PPP 米ドル"] },
  le: { label: ["Life expectancy at birth", "出生時平均余命"], unit: ["years", "歳"] },
  eys: { label: ["Expected years of schooling", "期待就学年数"], unit: ["years", "年"] },
  mys: { label: ["Mean years of schooling", "平均就学年数"], unit: ["years", "年"] },
};
const HDI_NOTE_PREFIX = "HDI 是健康、教育、生活水平三项的综合指数";
const HDI_NOTE: [string, string] = [
  "HDI is a composite of health, education and standard of living, not a civil-rights, freedom or governance score; HDI and GNI per capita are not read as a measure of freedom. IHDI has values from 2010; a missing year does not mean 0. HDI/IHDI range 0–1 and each component has its own unit; no overall human-rights score or project-made development score is generated. Historical values may be revised between reports, so compare within one report version. The world value uses only the official UNDP aggregate.",
  "HDI は健康・教育・生活水準の 3 要素の統合指数であり、市民権・自由・ガバナンスのスコアではありません。HDI や一人当たり GNI を自由度として解釈しません。IHDI は 2010 年以降に値があり、欠測年は 0 を意味しません。HDI/IHDI は 0～1 で、各構成要素は固有の単位を持ちます。総合的な人権スコアや独自の総合開発スコアは作成しません。過去の値は報告書の改訂で変わる場合があるため、同一版の中で比較してください。世界値は UNDP 公式の集計のみを使います。",
];
function localizeHdi<T extends { label: string; unit: string }>(d: T, id: string | undefined): T {
  const lang = currentLanguage();
  if (lang === "zh-CN") return d;
  const k = lang === "ja" ? 1 : 0;
  const row = id ? HDI_TEXT[id] : undefined;
  const out: T = row ? { ...d, label: row.label[k], unit: row.unit[k] } : d;
  const note = (out as { note?: unknown }).note;
  return typeof note === "string" && note.startsWith(HDI_NOTE_PREFIX) ? { ...out, note: HDI_NOTE[k] } : out;
}


const TIMEOUT = 60000;

export interface HdiCountry {
  iso3: string;
  country: string;
  hdicode: string;
  region: string;
  hdi_rank_2022: number | null;
}

export interface HdiCountriesResponse {
  countries: HdiCountry[];
  count: number;
  source?: string;
  source_url?: string;
  attribution?: string;
  note?: string;
  error?: string;
}

export interface HdiSeriesResponse {
  status?: string;
  iso3: string;
  country: string;
  indicator: string;
  label: string;
  unit: string;
  time: string[];
  values: (number | null)[];
  source?: string;
  source_url?: string;
  attribution?: string;
  note?: string;
  error?: string;
}

export interface HdiSnapshotResponse {
  iso3: string;
  country: string;
  indicator: string;
  label: string;
  unit: string;
  period: string | null;
  value: number | null;
  status: "ok" | "missing";
  hdicode?: string;
  region?: string;
  source?: string;
  source_url?: string;
  attribution?: string;
  note?: string;
  error?: string;
}

export async function fetchHdiCountries(signal?: AbortSignal): Promise<HdiCountriesResponse> {
  return (await apiClient.get<HdiCountriesResponse>("/hdi/countries", {
    signal, timeout: TIMEOUT,
  })).data;
}

export async function fetchHdiSeries(
  iso3: string, indicator = "hdi", start = 1990, end?: number, signal?: AbortSignal,
): Promise<HdiSeriesResponse> {
  const d = (await apiClient.get<HdiSeriesResponse>("/hdi/series", {
    params: { iso3, indicator, start, end }, signal, timeout: TIMEOUT,
  })).data;
  return localizeHdi(d, d.indicator ?? indicator);
}

export async function fetchHdiSnapshot(
  iso3: string, year: string | number = "latest", signal?: AbortSignal, indicator = "hdi",
): Promise<HdiSnapshotResponse> {
  const d = (await apiClient.get<HdiSnapshotResponse>("/hdi/snapshot", {
    params: { iso3, year, indicator }, signal, timeout: TIMEOUT,
  })).data;
  return localizeHdi(d, d.indicator ?? indicator);
}

export interface DevelopmentIndicator {
  id: string; label: string; unit: string; minYear: number | null; maxYear: number | null;
  years: number[]; latestYear: number | null; coverage?: Record<string, number>; countryCount?: number;
}
export interface DevelopmentProvenance {
  source?: string; source_url?: string; note?: string; error?: string; dataset_version?: string;
  dataset?: { id: string; version: string; minYear: number; maxYear: number; countryCount: number; hasWorld: boolean };
}
export interface HdiCatalogResponse extends DevelopmentProvenance { indicators: DevelopmentIndicator[] }
export interface HdiCompareResponse extends DevelopmentProvenance {
  indicator: string; label: string; unit: string; period: string | null; status: string;
  items: { iso3: string; country: string; value: number | null; status: string }[];
}
export const fetchHdiCatalog = async (signal?: AbortSignal): Promise<HdiCatalogResponse> => {
  const d = (await apiClient.get<HdiCatalogResponse>("/hdi/catalog", { signal, timeout: TIMEOUT })).data;
  return { ...d, indicators: d.indicators.map((i) => localizeHdi(i, i.id)) };
};
export const fetchHdiCompare = async (countries: string[], indicator: string, year: string, signal?: AbortSignal): Promise<HdiCompareResponse> => {
  const d = (await apiClient.get<HdiCompareResponse>("/hdi/compare", { params: { countries: countries.join(","), indicator, year }, signal, timeout: TIMEOUT })).data;
  return localizeHdi(d, d.indicator ?? indicator);
};
