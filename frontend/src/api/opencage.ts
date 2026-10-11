/**
 * OpenCage 地理编码（正向 + 反向）前端接口。
 *
 * 字段名与结构**严格对齐**后端实际返回（`opencage.py` `/forward` `/reverse`），不臆造字段。
 * 后端 note 是诚实口径全文，前端必须**原样传达**：
 *   · 第三方地理编码，地址与边界来自 OpenStreetMap 等贡献者，**不构成官方领土主张**；
 *   · `confidence` 是置信度(0~10)非精度米数，低置信度只说明匹配不确定；
 *   · 无结果（`total_results=0`）是「确实没查到」，与上游失败（异常/非 200）是两回事——失败显示错误，绝不显示「0 条」冒充；
 *   · 未配置 OPENCAGE_API_KEY 时后端返回 `enabled:false`，只展示 note 不请求上游。
 *
 * 缺失即缺失：坐标为 `null` 时显示 `—`，**绝不写 0**。数据需按 OpenCage attribution guide 署名 OSM 贡献者。
 *
 * 超时 20s（单次响应 JSON 不大，但含 components/annotations 等嵌套字段）。
 */

import apiClient from "./client";

const TIMEOUT = 20000;

export interface OpenCageDisabled {
  enabled: false;
  note: string;
  error?: string;
}

export interface OpenCageResult {
  formatted: string | null;
  /** 缺失为 null（—），绝不写 0。 */
  latitude: number | null;
  longitude: number | null;
  /** 置信度 0~10，非精度米数。 */
  confidence: number | null;
  place_type: string | null;
  components: Record<string, unknown>;
  timezone: string | null;
}

export interface OpenCageEnabled {
  enabled: true;
  results: OpenCageResult[];
  count: number;
  total_results: number | null;
  rate: {
    limit: number | null;
    remaining: number | null;
    reset: number | null;
  };
  attribution?: string;
  note?: string;
  error?: string;
}

export type OpenCageResponse = OpenCageDisabled | OpenCageEnabled;

export interface OpenCageForwardParams {
  q: string;
  limit?: number;
  language?: string;
  countrycode?: string;
}

export async function fetchOpenCageForward(
  params: OpenCageForwardParams, signal?: AbortSignal,
): Promise<OpenCageResponse> {
  return (await apiClient.get<OpenCageResponse>("/opencage/forward", {
    params, signal, timeout: TIMEOUT,
  })).data;
}

export interface OpenCageReverseParams {
  lat: number;
  lon: number;
  limit?: number;
  language?: string;
}

export async function fetchOpenCageReverse(
  params: OpenCageReverseParams, signal?: AbortSignal,
): Promise<OpenCageResponse> {
  return (await apiClient.get<OpenCageResponse>("/opencage/reverse", {
    params, signal, timeout: TIMEOUT,
  })).data;
}