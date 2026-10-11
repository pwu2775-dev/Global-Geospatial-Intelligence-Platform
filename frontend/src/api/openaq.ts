/**
 * OpenAQ 全球空气质量（v3）前端接口。
 *
 * 字段名与结构**严格对齐**后端实际返回（`openaq.py` `/parameters` `/locations`
 * `/locations/{id}/latest`），不臆造字段。后端 note 是诚实口径全文，前端必须**原样传达**：
 *   · 全球实测站点聚合，覆盖随各站点上报而异，某区域查不到站点/污染物**不等于**该处空气达标；
 *   · value 单位随污染物不同（µg/m³、ppb、ppm 等），**不同污染物数值不可跨污染物比大小或换算 AQI**；
 *   · 移动站点(isMobile)坐标只是采样瞬间位置，非固定站；
 *   · 未配置 OPENAQ_API_KEY 时后端返回 `enabled:false`，此时只展示 note，**绝不把无数据显示成「0」**。
 *
 * 缺失即缺失：value/坐标为 `null` 时显示 `—`，**绝不写 0**（0 是合法读数）。OpenAQ 的
 * 「无数据」填充值 -9999 已在后端转成 `null`；上游失败是「暂不可用」，与「命中 0 条」是两回事。
 *
 * 超时 45s（站点目录与最新读数可能一次返回多行）。
 */

import apiClient from "./client";

const TIMEOUT = 45000;

// ── /openaq/parameters（污染物参数参考表，需 key）────────────────────────────
export interface OpenaqParameter {
  id: number | null;
  name: string | null;
  units: string | null;
  display_name: string | null;
  description: string | null;
}

export interface OpenaqDisabled {
  enabled: false;
  note: string;
  error?: string;
}

export interface OpenaqParametersEnabled {
  enabled: true;
  parameters: OpenaqParameter[];
  count: number;
  attribution?: string;
  note?: string;
  error?: string;
}

export type OpenaqParametersResponse = OpenaqDisabled | OpenaqParametersEnabled;

export async function fetchOpenaqParameters(
  signal?: AbortSignal,
): Promise<OpenaqParametersResponse> {
  return (await apiClient.get<OpenaqParametersResponse>("/openaq/parameters", {
    signal, timeout: TIMEOUT,
  })).data;
}

// ── /openaq/locations（监测站点检索，需 key）──────────────────────────────────
export interface OpenaqLocation {
  id: number | null;
  name: string | null;
  locality: string | null;
  timezone: string | null;
  country_code: string | null;
  country_name: string | null;
  provider: string | null;
  is_mobile: boolean;
  is_monitor: boolean;
  /** 无坐标站点为 null（前端显示「无坐标」，绝不落 (0,0)）。 */
  latitude: number | null;
  longitude: number | null;
  sensor_count: number;
}

export interface OpenaqLocationsEnabled {
  enabled: true;
  locations: OpenaqLocation[];
  count: number;
  query: {
    lat: number | null;
    lon: number | null;
    radius: number | null;
    iso: string | null;
    parameters_id: number | null;
  };
  attribution?: string;
  note?: string;
  error?: string;
}

export type OpenaqLocationsResponse = OpenaqDisabled | OpenaqLocationsEnabled;

export interface OpenaqLocationsParams {
  lat?: number;
  lon?: number;
  radius?: number;
  iso?: string;
  parameters_id?: number;
  limit?: number;
}

export async function fetchOpenaqLocations(
  params: OpenaqLocationsParams, signal?: AbortSignal,
): Promise<OpenaqLocationsResponse> {
  return (await apiClient.get<OpenaqLocationsResponse>("/openaq/locations", {
    params, signal, timeout: TIMEOUT,
  })).data;
}

// ── /openaq/locations/{id}/latest（站点最新实测，需 key）──────────────────────
export interface OpenaqMeasurement {
  sensors_id: number | null;
  parameter: string | null;
  units: string | null;
  display_name: string | null;
  parameter_id: number | null;
  /** 缺失为 null（—），绝不写 0。 */
  value: number | null;
  datetime_utc: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface OpenaqLatestEnabled {
  enabled: true;
  location_id: number;
  measurements: OpenaqMeasurement[];
  count: number;
  attribution?: string;
  note?: string;
  error?: string;
}

export type OpenaqLatestResponse = OpenaqDisabled | OpenaqLatestEnabled;

export async function fetchOpenaqLocationLatest(
  locationId: number, limit = 20, signal?: AbortSignal,
): Promise<OpenaqLatestResponse> {
  return (await apiClient.get<OpenaqLatestResponse>(
    `/openaq/locations/${encodeURIComponent(String(locationId))}/latest`,
    { params: { limit }, signal, timeout: TIMEOUT },
  )).data;
}