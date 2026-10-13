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
  return (await apiClient.get<HdiSeriesResponse>("/hdi/series", {
    params: { iso3, indicator, start, end }, signal, timeout: TIMEOUT,
  })).data;
}

export async function fetchHdiSnapshot(
  iso3: string, year: string | number = "latest", signal?: AbortSignal, indicator = "hdi",
): Promise<HdiSnapshotResponse> {
  return (await apiClient.get<HdiSnapshotResponse>("/hdi/snapshot", {
    params: { iso3, year, indicator }, signal, timeout: TIMEOUT,
  })).data;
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
export const fetchHdiCatalog = async (signal?: AbortSignal): Promise<HdiCatalogResponse> =>
  (await apiClient.get<HdiCatalogResponse>("/hdi/catalog", { signal, timeout: TIMEOUT })).data;
export const fetchHdiCompare = async (countries: string[], indicator: string, year: string, signal?: AbortSignal): Promise<HdiCompareResponse> =>
  (await apiClient.get<HdiCompareResponse>("/hdi/compare", { params: { countries: countries.join(","), indicator, year }, signal, timeout: TIMEOUT })).data;
