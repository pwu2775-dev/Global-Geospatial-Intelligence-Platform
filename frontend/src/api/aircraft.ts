/** Aircraft API client. */

import apiClient from "./client";
import type { AircraftPosition, AircraftStats, AircraftTrack, AircraftMeta } from "../types";

export interface LiveAircraftResult {
  aircraft: AircraftPosition[];
  /** bbox 内命中数（截断前）；后端未返回该头时为 null（如无 bbox 的全球查询）。 */
  matched: number | null;
  truncated: boolean;
}

export async function fetchLiveAircraft(
  bbox?: string,
  limit = 1000,
  signal?: AbortSignal,
): Promise<LiveAircraftResult> {
  const params: Record<string, string | number> = { limit };
  if (bbox) params.bbox = bbox;
  const response = await apiClient.get<AircraftPosition[]>("/aircraft/live", {
    params,
    timeout: 25000,
    signal,
  });
  // 密集空域截断披露：后端用响应头传递（避免改动 body 形状），见 aircraft.py。
  const matchedHeader = response.headers["x-total-matched"];
  return {
    aircraft: response.data,
    matched: matchedHeader != null ? Number(matchedHeader) : null,
    truncated: response.headers["x-truncated"] === "true",
  };
}

export async function fetchAircraftDetail(
  icao24: string
): Promise<AircraftPosition> {
  const response = await apiClient.get<AircraftPosition>(
    `/aircraft/${icao24}`
  );
  return response.data;
}

export async function fetchAircraftTrack(
  icao24: string
): Promise<AircraftTrack> {
  const response = await apiClient.get<AircraftTrack>(
    `/aircraft/${icao24}/track`
  );
  return response.data;
}

export async function fetchAircraftStats(): Promise<AircraftStats> {
  const response = await apiClient.get<AircraftStats>("/aircraft/stats");
  return response.data;
}

export async function fetchAircraftMeta(icao24: string, signal?: AbortSignal): Promise<AircraftMeta> {
  const response = await apiClient.get<AircraftMeta>(`/aircraft/${icao24}/metadata`, { signal });
  return response.data;
}
