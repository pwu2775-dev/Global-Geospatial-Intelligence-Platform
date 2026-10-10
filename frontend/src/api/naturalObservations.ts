/**
 * 三个自然观测数据源的前端接口：Argo 海洋剖面浮标、GBIF 物种出现记录、USGS NWIS 水文实测。
 *
 * 字段名与结构**严格对齐**后端实际返回（`argo.py` `/floats` `/floats/{wmo}`、
 * `gbif.py` `/search` `/species/{name}`、`nwis.py` `/current` `/sites`），不臆造字段。
 *
 * 诚实口径（与后端一致，前端必须原样传达）：
 *   · 缺失即缺失：`temp`/`psal`/`pres`/`value`/经纬度的 `null` 显示 `—`，**绝不写 0**。
 *   · 上游失败是"暂不可用"，与"数量为 0"是两回事，绝不用空列表冒充"没有观测"。
 *   · GBIF `count` 可能为 -1（上游未精确计数），原样带回，不改成 0。
 *
 * 超时：Argo 上游 ERDDAP 很慢（实测一次拉取可达数十秒），单独放宽到 120s；其余 45s。
 */

import apiClient from "./client";

const T_ARGO = 120000;
const T_DEFAULT = 45000;

// ── /argo/floats · /argo/floats/{wmo}（Argo 计划，EMODnet/Ifremer 分发）─────────
export interface ArgoFloat {
  wmo: string;
  lat: number | null;
  lon: number | null;
  ocean: string | null;
  last_date: string | null;
  institution: string | null;
}
export interface ArgoFloatsResponse {
  count: number;
  floats: ArgoFloat[];
  source?: string;
  attribution?: string;
  note?: string;
  error?: string;
}
export interface ArgoProfilePoint {
  pres: number | null;
  temp: number | null;
  psal: number | null;
}
export interface ArgoProfile {
  dateTime: string;
  lat: number | null;
  lon: number | null;
  points: ArgoProfilePoint[];
}
export interface ArgoProfilesResponse {
  wmo: string;
  count: number;
  profiles: ArgoProfile[];
  attribution?: string;
  note?: string;
  error?: string;
}

export interface ArgoFloatsParams {
  lat?: number;
  lon?: number;
  radius_km?: number;
  ocean?: string;
}

export async function fetchArgoFloats(
  params: ArgoFloatsParams, signal?: AbortSignal,
): Promise<ArgoFloatsResponse> {
  return (await apiClient.get<ArgoFloatsResponse>("/argo/floats", {
    params, signal, timeout: T_ARGO,
  })).data;
}

export async function fetchArgoProfiles(
  wmo: string, signal?: AbortSignal,
): Promise<ArgoProfilesResponse> {
  return (await apiClient.get<ArgoProfilesResponse>(`/argo/floats/${encodeURIComponent(wmo)}`, {
    signal, timeout: T_ARGO,
  })).data;
}

// ── /gbif/search · /gbif/species/{name}（GBIF 开放出现记录聚合库）──────────────
export interface GbifOccurrence {
  key: number | null;
  scientificName: string | null;
  rank: string | null;
  kingdom: string | null;
  phylum: string | null;
  class: string | null;
  order: string | null;
  family: string | null;
  genus: string | null;
  lat: number | null;
  lon: number | null;
  country: string | null;
  eventDate: string | null;
  basisOfRecord: string | null;
  occurrenceStatus: string | null;
}
export interface GbifSearchResponse {
  results: GbifOccurrence[];
  /** 可能为 -1：GBIF 对超大数据集不做精确计数。 */
  count: number | null;
  endOfRecords: boolean | null;
  offset: number | null;
  limit: number | null;
  attribution?: string;
  note?: string;
  error?: string;
}
export interface GbifSpeciesMatch {
  query?: string;
  name: string | null;
  scientificName?: string | null;
  rank: string | null;
  status?: string | null;
  kingdom: string | null;
  phylum?: string | null;
  class?: string | null;
  order?: string | null;
  family?: string | null;
  genus?: string | null;
  species?: string | null;
  taxonKey: number | null;
  confidence: number | null;
  matchType: string | null;
  attribution?: string;
  error?: string;
}

export interface GbifSearchParams {
  q?: string;
  taxon_key?: number;
  country?: string;
  lat?: number;
  lon?: number;
  radius_km?: number;
  limit?: number;
  offset?: number;
}

export async function fetchGbifSearch(
  params: GbifSearchParams, signal?: AbortSignal,
): Promise<GbifSearchResponse> {
  return (await apiClient.get<GbifSearchResponse>("/gbif/search", {
    params, signal, timeout: T_DEFAULT,
  })).data;
}

export async function fetchGbifSpecies(
  name: string, signal?: AbortSignal,
): Promise<GbifSpeciesMatch> {
  return (await apiClient.get<GbifSpeciesMatch>(`/gbif/species/${encodeURIComponent(name)}`, {
    signal, timeout: T_DEFAULT,
  })).data;
}

// ── /nwis/current · /nwis/sites（USGS NWIS，仅美国）────────────────────────────
export interface NwisGeoLocation {
  lat: number | null;
  lon: number | null;
}
export interface NwisSiteValue {
  site: string | null;
  name: string | null;
  parameter: string | null;
  param_label: string | null;
  unit: string | null;
  /** 缺失/填充值 → null（0 是合法实测值）。 */
  value: number | null;
  qualifiers: string[];
  dateTime: string | null;
  geolocation: NwisGeoLocation;
}
export interface NwisCurrentResponse {
  sites: NwisSiteValue[];
  parameter: string;
  param_label: string;
  unit: string;
  attribution?: string;
  note?: string;
  error?: string;
}
export interface NwisSite {
  site_no: string;
  name: string | null;
  lat: number | null;
  lon: number | null;
  agency: string | null;
  site_type: string | null;
  huc: string | null;
  alt: number | null;
}
export interface NwisSitesResponse {
  huc: string;
  parameter?: string;
  sites: NwisSite[];
  attribution?: string;
  note?: string;
  error?: string;
}

export interface NwisCurrentParams {
  sites: string;
  parameter?: string;
}

export async function fetchNwisCurrent(
  params: NwisCurrentParams, signal?: AbortSignal,
): Promise<NwisCurrentResponse> {
  return (await apiClient.get<NwisCurrentResponse>("/nwis/current", {
    params, signal, timeout: T_DEFAULT,
  })).data;
}

export interface NwisSitesParams {
  huc: string;
  parameter?: string;
}

export async function fetchNwisSites(
  params: NwisSitesParams, signal?: AbortSignal,
): Promise<NwisSitesResponse> {
  return (await apiClient.get<NwisSitesResponse>("/nwis/sites", {
    params, signal, timeout: T_DEFAULT,
  })).data;
}
