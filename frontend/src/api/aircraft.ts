/** Aircraft API client. */

import apiClient from "./client";
import type { AircraftPosition, AircraftStats, AircraftTrack, AircraftMeta } from "../types";

export async function fetchLiveAircraft(
  bbox?: string,
  limit = 1000,
  signal?: AbortSignal,
): Promise<AircraftPosition[]> {
  const params: Record<string, string | number> = { limit };
  if (bbox) params.bbox = bbox;
  const response = await apiClient.get<AircraftPosition[]>("/aircraft/live", {
    params,
    timeout: 25000,
    signal,
  });
  return response.data;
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
