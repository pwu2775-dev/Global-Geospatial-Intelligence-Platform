/** Core type definitions for GGIP frontend. */

// ---- Map Types ----

export interface MapLayer {
  id: string;
  name: string;
  description?: string;
  type: "raster" | "vector" | "geojson" | "heatmap" | "particles";
  url?: string;
  style_url?: string;
  attribution?: string;
  min_zoom?: number;
  max_zoom?: number;
  refresh_interval?: number;
  enabled_by_default: boolean;
  unit?: string;
}

export interface Basemap {
  id: string;
  name: string;
  type: "raster" | "vector";
  url?: string;
  style_url?: string;
  attribution: string;
  min_zoom?: number;
  max_zoom?: number;
}

export interface MapLayersResponse {
  basemaps: Basemap[];
  overlays: MapLayer[];
}

export interface MapStyle {
  name: string;
  style_url?: string;
  tiles?: string[];
}

export interface MapStylesResponse {
  default: string;
  styles: Record<string, MapStyle>;
}

// ---- Aircraft Types ----

export interface AircraftPosition {
  receiver_id?: string;
  receiver_name?: string;
  rssi?: number | null;
  position_age?: number;
  message_age?: number;
  geometric_altitude?: number | null;
  altitude_reference?: "barometric" | "ellipsoid" | "unknown";
  message_type?: string;
  local_demo?: boolean;
  icao24: string;
  callsign: string | null;
  origin_country: string | null;
  longitude: number;
  latitude: number;
  altitude: number | null;
  velocity: number | null;
  heading: number | null;
  vertical_rate: number | null;
  on_ground: boolean;
  squawk: string | null;
  time_position: number | null;
  last_contact: string | null;
  source: string;
}

export interface AircraftStats {
  total_online: number;
  by_country: Record<string, number>;
  avg_altitude: number;
  max_altitude: number;
  updated_at: string;
}

export interface AircraftTrack {
  icao24: string;
  callsign: string | null;
  coordinates: number[][];
  start_time: string;
  end_time: string;
  num_points: number;
}

// ---- Weather Types ----

export interface CurrentWeather {
  latitude: number;
  longitude: number;
  city_name: string | null;
  country_code: string | null;
  temperature_2m: number | null;
  apparent_temperature: number | null;
  relative_humidity_2m: number | null;
  precipitation: number | null;
  rain: number | null;
  snowfall: number | null;
  pressure_msl: number | null;
  cloud_cover: number | null;
  wind_speed_10m: number | null;
  wind_direction_10m: number | null;
  wind_gusts_10m: number | null;
  weather_code: number | null;
  observation_time: string;
  source: string;
}

export interface WeatherLayerInfo {
  id: string;
  name: string;
  description: string;
  unit: string;
  colormap: string;
  min_value: number;
  max_value: number;
}

// ---- Ship (AIS) Types ----

export interface ShipPosition {
  source?: string;
  receiver_id?: string;
  receiver_name?: string;
  position_age?: number;
  local_demo?: boolean;
  imo?: number | null;
  callsign?: string | null;
  destination?: string | null;
  draught?: number | null;
  length?: number | null;
  width?: number | null;
  nav_status?: number | null;
  mmsi: number;
  name: string;
  latitude: number;
  longitude: number;
  sog: number | null;        // speed over ground (knots)
  cog: number | null;        // course over ground (deg)
  heading: number | null;
  ship_type: number | null;
  type_name: string;
  ts: number;
}

export interface ShipStats {
  total: number;
  by_type: Record<string, number>;
  connected: boolean;
  updated_at: number;
}

export interface ShipDetail extends ShipPosition {
  imo: number | null;
  callsign: string | null;
  destination: string | null;
  length: number | null;
  width: number | null;
  draught: number | null;
  eta: string | null;
  nav_status: number | null;
}

export interface AircraftMeta {
  icao24: string;
  registration: string | null;
  manufacturer: string | null;
  model: string | null;
  operator: string | null;
  owner: string | null;
  type_code: string | null;
}

export interface Cyclone {
  id: string;
  name: string;
  alert: string | null;
  status: string | null;
  lat: number | null;
  lon: number | null;
  windspeed: number | null;
  maxwind: number;
  category: string;
  catname: string;
  color: string;
  profile: number[];
  // 以下为 ArcGIS 主源才有的扩充信息（GDACS 回退时缺失）
  basin?: string | null;
  basin_zh?: string | null;
  storm_num?: number | null;
  pressure_hpa?: number | null;
  first_seen?: string | null;
  last_seen?: string | null;
  age_days?: number | null;
  obs_points?: number;
  distance_km?: number | null;
  move?: { dir_deg: number; dir_zh: string; speed_kmh: number; source: "derived" } | null;
  change_24h_kmh?: number | null;
  rapid_intensification?: boolean;
  peak_observed?: { wind_kmh: number; time: string | null } | null;
  peak_forecast?: { wind_kmh: number; tau: number; time: string | null } | null;
  advisory_time?: string | null;
  forecast_hours?: number | null;
  forecast?: { tau: number; time: string | null; lat: number; lon: number; wind_kmh: number | null; category: string; catname: string }[];
}

export interface SatelliteInfo {
  name: string;
  norad: string;
  group: string;
  groupName: string;
  lat: number;
  lon: number;
  altKm: number;
  speedKms: number;
  periodMin: number;
  inclination: number;
}

// 选中实体（右侧详情面板驱动）
export type Selected =
  | { kind: "aircraft"; props: Record<string, unknown> }
  | { kind: "ship"; mmsi: number; local?: boolean }
  | { kind: "weather"; lat: number; lon: number }
  | { kind: "cyclone"; name: string }
  | { kind: "satellite"; norad: string; name: string }
  | { kind: "airport"; props: Record<string, unknown> }
  | { kind: "port"; props: Record<string, unknown> }
  | { kind: "broadcast"; lat: number; lon: number; place?: string }
  | { kind: "hfsdr"; props: Record<string, unknown> }
  | { kind: "location"; lat: number; lon: number }
  | null;

// ---- Broadcast (radio / TV) ----

export interface RadioStation {
  uuid: string;
  name: string;
  url: string;
  homepage?: string | null;
  favicon?: string | null;
  country?: string | null;
  countrycode?: string | null;
  state?: string | null;
  language?: string | null;
  tags?: string | null;
  codec?: string | null;
  bitrate?: number | null;
  votes?: number | null;
  clickcount?: number | null;
  lat?: number | null;
  lon?: number | null;
  needs_resolve?: boolean;
  genre?: string | null;
  listeners?: string | null;
}

export interface TvChannel {
  id: string;
  name: string;
  country?: string | null;
  logo?: string | null;
  categories?: string[];
  url: string;
  restricted?: boolean;
  /** 信源：iptv-org（主）或 free-tv（补充源） */
  source?: string | null;
}

export interface TvCountry {
  code: string;
  name: string;
  flag?: string | null;
  count: number;
}

export interface ForecastResponse {
  latitude: number;
  longitude: number;
  city_name: string | null;
  /** hourly.time 为该地点本地墙钟（timezone=auto），utc_offset_seconds 为其 UTC 偏移秒数 */
  hourly: Array<Record<string, unknown>>;
  daily: Array<Record<string, unknown>>;
  utc_offset_seconds?: number | null;
  generated_at: string;
}

// ---- Place Types ----

export interface PlaceSearchResult {
  display_name: string;
  lat: number;
  lon: number;
  category: string | null;
  place_type: string | null;
  importance: number | null;
  /** [min_lat, max_lat, min_lon, max_lon]，仅部分结果（国家/城市等区域）提供。 */
  bbox: [number, number, number, number] | null;
  /** Nominatim extratags 中的灾害语义；有值时搜索会自动展开 OSM 灾害范围。 */
  is_disaster: boolean;
  hazard_tags: Record<string, string> | null;
  /** 多源聚合搜索结果来源：nominatim / photon / geonames / opencage。仅 search-all 返回。 */
  source?: string;
  /** 历史检索（OpenHistoricalMap）：要素有效期，如 "0330 – 1929"。 */
  period?: string | null;
}

/** 多源聚合搜索里的单条结果（后端 '/places/search-all' 返回的形状）。 */
export interface SearchAllResult {
  source: string;
  display_name: string;
  latitude: number;
  longitude: number;
  category: string | null;
  place_type: string | null;
  importance: number | null;
  bbox: [number, number, number, number] | null;
  country_code: string | null;
  /** 仅 Nominatim 源提供（OSM extratags 灾害语义），其他源恒为 null。 */
  hazard_tags: Record<string, string> | null;
}

export interface SearchSourceStatus {
  id: string;
  name: string;
  /** ok / empty / disabled / failed — 失败与「0 结果」是不同状态，绝不混写。 */
  status: "ok" | "empty" | "disabled" | "failed";
  count: number;
}

export interface SearchAllResponse {
  results: SearchAllResult[];
  sources: SearchSourceStatus[];
  note: string;
}

export interface Sentinel2Scene {
  id: string;
  captured_at: string;
  cloud_cover: number | null;
  thumbnail_url: string | null;
  geometry: GeoJSON.Geometry;
  attribution: string;
}

export interface Cbers4aScene {
  id: string;
  captured_at: string;
  cloud_cover: number | null;
  thumbnail_url: string | null;
  geometry: GeoJSON.Geometry;
  gsd_m: number | null;
  attribution: string;
}

export interface VantorEvent {
  id: string;
  title: string;
  description: string;
  bbox: [number, number, number, number];
  date_start: string;
  date_end: string;
  acquisition_count: number;
}

export interface VantorAcquisition {
  id: string;
  bbox: [number, number, number, number];
  captured_at: string;
  gsd_m: number | null;
  stac_url: string;
}

export interface TransitFeed {
  id: string;
  name: string | null;
  spec: string | null;
  country: string | null;
}

export interface TransitNetworkMeta {
  feed_id: string;
  route_count?: number;
  stop_count?: number;
  note?: string;
  stops_sampled?: boolean;
  configured: boolean;
}

export interface TransitVehiclesMeta {
  feed_id: string;
  has_realtime?: boolean;
  configured: boolean;
}

export interface TrafficIncident {
  id: string | number | null;
  geometry: GeoJSON.Geometry;
  icon_category: number | null;
  icon_category_zh: string;
  magnitude_of_delay: number | null;
  magnitude_of_delay_zh: string;
  delay_s: number | null;
  description: string | null;
}

export interface ViewshedMeta {
  observer: { lat: number; lon: number; ground_elevation: number | null; eye_elevation: number };
  rays: number;
  samples_per_ray: number;
  radius_km: number;
  observer_height_m: number;
  target_height_m: number;
  count: number;
  source: string;
  note: string;
}

export interface ReverseGeocodeResult {
  display_name: string;
  address: Record<string, string>;
  lat: number;
  lon: number;
}

// ---- WebSocket ----

export interface WSMessage {
  type: "connected" | "pong" | "update";
  channel?: string;
  count?: number;
  cities?: number;
  timestamp?: string;
}
