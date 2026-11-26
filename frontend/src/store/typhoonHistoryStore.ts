/** 历史台风检索 store。数据来自 /typhoons/history/*(IBTrACS 本地库)。
 *  - search()/loadMore() 用递增序号丢弃过期响应；searchDebounced() 在 store 内做 300ms 防抖(供关键字输入)。
 *  - 库缺失(HTTP 409 + code:"local_data_missing" 或 status.available=false)置 missing=true，之后不再请求 search。 */

import { create } from "zustand";
import apiClient from "../api/client";
import type { HistorySearchParams, HistorySeasons, HistoryStatus, StormDetail, StormSummary } from "../utils/globalClimate/types";
import { textOf } from "../i18n/catalog";
import { currentLanguage } from "../i18n/store";
import { HISTORICAL_TYPHOON_UI } from "../i18n/catalogs/historicalTyphoonUi";

export const PAGE_SIZE = 50;
export const DEBOUNCE_MS = 300;

export type HistoryQuery = Omit<HistorySearchParams, "limit" | "offset">;

interface State {
  status: HistoryStatus | null;
  seasons: HistorySeasons | null;
  query: HistoryQuery;
  results: StormSummary[];
  total: number;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  /** 本地库缺失：界面引导去「本地数据」下载，不再请求 search */
  missing: boolean;
  selected: StormDetail | null;
  detailLoading: boolean;
  detailError: string | null;
  /** 强度曲线悬停的路径点下标，地图据此高亮 */
  hoverIndex: number | null;

  loadStatus: () => Promise<void>;
  loadSeasons: () => Promise<void>;
  setQuery: (patch: Partial<HistoryQuery>) => void;
  search: () => Promise<void>;
  searchDebounced: (delayMs?: number) => void;
  loadMore: () => Promise<void>;
  selectStorm: (sid: string) => Promise<void>;
  clearSelection: () => void;
  setHoverIndex: (i: number | null) => void;
  reset: () => void;
}

let searchSeq = 0;
let detailSeq = 0;
let timer: ReturnType<typeof setTimeout> | null = null;

function isMissing(e: any): boolean {
  if (e?.response?.status !== 409) return false;
  const d = e.response.data;
  return d?.code === "local_data_missing" || d?.detail?.code === "local_data_missing";
}
function errText(e: any): string {
  const d = e?.response?.data?.detail;
  if (typeof d === "string") return d;
  if (d && typeof d.detail === "string") return d.detail;
  return e?.message || textOf(currentLanguage(), HISTORICAL_TYPHOON_UI.reqFailed, "historicalTyphoon", "reqFailed");
}
function clean(q: HistoryQuery): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== null && v !== "") out[k] = v as string | number;
  return out;
}

const initial = {
  status: null, seasons: null, query: { sort: "intensity" } as HistoryQuery,
  results: [], total: 0, loading: false, loadingMore: false, error: null, missing: false,
  selected: null, detailLoading: false, detailError: null, hoverIndex: null,
};

export const useTyphoonHistoryStore = create<State>((set, get) => ({
  ...initial,

  loadStatus: async () => {
    try {
      const r = await apiClient.get<HistoryStatus>("/typhoons/history/status");
      set({ status: r.data, missing: !r.data.available });
    } catch (e: any) {
      if (isMissing(e)) set({ missing: true });
      else set({ error: errText(e) });
    }
  },

  loadSeasons: async () => {
    try {
      const r = await apiClient.get<HistorySeasons>("/typhoons/history/seasons");
      set({ seasons: r.data });
    } catch (e: any) {
      if (isMissing(e)) set({ missing: true });
      // 筛选器数据取不到不影响检索本身，静默
    }
  },

  setQuery: (patch) => set((s) => ({ query: { ...s.query, ...patch } })),

  search: async () => {
    if (get().missing) return;
    if (timer) { clearTimeout(timer); timer = null; }
    const seq = ++searchSeq;
    set({ loading: true, loadingMore: false, error: null });
    try {
      const r = await apiClient.get<{ total: number; items: StormSummary[] }>("/typhoons/history/search", {
        params: { ...clean(get().query), limit: PAGE_SIZE, offset: 0 },
      });
      if (seq !== searchSeq) return;
      set({ results: r.data.items, total: r.data.total, loading: false });
    } catch (e: any) {
      if (seq !== searchSeq) return;
      if (isMissing(e)) set({ missing: true, loading: false, results: [], total: 0 });
      else set({ loading: false, error: errText(e) });
    }
  },

  searchDebounced: (delayMs = DEBOUNCE_MS) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; void get().search(); }, delayMs);
  },

  loadMore: async () => {
    const s = get();
    if (s.missing || s.loading || s.loadingMore || s.results.length >= s.total) return;
    const seq = ++searchSeq;
    set({ loadingMore: true, error: null });
    try {
      const r = await apiClient.get<{ total: number; items: StormSummary[] }>("/typhoons/history/search", {
        params: { ...clean(s.query), limit: PAGE_SIZE, offset: s.results.length },
      });
      if (seq !== searchSeq) return;
      set((st) => ({ results: [...st.results, ...r.data.items], total: r.data.total, loadingMore: false }));
    } catch (e: any) {
      if (seq !== searchSeq) return;
      if (isMissing(e)) set({ missing: true, loadingMore: false });
      else set({ loadingMore: false, error: errText(e) });
    }
  },

  selectStorm: async (sid) => {
    const seq = ++detailSeq;
    set({ detailLoading: true, detailError: null, hoverIndex: null });
    try {
      const r = await apiClient.get<StormDetail>(`/typhoons/history/${encodeURIComponent(sid)}`);
      if (seq !== detailSeq) return;
      set({ selected: r.data, detailLoading: false });
    } catch (e: any) {
      if (seq !== detailSeq) return;
      if (isMissing(e)) set({ missing: true, detailLoading: false });
      else set({ detailLoading: false, detailError: errText(e) });
    }
  },

  clearSelection: () => { detailSeq++; set({ selected: null, detailLoading: false, detailError: null, hoverIndex: null }); },
  setHoverIndex: (i) => set({ hoverIndex: i }),
  reset: () => { searchSeq++; detailSeq++; if (timer) { clearTimeout(timer); timer = null; } set({ ...initial, query: { sort: "intensity" } }); },
}));
