/**
 * UCDP GED（乌普萨拉冲突数据计划 地理事件数据集）前端接口。
 *
 * 字段名与结构**严格对齐**后端实际返回（`ucdp.py` `/summary` `/facets` `/search`），
 * 不臆造字段。`meta.note` 是后端给出的诚实口径全文，前端必须**原样传达**：
 *   · 仅收录达到死亡阈值的冲突（每年 ≥25 例死亡），故「事件数」不等于全部暴力事件数；
 *   · 死亡数为 **UCDP 估计**（best/low/high），**可能随版本修订**，不是确切死亡人数；
 *   · 坐标为发生地**近似**位置，where_prec 数字越大精度越低。
 *
 * 缺失即缺失：`best`/`high`/`low`/`lat`/`lon`/`where_prec` 为 `null` 时显示 `—`，**绝不写 0**。
 * 上游失败是「暂不可用」，与「命中 0 条」是两回事，绝不用空列表冒充「没有冲突数据」。
 *
 * 超时 120s：首次请求会触发后端下载约 29.9 MB 的 zip 并解析约 255 MB 的 CSV，较慢。
 */

import apiClient from "./client";

const TIMEOUT = 120000;

export interface UcdpYearRange {
  start: number;
  end: number;
}

/** `meta` 含 `note`（诚实口径全文）。 */
export interface UcdpMeta {
  rows?: number;
  countries?: number;
  year_range?: UcdpYearRange | null;
  source?: string;
  attribution?: string;
  note?: string;
}

/** `/summary` 与 `/facets` 的 `by_type` / `types` 成员（事件数降序）。 */
export interface UcdpTypeBucket {
  type: string;
  label: string;
  events: number;
  /** 该类型 best 死亡之和；全为 None 时为 `null`（**不是 0**）。 */
  deaths: number | null;
}

export interface UcdpSummaryResponse {
  total_events: number;
  /** best 口径求和，多数事件带区间不确定性；全库无 best 时为 `null`。 */
  total_best_deaths: number | null;
  year_range: UcdpYearRange | null;
  countries: number;
  by_type: UcdpTypeBucket[];
  note?: string;
  attribution?: string;
  meta?: UcdpMeta;
  error?: string;
}

export interface UcdpFacetCountry {
  country: string;
  country_id: string;
  events: number;
}

export interface UcdpFacetsResponse {
  countries: UcdpFacetCountry[];
  types: UcdpTypeBucket[];
  year_range: UcdpYearRange | null;
  attribution?: string;
  meta?: UcdpMeta;
  error?: string;
}

export interface UcdpEvent {
  id: string;
  year: string;
  type: string;
  type_label: string;
  conflict_name: string;
  dyad_name: string;
  side_a: string;
  side_b: string;
  country: string;
  country_id: string;
  region: string;
  lat: number | null;
  lon: number | null;
  where_prec: number | null;
  date_start: string;
  date_end: string;
  deaths_a: number | null;
  deaths_b: number | null;
  deaths_civilians: number | null;
  deaths_unknown: number | null;
  best: number | null;
  high: number | null;
  low: number | null;
  event_clarity: number | null;
}

export interface UcdpSearchParams {
  country?: string;
  year?: string;
  type?: string;
  limit?: number;
  offset?: number;
}

export interface UcdpSearchResponse {
  items: UcdpEvent[];
  total: number;
  meta?: UcdpMeta;
  attribution?: string;
  error?: string;
}

export async function fetchUcdpSummary(signal?: AbortSignal): Promise<UcdpSummaryResponse> {
  return (await apiClient.get<UcdpSummaryResponse>("/ucdp/summary", {
    signal, timeout: TIMEOUT,
  })).data;
}

export async function fetchUcdpFacets(signal?: AbortSignal): Promise<UcdpFacetsResponse> {
  return (await apiClient.get<UcdpFacetsResponse>("/ucdp/facets", {
    signal, timeout: TIMEOUT,
  })).data;
}

export async function fetchUcdpSearch(
  params: UcdpSearchParams, signal?: AbortSignal,
): Promise<UcdpSearchResponse> {
  return (await apiClient.get<UcdpSearchResponse>("/ucdp/search", {
    params, signal, timeout: TIMEOUT,
  })).data;
}
