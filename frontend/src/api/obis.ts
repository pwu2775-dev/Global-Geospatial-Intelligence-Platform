/**
 * OBIS（海洋生物多样性信息系统）海洋物种出现记录的前端接口。
 *
 * 字段名与结构**严格对齐**后端实际返回（`obis.py` `/obis/occurrence`），不臆造字段。
 *
 * 诚实口径（与后端一致，前端必须原样传达）：
 *   · 海洋**采样偏差**极强（考察航线/近岸/贡献大国水域），记录多≠物种多，
 *     不代表某物种的完整分布，不能当作「某海没有该物种」的证据；
 *   · `count` 是 OBIS 精确总数，缺失为 null（不写 0）；
 *   · 环境上下文哨兵字段（sst 等）后端已剔除，不带出。
 *
 * 超时：上游在国外（oBIS），统一 45s。
 */

import apiClient from "./client";

const T_OBIS = 45000;

export interface ObisOccurrence {
  id: string | null;
  scientific_name: string | null;
  original_scientific_name: string | null;
  /** WoRMS AphiaID——可直接到 /worms/aphia/{id} 验证学名状态。 */
  aphia_id: number | null;
  /** 0 是合法坐标照常保留；缺失为 null。 */
  lat: number | null;
  lon: number | null;
  event_date: string | null;
  year: string | null;
  basis_of_record: string | null;
  water_body: string | null;
  locality: string | null;
  country: string | null;
  institution_code: string | null;
  /** OBIS 质量提示（NO_DEPTH/ON_LAND…），原样保留。 */
  flags: string[] | null;
}

export interface ObisOccurrenceResponse {
  offset: number;
  limit: number;
  count: number | null;
  results: ObisOccurrence[];
  attribution?: string;
  note?: string;
  error?: string;
}

export interface ObisSearchParams {
  scientificname?: string;
  aphia_id?: number;
  limit?: number;
  offset?: number;
}

export async function fetchObisOccurrences(
  params: ObisSearchParams, signal?: AbortSignal,
): Promise<ObisOccurrenceResponse> {
  return (await apiClient.get<ObisOccurrenceResponse>("/obis/occurrence", {
    params, signal, timeout: T_OBIS,
  })).data;
}
