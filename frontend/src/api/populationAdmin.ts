/**
 * 人口与行政区划数据源的前端接口：GADM 全球行政区划、WorldPop 人口栅格目录、US Census 官方普查。
 *
 * 字段名与结构**严格对齐**后端实际返回（`gadm.py` `/countries` `/{iso3}`、
 * `worldpop.py` `/subtypes` `/catalog`、`census.py` `/states` `/counties/{fips}`），不臆造字段。
 *
 * 诚实口径（与后端一致，前端必须原样传达）：
 *   · GADM 边界是第三方整理，**不构成官方领土主张**；note 原样展示。
 *   · WorldPop **只给目录/下载链接**，不提供按经纬度取人口值，且数据是随机森林
 *     dasymetric **模型估算**，不是普查登记数；note 原样展示。
 *   · US Census 是**权威官方登记数**（2020 十年普查）；**未配置密钥时**后端返回
 *     `enabled:false`，此时只展示 note，**绝不当成「0 人」**；人口为缺失（null）时
 *     显示 `—`，**绝不写 0**（0 是合法人口值）。
 *
 * 超时统一 45s（GADM 单国边界原始 GeoJSON 可达数 MB）。
 */

import apiClient from "./client";

const TIMEOUT = 45000;

// ── /gadm/countries · /gadm/{iso3}?level=（GADM 全球行政区划，免密钥）──────────
export interface GadmCountry {
  iso3: string;
  name_zh: string;
}

export interface GadmCountriesResponse {
  countries: GadmCountry[];
  attribution?: string;
  error?: string;
}

export interface GadmRegionResponse {
  iso3: string;
  level: number;
  type: string;
  /** GADM 原始 GeoJSON 特征，属性字段按层级不同（GID_0/COUNTRY/NL_NAME_1 …）。 */
  features: GeoJSON.Feature[];
  count: number;
  attribution?: string;
  note?: string;
  error?: string;
}

export async function fetchGadmCountries(
  signal?: AbortSignal,
): Promise<GadmCountriesResponse> {
  return (await apiClient.get<GadmCountriesResponse>("/gadm/countries", {
    signal, timeout: TIMEOUT,
  })).data;
}

export interface GadmRegionParams {
  iso3: string;
  level?: number;
}

export async function fetchGadmRegion(
  params: GadmRegionParams, signal?: AbortSignal,
): Promise<GadmRegionResponse> {
  return (await apiClient.get<GadmRegionResponse>(`/gadm/${encodeURIComponent(params.iso3)}`, {
    params: { level: params.level ?? 0 }, signal, timeout: TIMEOUT,
  })).data;
}

// ── /worldpop/subtypes · /worldpop/catalog（WorldPop 人口栅格目录，免密钥）─────
export interface WorldpopSubtype {
  name: string | null;
  alias: string | null;
}

export interface WorldpopSubtypesResponse {
  subtypes: WorldpopSubtype[];
  attribution?: string;
  error?: string;
}

export async function fetchWorldpopSubtypes(
  signal?: AbortSignal,
): Promise<WorldpopSubtypesResponse> {
  return (await apiClient.get<WorldpopSubtypesResponse>("/worldpop/subtypes", {
    signal, timeout: TIMEOUT,
  })).data;
}

export interface WorldpopDataset {
  title: string | null;
  desc: string | null;
  popyear: string | number | null;
  doi: string | null;
  citation: string | null;
  /** GeoTIFF 下载 URL；无 files 时为 null，**不臆造**。 */
  file_url: string | null;
  license: string | null;
  data_format: string | null;
  country: string | null;
  iso3: string | null;
}

export interface WorldpopCatalogResponse {
  iso3: string;
  subtype: string;
  datasets: WorldpopDataset[];
  count: number;
  attribution?: string;
  note?: string;
  error?: string;
}

export interface WorldpopCatalogParams {
  iso3: string;
  subtype?: string;
}

export async function fetchWorldpopCatalog(
  params: WorldpopCatalogParams, signal?: AbortSignal,
): Promise<WorldpopCatalogResponse> {
  return (await apiClient.get<WorldpopCatalogResponse>("/worldpop/catalog", {
    params: { iso3: params.iso3, subtype: params.subtype ?? "wpgp" }, signal, timeout: TIMEOUT,
  })).data;
}

// ── /census/states · /census/counties/{fips}（US Census，需免费 key）───────────
export interface CensusUnit {
  fips: string | null;
  name: string | null;
  /** 缺失（空串/非数字）为 null，**绝不写 0**。 */
  population: number | null;
}

/** 未配置 CENSUS_API_KEY 时后端短路返回的形状（与「0 人」明确区分）。 */
export interface CensusDisabled {
  enabled: false;
  note: string;
  error?: string;
}

export interface CensusStatesEnabledResponse {
  enabled: true;
  dataset: string;
  states: CensusUnit[];
  count: number;
  attribution?: string;
  note?: string;
  error?: string;
}

export type CensusStatesResponse = CensusDisabled | CensusStatesEnabledResponse;

export interface CensusCountiesEnabledResponse {
  enabled: true;
  dataset: string;
  state: string;
  counties: CensusUnit[];
  count: number;
  attribution?: string;
  note?: string;
  error?: string;
}

export type CensusCountiesResponse = CensusDisabled | CensusCountiesEnabledResponse;

export async function fetchCensusStates(
  signal?: AbortSignal,
): Promise<CensusStatesResponse> {
  return (await apiClient.get<CensusStatesResponse>("/census/states", {
    signal, timeout: TIMEOUT,
  })).data;
}

export async function fetchCensusCounties(
  stateFips: string, signal?: AbortSignal,
): Promise<CensusCountiesResponse> {
  return (await apiClient.get<CensusCountiesResponse>(
    `/census/counties/${encodeURIComponent(stateFips)}`, { signal, timeout: TIMEOUT },
  )).data;
}
