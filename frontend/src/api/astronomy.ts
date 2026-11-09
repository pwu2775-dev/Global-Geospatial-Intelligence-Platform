/** 官方日月事件 API：GET /weather/astronomy（MET Norway Sunrise 3.0，免密钥）。 */

import apiClient from "./client";

export interface CelestialEvent {
  time: string;
  azimuth: number | null;
  elevation: number | null;
  visible: boolean | null;
}

export interface AstroSun {
  sunrise: CelestialEvent | null;
  sunset: CelestialEvent | null;
  solarnoon: CelestialEvent | null;
  solarmidnight: CelestialEvent | null;
}

export interface AstroMoon {
  moonrise: CelestialEvent | null;
  moonset: CelestialEvent | null;
  high_moon: CelestialEvent | null;
  low_moon: CelestialEvent | null;
  phase_deg: number | null;
  phase_name: string | null;
}

export interface AstronomyResponse {
  lat: number;
  lon: number;
  date: string;
  offset: string;
  generated_at: string;
  status: "ok" | "partial" | "error";
  note: string;
  sun: AstroSun | null;
  moon: AstroMoon | null;
  attribution: string;
  license_url: string | null;
  notes: string[];
}

/** 从浏览器本地时区算出 MET Norway 需要的 date 与 +HH:MM 偏移。 */
export function localDateAndOffset(now: Date = new Date()): { date: string; offset: string } {
  const pad = (n: number) => String(n).padStart(2, "0");
  const minutes = -now.getTimezoneOffset();
  const sign = minutes >= 0 ? "+" : "-";
  return {
    date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    offset: `${sign}${pad(Math.floor(Math.abs(minutes) / 60))}:${pad(Math.abs(minutes) % 60)}`,
  };
}

export async function fetchAstronomy(
  lat: number,
  lon: number,
  date: string,
  offset: string,
  signal?: AbortSignal,
): Promise<AstronomyResponse> {
  const response = await apiClient.get<AstronomyResponse>("/weather/astronomy", {
    params: { lat, lon, date, offset },
    signal,
    timeout: 20000,
  });
  return response.data;
}
