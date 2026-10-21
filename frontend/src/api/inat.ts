/**
 * iNaturalist 公民科学观测的前端接口。
 *
 * 字段名与结构**严格对齐**后端实际返回（`inaturalist.py` `/inat/observations`）。
 *
 * 诚实口径（与后端一致，前端必须原样传达）：
 *   · `quality_grade` 是 iNaturalist 社区共识分级（research/needs_id/casual），
 *     **不是官方权威鉴定**，必须随记录原样展示；
 *   · 受威胁物种坐标是 iNat 公开版（已模糊）：obscured/geoprivacy/taxon_geoprivacy
 *     原样带回，必须如实提示；
 *   · 许可来自贡献者自选：缺失（未选许可）为 null，如实显示「未标注许可」；
 *   · 缺失即缺失：null 显示 `—`，绝不写 0。
 *
 * 超时：统一 45s。
 */

import apiClient from "./client";

const T_INAT = 45000;

export type InatQualityGrade = "research" | "needs_id" | "casual" | "any";

export interface InatObservation {
  id: number | null;
  quality_grade: string | null;
  observed_on: string | null;
  lat: number | null;
  lon: number | null;
  /** 坐标模糊化标记（三处来源任一为真即需提示）。 */
  obscured: boolean;
  geoprivacy: string | null;
  taxon_geoprivacy: string | null;
  taxon_id: number | null;
  scientific_name: string | null;
  common_name: string | null;
  taxon_rank: string | null;
  identifications_count: number | null;
  /** 未选许可（保留所有权利）时为 null。 */
  license_code: string | null;
  captive: boolean;
  place_guess: string | null;
  user_login: string | null;
  photo_url: string | null;
  photo_license: string | null;
  photo_attribution: string | null;
}

export interface InatObservationResponse {
  offset: number;
  limit: number;
  count: number | null;
  results: InatObservation[];
  attribution?: string;
  note?: string;
  error?: string;
}

export interface InatSearchParams {
  taxon_name?: string;
  q?: string;
  quality_grade?: InatQualityGrade;
  lat?: number;
  lon?: number;
  radius_km?: number;
  limit?: number;
}

export async function fetchInatObservations(
  params: InatSearchParams, signal?: AbortSignal,
): Promise<InatObservationResponse> {
  return (await apiClient.get<InatObservationResponse>("/inat/observations", {
    params, signal, timeout: T_INAT,
  })).data;
}
