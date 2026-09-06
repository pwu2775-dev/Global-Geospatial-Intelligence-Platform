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

export interface ShipReplayBounds {
  available: boolean;
  startTs: number | null;
  endTs: number | null;
}

export interface ShipReplaySnapshotItem {
  mmsi: number;
  lon: number;
  lat: number;
  ts: number;
  heading: number | null;
  cog: number | null;
  sog: number | null;
  name: string;
  type_name: string;
}

/** 历史轨迹回放：船舶时间轴当前可拖拽的范围（取自 AISStream 推流累积的时间采样窗口）。 */
export async function fetchShipReplayBounds(): Promise<ShipReplayBounds> {
  const response = await apiClient.get("/ships/replay/bounds");
  const d = response.data;
  return d.available
    ? { available: true, startTs: d.start_ts, endTs: d.end_ts }
    : { available: false, startTs: null, endTs: null };
}

/** 历史轨迹回放：某一历史时刻全部船舶的位置快照。 */
export async function fetchShipReplaySnapshot(at: number, signal?: AbortSignal): Promise<ShipReplaySnapshotItem[]> {
  const response = await apiClient.get("/ships/replay/snapshot", { params: { at }, signal });
  return response.data.ships ?? [];
}
