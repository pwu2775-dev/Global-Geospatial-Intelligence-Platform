/** Ship AIS API client. */

import apiClient from "./client";
import type { ShipPosition, ShipStats, ShipDetail } from "../types";

export interface LiveShipsResponse {
  ships: ShipPosition[];
  count: number;
  /** bbox 内命中数（截断前），可能大于 count——用于向用户披露密集海域被截断。 */
  matched: number;
  truncated: boolean;
  connected: boolean;
}

export async function fetchLiveShips(
  bbox?: string, limit = 3000, signal?: AbortSignal,
): Promise<LiveShipsResponse> {
  const params: Record<string, string | number> = { limit };
  if (bbox) params.bbox = bbox;
  const response = await apiClient.get<LiveShipsResponse>("/ships/live", { params, signal });
  return response.data;
}

export async function fetchShipStats(): Promise<ShipStats> {
  const response = await apiClient.get<ShipStats>("/ships/stats");
  return response.data;
}

export async function fetchShipDetail(mmsi: number, signal?: AbortSignal): Promise<ShipDetail> {
  const response = await apiClient.get<ShipDetail>(`/ships/${mmsi}`, { signal });
  return response.data;
}

export async function fetchShipTrack(mmsi: number): Promise<number[][]> {
  const response = await apiClient.get<{ coordinates: number[][] }>(`/ships/${mmsi}/track`);
  return response.data.coordinates;
}
