/** 模式探空预报 API client（GET /weather/sounding）—— Skew-T log-P 图数据源。 */

import apiClient from "./client";

export interface SoundingSurface {
  pressure_hpa: number | null;
  height_m: number | null;
  temp_c: number | null;
  dewpoint_c: number | null;
  wind_speed_kmh: number | null;
  wind_dir_deg: number | null;
}

export interface SoundingLevel {
  pressure_hpa: number;
  height_m: number;
  temp_c: number;
  dewpoint_c: number | null;
  wind_speed_kmh: number | null;
  wind_dir_deg: number | null;
}

export interface SoundingResponse {
  lat: number;
  lon: number;
  generated_at: string;
  valid_time: string | null;
  surface: SoundingSurface | null;
  levels: SoundingLevel[];
  source_name: string;
  source_url: string | null;
  note: string | null;
}

export async function fetchSounding(lat: number, lon: number): Promise<SoundingResponse> {
  const response = await apiClient.get<SoundingResponse>("/weather/sounding", { params: { lat, lon } });
  return response.data;
}
