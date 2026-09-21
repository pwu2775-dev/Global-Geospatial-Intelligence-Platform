/** 全球气候 / 历史台风 / 本地数据 —— 与后端契约一一对应
 *  (docs/global-climate-and-typhoon-history-design.md)。共享文件，子代理只 import 不修改。 */

// ── 本地数据 ─────────────────────────────────────────────
export type DatasetState = "absent" | "ready" | "downloading" | "building" | "error";

export interface LocalDataset {
  id: string;
  name: string;
  group: "typhoon" | "climate";
  description: string;
  source_name: string;
  source_url: string;
  license_note: string;
  exists: boolean;
  size_bytes: number | null;
  fetched_at: string | null;
  records: number | null;
  update_available: boolean | null; // null = 未检查或无法判断，不要当成 false
  last_checked_at: string | null;
  state: DatasetState;
  approx_download_mb: number;
}

export interface DatasetProgress {
  id: string;
  state: DatasetState;
  phase: "download" | "build" | null;
  bytes_done: number;
  bytes_total: number | null;
  fraction: number | null;
  message: string | null;
  error: string | null;
}

export interface UpdateCheck {
  id: string;
  update_available: boolean | null;
  reason: string;
  checked_at: string;
}

// ── 历史台风 ─────────────────────────────────────────────
export interface HistoryStatus {
  available: boolean;
  storms: number;
  points: number;
  from_year: number | null;
  to_year: number | null;
  built_at: string | null;
}

export interface StormSummary {
  sid: string;
  name: string | null;
  season: number;
  basin: string;
  subbasin: string | null;
  start_time: string;
  end_time: string;
  max_wind_kt: number | null;
  min_pres_mb: number | null;
  max_sshs: number | null;
  category: string;
  catname: string;
  color: string;
  landfall: boolean;
}

export interface StormPoint {
  t: string;
  lat: number;
  lon: number;
  wind_kt: number | null;
  pres_mb: number | null;
  sshs: number | null;
  category: string;
  color: string;
  nature: string | null;
  dist2land_km: number | null;
}

export interface StormDetail extends StormSummary {
  points: StormPoint[];
  track: GeoJSON.FeatureCollection;
}

export interface HistorySearchParams {
  q?: string;
  year_from?: number;
  year_to?: number;
  basin?: string;
  min_wind_kt?: number;
  min_sshs?: number;
  sort?: "intensity" | "recent" | "name";
  limit?: number;
  offset?: number;
}

export interface HistorySeasons {
  years: number[];
  basins: { code: string; name_zh: string; count: number }[];
}

// ── 全球气候 ─────────────────────────────────────────────
export type IndicatorGroup = "ghg" | "temperature" | "ocean" | "cryosphere" | "emissions";

export interface Indicator {
  id: string;
  name_zh: string;
  unit: string;
  group: IndicatorGroup;
  available: boolean;
  latest_value: number | null;
  latest_label: string | null;
  change_label: string | null;
  spark: number[];
  source_name: string;
  source_url: string;
  fetched_at: string | null;
  note: string | null;
}

export interface ClimateGap { id: string; name: string; reason: string }

export interface ClimateOverview {
  generated_at: string;
  indicators: Indicator[];
  gaps: ClimateGap[];
}

export interface ClimateSeries {
  id: string;
  name_zh: string;
  unit: string;
  source_name: string;
  source_url: string;
  fetched_at: string | null;
  kind: "monthly" | "annual" | "daily_by_year";
  points?: { t: string; v: number | null }[];
  years?: { year: number; values: (number | null)[] }[];
  note: string | null;
}

export interface EmissionsTop {
  year: number;
  items: { country: string; iso_code: string; co2_mt: number; co2_per_capita: number | null }[];
}

export interface AirQualityCity {
  name: string;
  name_zh: string;
  country: string;
  lat: number;
  lon: number;
  pm2_5: number | null;
  us_aqi: number | null;
  level: string;
  color: string;
  time: string;
}

export interface AirQualityResponse {
  generated_at: string;
  source: string;
  cities: AirQualityCity[];
}
