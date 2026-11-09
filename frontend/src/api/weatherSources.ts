/** 多源天气实况校验 API：GET /weather/sources/compare。 */

import apiClient from "./client";

export interface WeatherSourceReading {
  id: string;
  name: string;
  status: "ok" | "missing_key" | "error";
  note: string;
  attribution: string;
  elapsed_ms: number | null;
  observed_at: string | null;
  temp_c: number | null;
  feels_like_c: number | null;
  humidity_pct: number | null;
  wind_speed_ms: number | null;
  wind_dir_deg: number | null;
  pressure_hpa: number | null;
  precip_mm: number | null;
  condition: string | null;
  capabilities: Record<string, string | number | boolean>;
}

export interface WeatherSourceComparison {
  lat: number;
  lon: number;
  generated_at: string;
  cache_ttl_s: number;
  sources: WeatherSourceReading[];
  ok_count: number;
  temp_spread_c: number | null;
  notes: string[];
}

export async function fetchWeatherSourceComparison(
  lat: number,
  lon: number,
  signal?: AbortSignal,
): Promise<WeatherSourceComparison> {
  const response = await apiClient.get<WeatherSourceComparison>("/weather/sources/compare", {
    params: { lat, lon },
    signal,
    // 多家上游并发，最坏情况比单点实况慢
    timeout: 20000,
  });
  return response.data;
}
