/** 官方气象预警 API：GET /weather/alerts。Open-Meteo 不提供预警。 */

import apiClient from "./client";

export interface WeatherAlert {
  id: string;
  source: string;
  source_name: string;
  sender: string | null;
  event: string | null;
  headline: string;
  severity: string | null;
  urgency: string | null;
  certainty: string | null;
  color: string | null;
  message_type: string | null;
  issued_at: string | null;
  effective_at: string | null;
  onset_at: string | null;
  expire_at: string | null;
  description: string | null;
  instruction: string | null;
  criteria: string | null;
  tags: string[];
  attribution: string;
}

export interface WeatherAlertSource {
  id: string;
  name: string;
  status: "ok" | "missing_key" | "error";
  note: string;
}

export interface WeatherAlertsResponse {
  lat: number;
  lon: number;
  generated_at: string;
  cache_ttl_s: number;
  alerts: WeatherAlert[];
  sources: WeatherAlertSource[];
  ok_count: number;
  notes: string[];
}

export async function fetchWeatherAlerts(
  lat: number,
  lon: number,
  signal?: AbortSignal,
): Promise<WeatherAlertsResponse> {
  const response = await apiClient.get<WeatherAlertsResponse>("/weather/alerts", {
    params: { lat, lon },
    signal,
    timeout: 20000,
  });
  return response.data;
}
