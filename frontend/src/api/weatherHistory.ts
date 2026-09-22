/** 点位历史气象参考 API client（见 docs/point-weather-history-design.md）。 */

import apiClient from "./client";
import type { YearSeries } from "../utils/globalClimate/analysis";

export interface WeatherHistoryMetric {
  unit: string;
  name_zh: string;
  years: YearSeries[];
}

export interface WeatherHistoryResponse {
  lat: number;
  lon: number;
  generated_at: string;
  baseline_from: number;
  baseline_to: number;
  current_year: number;
  metrics: {
    temp_max: WeatherHistoryMetric;
    temp_min: WeatherHistoryMetric;
    precipitation: WeatherHistoryMetric;
    humidity: WeatherHistoryMetric;
    wind: WeatherHistoryMetric;
  };
  source_name: string;
  source_url: string | null;
  note: string | null;
}

/** GET /weather/point-history；extraYears 逗号拼接传给后端，最多 4 个。 */
export async function fetchPointWeatherHistory(
  lat: number,
  lon: number,
  extraYears?: number[]
): Promise<WeatherHistoryResponse> {
  const params: Record<string, unknown> = { lat, lon };
  if (extraYears && extraYears.length > 0) params.extra_years = extraYears.join(",");
  const response = await apiClient.get<WeatherHistoryResponse>("/weather/point-history", { params });
  return response.data;
}
