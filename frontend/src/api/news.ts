import apiClient from "./client";

/** 实时新闻条目：后端只保存标题、链接、发布时间、来源与 ≤280 字摘要，不抓正文。 */
export interface NewsItem {
  id: string;
  source_id: string;
  source_name: string;
  tier: number;
  state_affiliated: boolean;
  category: string | null;
  region: string | null;
  lang: string | null;
  group?: string;
  title: string;
  url: string;
  summary: string | null;
  time: string | null;
  time_ts: number | null;
  countries: string[];
  cluster_size: number;
  cluster_best_tier?: number;
}

export interface NewsSourceStatus {
  id: string;
  name: string | null;
  status: "ok" | "empty" | "failed" | "throttled";
  count: number;
  tier?: number;
  lang?: string;
  group?: string;
  state_affiliated?: boolean;
}

export interface NewsFeedResponse {
  generated_at: number;
  window_hours: number;
  items: NewsItem[];
  total: number;
  sources: NewsSourceStatus[];
  note_id: string;
}

export interface NewsHealth {
  status: string;
  count: number;
  ts: number;
}

/** 信源目录条目（/news/sources）：显示名是出版方专有名词，条款只给稳定 id。 */
export interface NewsCatalogSource {
  id: string;
  name: string | null;
  name_zh: string | null;
  name_ja: string | null;
  url: string | null;
  homepage: string | null;
  lang: string;
  category: string;
  region: string;
  tier: number;
  state_affiliated: boolean;
  group: string;
  terms_note_id: string;
  enabled_default: boolean;
  verified_at: string | null;
  health: NewsHealth | null;
}

export interface NewsSourcesResponse {
  groups: string[];
  tiers: Record<string, string>;
  sources: NewsCatalogSource[];
  note_id: string;
}

export interface NewsParams {
  category?: string;
  region?: string;
  lang?: string;
  tier_max?: number;
  country?: string;
  q?: string;
  hours?: number;
  limit?: number;
  per_source?: number;
  groups?: string;
}

export const fetchNews = (params: NewsParams, signal?: AbortSignal) =>
  apiClient.get<NewsFeedResponse>("/news", { params, signal, timeout: 45_000 }).then(r => r.data);

export const fetchNewsSources = (signal?: AbortSignal) =>
  apiClient.get<NewsSourcesResponse>("/news/sources", { signal, timeout: 20_000 }).then(r => r.data);

export interface NewsCountryFeature {
  type: "Feature";
  geometry: { type: "Point"; coordinates: [number, number] };
  properties: {
    iso2: string;
    iso3: string | null;
    count: number;
    best_tier: number;
    latest_ts: number | null;
    source_count: number;
  };
}

export interface NewsByCountryResponse {
  type: "FeatureCollection";
  features: NewsCountryFeature[];
  meta: { generated_at: number; window_hours: number; total: number; note_id: string };
}

export const fetchNewsByCountry = (params: NewsParams, signal?: AbortSignal) =>
  apiClient.get<NewsByCountryResponse>("/news/by-country", { params, signal, timeout: 45_000 }).then(r => r.data);
