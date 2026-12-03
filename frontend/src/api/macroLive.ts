import apiClient from "./client";

export interface MacroLiveCount {
  label_id?: string; unit_id?: string; source_id?: string; coverage_id?: string; method_id?: string;
  id: string;
  label: string;
  unit: string;
  group: "second" | "minute";
  source: string;
  coverage: string;
  method: string;
  status: "ok" | "failed" | "unconfigured";
  value: number | null;
  airborne?: number | null;
  on_ground?: number | null;
  by_type?: Record<string, number>;
  observed_at?: number | null;
  note?: string | null;
}

/** 日级以内指标（金融市场/能源/网络），带日变化与迷你趋势。 */
export interface MacroLiveDaily {
  label_id?: string; unit_id?: string; source_id?: string;
  id: string;
  label: string;
  unit: string;
  source: string;
  value: number | null;
  change_pct: number | null;
  date: string | null;
  status: "ok" | "failed" | "unconfigured";
  mini_history: { date: string; value: number | null }[];
}

export interface MacroLiveResponse {
  note_id?: string;
  generated_at: number;
  scope: "global" | "bbox";
  bbox: number[] | null;
  counts: MacroLiveCount[];
  daily: MacroLiveDaily[];
  note: string;
}

export const fetchMacroLive = (bbox?: [number, number, number, number], signal?: AbortSignal) =>
  apiClient.get<MacroLiveResponse>("/macro/live", {
    params: { bbox: bbox ? bbox.join(",") : undefined },
    signal,
    timeout: 45000,
  }).then(r => r.data);

/** 情报流单条事件。 */
export interface MacroLiveFeedItem {
  source_name_id?: string; title_id?: string; title_params?: Record<string, string>; detail_id?: string | null; detail_params?: Record<string, string>; severity_id?: string | null;
  id: string;
  category: string;
  source: string;
  source_name: string;
  title: string;
  url: string | null;
  time: string | null;
  time_ts: number | null;
  detail: string | null;
  lat: number | null;
  lon: number | null;
  severity: string | null;
}

export interface MacroLiveFeedCategory {
  label_id?: string;
  id: string;
  label: string;
  count: number;
}

export type MacroLiveFeedSourceStatus = "ok" | "empty" | "failed" | "throttled" | "unconfigured";

export interface MacroLiveFeedSource {
  name_id?: string;
  id: string;
  name: string;
  status: MacroLiveFeedSourceStatus;
  count: number;
}

export interface MacroLiveFeedResponse {
  note_id?: string;
  generated_at: number;
  window_hours: number;
  items: MacroLiveFeedItem[];
  total: number;
  categories: MacroLiveFeedCategory[];
  sources: MacroLiveFeedSource[];
  note: string;
}

export const fetchMacroLiveFeed = (
  opts: { hours?: number; categories?: string[]; limit?: number } = {},
  signal?: AbortSignal,
) =>
  apiClient.get<MacroLiveFeedResponse>("/macro/live/feed", {
    params: {
      hours: opts.hours,
      categories: opts.categories?.length ? opts.categories.join(",") : undefined,
      limit: opts.limit,
    },
    signal,
    timeout: 45000,
  }).then(r => r.data);
