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

// ── NOAA/NWS AWC 航空气象（免密钥）────────────────────────────────────────────
//
// 数据为上游实测：METAR 的 observation_time 是**观测时刻**，不是请求时刻；
// 上游把缺失的飞行类别写成字面量 "null"，前端一律经 utils/aviationWeather 收敛，
// 不得回退成 VFR。

export interface AwcMeta {
  fetched_at?: number;
  stale?: boolean;
  count?: number;
  expired?: number;
  dropped?: number;
  auto_closed?: number;
}

export interface MetarCloud {
  cover: string | null;
  base_ft: number | null;
}

export interface MetarStation {
  station: string;
  flight_category: string | null;
  observed_at: string | null;
  temp_c: number | null;
  dewp_c: number | null;
  wind_dir: number | null;
  wind_kt: number | null;
  gust_kt: number | null;
  visibility: string | null;
  qnh_hpa: number | null;
  lat: number;
  lon: number;
  elev_m: number | null;
  raw: string;
  wx?: string;
  clouds?: MetarCloud[];
  metar_type?: string;
}

interface MetarResponse {
  stations: MetarStation[];
  meta: AwcMeta;
  attribution: string;
}

interface TafRecord {
  station: string;
  /** TAF 原文（或上游的 raw_text 回退）。 */
  raw: string | null;
  /** 上游返回的整条原始记录，仅供排查，不是字符串。 */
  raw_taf?: Record<string, unknown> | null;
}

interface TafResponse {
  tafs: TafRecord[];
  meta: AwcMeta;
  attribution: string;
}

export interface SigmetProperties {
  hazard: string;
  hazard_zh: string;
  qualifier: string | null;
  fir: string | null;
  fir_name: string | null;
  series: string | null;
  valid_from: number | null;
  valid_to: number | null;
  base_ft: number | null;
  top_ft: number | null;
  raw: string | null;
}

export interface HazardCount {
  hazard: string;
  hazard_zh: string;
  count: number;
}

export interface LowVisibilityAirport {
  station: string;
  flight_category: string;
  lat: number;
  lon: number;
  visibility: string | null;
  observed_at: string | null;
  raw: string;
}

export interface AviationSummary {
  total_stations: number;
  by_category: Record<string, number>;
  uncategorized: number;
  hazards: HazardCount[];
  low_visibility_airports: LowVisibilityAirport[];
  sigmets: { count: number; expired: number; dropped: number; auto_closed?: number };
  /** SIGMET 取数失败时的原因；有值时 sigmets 计数为 0 但**不代表没有危险区**。 */
  sigmets_error?: string;
  meta: AwcMeta;
  attribution: string;
}

/** 单个机场的实测气象；上游无该站 METAR 时返回 null（不是"天气良好"）。 */
export async function fetchAirportWeather(icao: string, signal?: AbortSignal): Promise<MetarStation | null> {
  const r = await apiClient.get<MetarResponse>("/aviation/metar", {
    params: { ids: icao }, signal, timeout: 30000,
  });
  return r.data.stations?.[0] ?? null;
}

/** 单个机场的 TAF 原文；无数据时返回 null。 */
export async function fetchAirportTaf(icao: string, signal?: AbortSignal): Promise<string | null> {
  const r = await apiClient.get<TafResponse>("/aviation/taf", {
    params: { ids: icao }, signal, timeout: 30000,
  });
  const rec = r.data.tafs?.[0];
  // raw 才是 TAF 原文；raw_taf 是上游整条原始记录，只作排查用，不参与回退
  return rec ? (rec.raw ?? null) : null;
}

export async function fetchAviationSummary(signal?: AbortSignal): Promise<AviationSummary> {
  return (await apiClient.get<AviationSummary>("/aviation/summary", { signal, timeout: 40000 })).data;
}
