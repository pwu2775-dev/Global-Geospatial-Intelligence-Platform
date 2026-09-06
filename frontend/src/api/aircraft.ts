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

export interface ReplayBounds {
  available: boolean;
  startTs: number | null;
  endTs: number | null;
}

export interface ReplaySnapshotItem {
  icao24: string;
  lon: number;
  lat: number;
  altitude: number | null;
  heading: number | null;
  callsign: string | null;
  velocity: number | null;
  ts: number;
}

/** 历史轨迹回放：时间轴当前可拖拽的范围（取自后端内存录制器实际持有的窗口）。 */
export async function fetchReplayBounds(): Promise<ReplayBounds> {
  const response = await apiClient.get("/aircraft/replay/bounds");
  const d = response.data;
  return d.available
    ? { available: true, startTs: d.start_ts, endTs: d.end_ts }
    : { available: false, startTs: null, endTs: null };
}

/** 历史轨迹回放：某一历史时刻全部航班的位置快照。 */
export async function fetchReplaySnapshot(at: number, signal?: AbortSignal): Promise<ReplaySnapshotItem[]> {
  const response = await apiClient.get("/aircraft/replay/snapshot", { params: { at }, signal });
  return response.data.aircraft ?? [];
}

export async function fetchAircraftStats(): Promise<AircraftStats> {
  const response = await apiClient.get<AircraftStats>("/aircraft/stats");
  return response.data;
}

export async function fetchAircraftMeta(icao24: string, signal?: AbortSignal): Promise<AircraftMeta> {
  const response = await apiClient.get<AircraftMeta>(`/aircraft/${icao24}/metadata`, { signal });
  return response.data;
}
