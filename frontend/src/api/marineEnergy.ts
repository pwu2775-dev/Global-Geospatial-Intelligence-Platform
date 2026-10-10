/**
 * 三个免密钥数据源的前端接口：芬兰 AIS、全球电厂清单（WRI）、NOAA NDBC 浮标实测。
 *
 * 字段名与结构**严格对齐**后端实际返回（`ships.py` `/finland`、`power.py`
 * `/plants` `/plants/facets`、`ocean.py` `/buoys`），不臆造字段。超时统一 30000。
 *
 * 诚实口径（与后端一致，前端必须原样传达）：
 *   · 缺失即缺失：`capacity_mw` / `year_of_capacity_data` / 观测字段的 `null` 显示 `—`，**绝不写 0**。
 *   · 无坐标不许落图；失败是"暂不可用"，与"数量为 0"是两回事。
 */

import apiClient from "./client";

const T30 = 30000;

// ── /ships/finland（Digitraffic/Fintraffic 芬兰经济区 AIS，实测）───────────────
export interface FinlandAisFeature {
  mmsi: number | null;
  sog: number | null;
  cog: number | null;
  navStat: number | null;
  navStatName: string;
  heading: number | null;
  /** `[lon, lat]`。 */
  coordinates: number[];
}
export interface FinlandAisMeta {
  count: number;
  source: string;
  note?: string;
  /** 成功时置于 meta 内；失败时顶层另有 `available: false`（见下）。 */
  available?: boolean;
  error?: string;
}
export interface FinlandAisResponse {
  type: string;
  dataUpdatedTime: string | null;
  features: FinlandAisFeature[];
  /** 上游失败时后端把 `available: false` 放在顶层（error 仍在 meta.error）。 */
  available?: boolean;
  meta: FinlandAisMeta;
}

export async function fetchFinlandAis(signal?: AbortSignal): Promise<FinlandAisResponse> {
  return (await apiClient.get<FinlandAisResponse>("/ships/finland", { signal, timeout: T30 })).data;
}

// ── /power/plants · /power/plants/facets（WRI 全球电厂清单，快照库，非实时）───
export interface PowerPlant {
  country: string;
  country_long: string;
  name: string;
  capacity_mw: number | null;
  lat: number | null;
  lon: number | null;
  primary_fuel: string;
  other_fuels: string[];
  commissioning_year: number | null;
  owner: string;
  year_of_capacity_data: number | null;
  estimated_generation_gwh: number | null;
}
export interface PowerPlantQuery {
  country?: string;
  fuel?: string;
  min_capacity?: number;
  q?: string;
  limit?: number;
  offset?: number;
}
export interface PowerPlantsResponse {
  items: PowerPlant[];
  total: number;
  meta?: Record<string, unknown>;
  attribution?: string;
  error?: string;
}
export interface PowerFuelFacet {
  fuel: string;
  label: string;
  plants: number;
  capacity_mw: number | null;
}
export interface PowerCountryFacet {
  code: string;
  country: string;
  plants: number;
  capacity_mw: number | null;
}
export interface PowerPlantsStats {
  rows: number;
  countries: number;
  total_capacity_mw: number | null;
  with_coords: number;
  year_range: { min: number; max: number } | null;
}
export interface PowerPlantsFacets {
  fuels: PowerFuelFacet[];
  countries: PowerCountryFacet[];
  stats?: PowerPlantsStats;
  meta?: Record<string, unknown>;
  attribution?: string;
  error?: string;
}

export async function fetchPowerPlants(
  params: PowerPlantQuery, signal?: AbortSignal,
): Promise<PowerPlantsResponse> {
  return (await apiClient.get<PowerPlantsResponse>("/power/plants", {
    params, signal, timeout: T30,
  })).data;
}

export async function fetchPowerPlantsFacets(signal?: AbortSignal): Promise<PowerPlantsFacets> {
  return (await apiClient.get<PowerPlantsFacets>("/power/plants/facets", {
    signal, timeout: T30,
  })).data;
}

// ── /ocean/buoys（NOAA NDBC 站点表 + 最新现场观测，约 10 分钟更新）─────────────
export interface BuoyPoint {
  id: string;
  name: string;
  owner: string;
  pgm: string;
  type: string;
  type_zh: string;
  lat: number | null;
  lon: number | null;
  elev: number | null;
}
export interface BuoyObservation {
  lat: number | null;
  lon: number | null;
  obs_time: string;
  /** 14 个气象海洋字段；缺失为 `null`（上游 `MM`），**绝不写 0**。 */
  fields: Record<string, number | null>;
}
export interface BuoysResponse {
  count: number;
  updated: string | null;
  points: BuoyPoint[];
  observations: Record<string, BuoyObservation>;
  meta?: { source?: string; note?: string };
  error?: string;
}

export async function fetchBuoys(
  params: { types?: string }, signal?: AbortSignal,
): Promise<BuoysResponse> {
  return (await apiClient.get<BuoysResponse>("/ocean/buoys", {
    params, signal, timeout: T30,
  })).data;
}
