/** 海事页「港口」标签内的 UN/LOCODE 全球贸易地点代码接口（UNECE，免密钥）。 */

import apiClient from "./client";

export interface LocodeEntry {
  code: string; country: string; location: string;
  name: string; name_ascii: string; subdivision: string;
  function: string; functions: string[];
  status: string; iata: string; date: string;
  /** 上游可能不给坐标；两者任一为 null 都不能落图，绝不回退成 0,0。 */
  lat: number | null; lon: number | null;
}

export interface LocodeFunctionFacet { id: string; label: string; count: number }

export interface LocodeCoverage { with_coords: number; without_coords: number }

export interface LocodeSearchResponse {
  query: string; function: string; country: string;
  limit: number; offset: number;
  total: number; returned: number;
  entries: LocodeEntry[];
  functions: LocodeFunctionFacet[];
  coverage: LocodeCoverage | null;
  source: "local" | "upstream";
  /** 三条件全空或功能键未知时后端给出的说明；不是错误。 */
  note?: string;
  attribution: string;
}

export interface LocodeSearchParams {
  q?: string; function?: string; country?: string; limit?: number; offset?: number;
}

export async function searchLocode(
  p: LocodeSearchParams, signal?: AbortSignal,
): Promise<LocodeSearchResponse> {
  return (await apiClient.get<LocodeSearchResponse>("/locode/search", {
    params: p, signal, timeout: 40000,
  })).data;
}

export async function lookupLocode(
  code: string, signal?: AbortSignal,
): Promise<{ code: string; found: boolean; entry: LocodeEntry | null; source: string; attribution: string }> {
  return (await apiClient.get<{
    code: string; found: boolean; entry: LocodeEntry | null; source: string; attribution: string;
  }>(`/locode/${code}`, { signal, timeout: 40000 })).data;
}
