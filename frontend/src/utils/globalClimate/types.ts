/** 全球气候 / 历史台风 / 本地数据 —— 与后端契约一一对应
 *  (docs/global-climate-and-typhoon-history-design.md)。共享文件，子代理只 import 不修改。 */

// ── 本地数据 ─────────────────────────────────────────────
export type DatasetState = "absent" | "ready" | "downloading" | "building" | "error";

export type DatasetGroup = "typhoon" | "climate" | "biology" | "space" | "base" | "region" | "online";

/**
 * "file"   = 可下载到本地的数据集（下载后面板/图层优先读本地副本）；
 * "online" = 需要密钥的在线底图资源，只有来源与密钥依赖，**不下载**——
 *            瓦片是按需逐块取的，不存在"整份下载"。
 */
export type DatasetKind = "file" | "online";

export interface LocalDataset {
  id: string;
  name: string;
  group: DatasetGroup;
  kind: DatasetKind;
  /** kind="online" 时对应的信源密钥 id（见密钥面板），用于显示密钥配置状态 */
  key_source: string | null;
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
  // ── 区域数据集特有（group="region" 时后端回填）──────────────────────────────
  /** 选区 [w,s,e,n]；非区域数据集为 null */
  bbox?: number[] | null;
  /** 地名搜索定位选区时的名称，仅用于展示 */
  place?: string | null;
  data_type?: "admin" | "admin_tdt" | "roads" | "elevation" | null;
  /** 派生数据（按选区从上游算出来），没有单一上游版本可比 */
  derived?: boolean;
  /** update_available 为 null 时的原因说明，直接展示给用户，不要吞掉 */
  update_reason?: string | null;
  /** 区域数据集的完整性提示：降级为主干道、部分分块失败、总量截断等（有则必须如实展示） */
  warning?: string | null;
}

export interface DatasetProgress {
  id: string;
  state: DatasetState;
  /** "fetch" 是区域数据集取数阶段（Overpass/Open-Meteo 一次请求拿全，没有字节进度） */
  phase: "download" | "build" | "fetch" | null;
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
