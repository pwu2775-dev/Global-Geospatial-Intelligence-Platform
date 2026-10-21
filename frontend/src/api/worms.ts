/**
 * WoRMS（世界海洋物种名录）的前端接口——OBIS 的学名后端，海洋分类权威状态。
 *
 * 字段名与结构**严格对齐**后端实际返回（`worms.py` `/worms/aphia/{id}`、`/worms/match`）。
 *
 * 诚实口径（与后端一致，前端必须原样传达）：
 *   · WoRMS 只覆盖**海洋**类群，不覆盖陆生/淡水全域；
 *   · `status=unaccepted`（异名）时 `valid_name` 是现行有效学名，需一并展示；
 *   · 按名检索是 like 模糊匹配（`match_type` 原样带回），不是精确同名断言；
 *   · 环境位（isMarine 等）0 也是合法值；`isExtinct` null 不是 0。
 *
 * 超时：统一 45s。
 */

import apiClient from "./client";

const T_WORMS = 45000;

export interface WormsRecord {
  aphia_id: number | null;
  url: string | null;
  scientific_name: string | null;
  authority: string | null;
  status: string | null;
  unaccept_reason: string | null;
  rank: string | null;
  valid_aphia_id: number | null;
  valid_name: string | null;
  valid_authority: string | null;
  kingdom: string | null;
  phylum: string | null;
  class: string | null;
  order: string | null;
  family: string | null;
  genus: string | null;
  is_marine: number | null;
  is_brackish: number | null;
  is_freshwater: number | null;
  is_terrestrial: number | null;
  is_extinct: number | null;
  match_type: string | null;
}

/** /worms/aphia/{id}：aphia_id 无对应记录时 record 为 null（非故障）。 */
export interface WormsRecordResponse {
  aphia_id: number;
  record: WormsRecord | null;
  attribution?: string;
  note?: string;
  error?: string;
}

/** /worms/match：like 模糊匹配，count 为候选总数、records 最多 5 条。 */
export interface WormsMatchResponse {
  name: string;
  count: number;
  records: WormsRecord[];
  attribution?: string;
  note?: string;
  error?: string;
}

export async function fetchWormsAphia(
  aphiaId: number, signal?: AbortSignal,
): Promise<WormsRecordResponse> {
  return (await apiClient.get<WormsRecordResponse>(`/worms/aphia/${aphiaId}`, {
    signal, timeout: T_WORMS,
  })).data;
}

export async function fetchWormsMatch(
  name: string, signal?: AbortSignal,
): Promise<WormsMatchResponse> {
  return (await apiClient.get<WormsMatchResponse>("/worms/match", {
    params: { name }, signal, timeout: T_WORMS,
  })).data;
}
