/** 航空页的数据接口：全球航班通行量、机场检索、事故记录。 */

import apiClient from "./client";

export interface GlobalTraffic {
  total: number; airborne: number; on_ground: number; unpositioned: number;
  by_country: { name: string; count: number }[];
  by_region: { name: string; count: number }[];
  by_altitude: { label: string; count: number }[];
  avg_speed_kmh: number | null;
  updated: number; stale: boolean; attribution: string;
  history: { t: number; airborne: number; total: number }[];
}

export interface AirportHit {
  ident: string; name: string; iata: string | null; city: string | null; country: string | null;
  type: string | null; rank: number; elev_ft: number | null; sched: boolean; nrwy: number;
  lon: number; lat: number;
}

export type AccidentKind = "aviation" | "maritime";

export interface AccidentProps {
  qid: string; name: string; date: string | null; year: number | null;
  deaths: number | null; kind: AccidentKind; url: string;
}
export interface AccidentFeature { type: "Feature"; geometry: { type: "Point"; coordinates: [number, number] }; properties: AccidentProps }
export interface AccidentCollection { features: AccidentFeature[]; stale?: boolean; attribution?: string; count?: number }

export async function fetchGlobalTraffic(): Promise<GlobalTraffic> {
  return (await apiClient.get<GlobalTraffic>("/aviation/global-traffic", { timeout: 40000 })).data;
}

export async function searchAirports(q: string, signal?: AbortSignal): Promise<AirportHit[]> {
  const r = await apiClient.get<{ results: AirportHit[] }>("/aviation/airports/search", { params: { q, limit: 20 }, signal });
  return r.data.results;
}

export async function fetchAccidents(kind: AccidentKind): Promise<AccidentCollection> {
  return (await apiClient.get<AccidentCollection>(`/osint/accidents/${kind}`, { timeout: 60000 })).data;
}
