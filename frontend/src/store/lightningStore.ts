/**
 * 闪电数据共享 store：图层、气候页「雷电」子页共用同一份缓冲与同一个轮询器（引用计数，
 * 没有任何使用方时不请求；页面不可见时暂停）。
 *
 * 点位增量拉取（since = 已有最新时间戳），按所选窗口裁剪；统计由后端 /weather/lightning/stats 计算。
 * 后端是按需连接 Blitzortung 的，所以「累计起点」是后端开始接收的时刻——见 status.listening_since。
 */

import { create } from "zustand";
import { textOf } from "../i18n/catalog";
import { P6D_ANALYSIS_TEXT } from "../i18n/catalogs/p6dAnalysis";
import { currentLanguage } from "../i18n/store";
import apiClient from "../api/client";
import type { Strike, WindowMin } from "../utils/lightning";

export interface LightningStatus {
  connected: boolean; host: string; error: string | null; buffered: number;
  listening_since: number | null; last_message_age_s: number | null;
}
export interface LightningStats {
  window_minutes: number; bin_minutes: number; total: number; series: number[];
  last_1min: number; last_5min_per_min: number; avg_per_min: number;
  peak: number; peak_bin_start_ms: number | null;
  regions: { name: string; count: number }[];
  hot_cells: { lat: number; lon: number; count: number; recent: number; region: string }[];
  active_cells: number; median_stations: number | null; median_mds_ns: number | null;
  t_start_ms: number; t_end_ms: number;
  status: LightningStatus; attribution: string;
}

interface State {
  windowMin: WindowMin;
  strikes: Strike[];
  version: number;                 // 每次缓冲变化 +1，供图层判断是否需要重建
  lastT: number;
  truncated: boolean;
  status: LightningStatus | null;
  error: string | null;
  stats: LightningStats | null;
  statsError: string | null;
  setWindow: (w: WindowMin) => void;
  poll: () => Promise<void>;
  pollStats: () => Promise<void>;
}

const MAX_LOCAL = 120_000;
const LS_KEY = "ggip-lightning-window";

// 在途互斥：4s 轮询遇上慢响应（上限 50000 条）时，两个并发 poll 会以同一 lastT
// 各拉一份增量，concat 合并出重复点位；晚到的旧响应还会把 lastT 回拨，下一轮
// 再拉一遍重叠区间。所以在途时直接跳过本轮——按代次记账：换窗（setWindow）会
// 自增代次并立即重拉，新代次不该被旧代次的在途请求挡住。
let pollGen = 0;
const inFlightGens = new Set<number>();

const tx = (id: string): string => textOf(currentLanguage(), P6D_ANALYSIS_TEXT[id], "p6dAnalysis", id);

export const useLightningStore = create<State>((set, get) => ({
  windowMin: 60, strikes: [], version: 0, lastT: 0, truncated: false,
  status: null, error: null, stats: null, statsError: null,

  setWindow: (windowMin) => {
    // 缩短窗口：本地裁剪；加长窗口：清空后整窗重拉
    const cur = get().windowMin;
    if (windowMin === cur) return;
    pollGen++; // 作废旧窗口的在途响应
    if (windowMin < cur) {
      const cut = Date.now() - windowMin * 60_000;
      set((s) => ({ windowMin, strikes: s.strikes.filter((x) => x[0] >= cut), version: s.version + 1, stats: null }));
    } else {
      set((s) => ({ windowMin, strikes: [], lastT: 0, version: s.version + 1, stats: null }));
    }
    void get().poll();
    void get().pollStats();
    try { localStorage.setItem(LS_KEY, String(windowMin)); } catch { /* */ }
  },

  poll: async () => {
    const myGen = pollGen;
    if (inFlightGens.has(myGen)) return;
    inFlightGens.add(myGen);
    const { lastT, windowMin } = get();
    try {
      const r = await apiClient.get("/weather/lightning/strikes", {
        params: { minutes: windowMin, limit: 50000, ...(lastT ? { since: lastT } : {}) },
      });
      if (myGen !== pollGen) return; // 换窗后旧响应作废：不合并、不回写 lastT
      const rows: Strike[] = r.data.strikes ?? [];
      const cut = Date.now() - get().windowMin * 60_000;
      set((s) => {
        let merged = rows.length ? s.strikes.concat(rows) : s.strikes;
        const trimmed = merged.length > 0 && merged[0][0] < cut;
        if (trimmed) merged = merged.filter((x) => x[0] >= cut);
        if (merged.length > MAX_LOCAL) merged = merged.slice(merged.length - MAX_LOCAL);
        const changed = rows.length > 0 || trimmed;
        return {
          strikes: merged,
          // lastT 只前进不回拨：防御后端乱序/重试时混入旧时间戳
          lastT: rows.length ? Math.max(s.lastT, ...rows.map((x) => x[0])) : s.lastT,
          version: changed ? s.version + 1 : s.version, status: r.data.status ?? s.status, error: null,
          truncated: !!r.data.truncated,
        };
      });
    } catch (e: any) {
      if (myGen === pollGen) set({ error: e?.response?.data?.error ?? tx("lightningDataUnavailable") });
    } finally {
      inFlightGens.delete(myGen);
    }
  },

  pollStats: async () => {
    try {
      const r = await apiClient.get("/weather/lightning/stats", { params: { minutes: get().windowMin } });
      set({ stats: r.data, statsError: null, status: r.data.status ?? get().status });
    } catch (e: any) {
      set({ statsError: e?.response?.data?.error ?? tx("lightningStatsUnavailable") });
    }
  },
}));

try {
  const w = Number(localStorage.getItem(LS_KEY));
  if ([10, 30, 60, 120].includes(w)) useLightningStore.setState({ windowMin: w as WindowMin });
} catch { /* */ }

// ── 引用计数的轮询器 ──
let refs = 0;
let statsRefs = 0;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let statsTimer: ReturnType<typeof setInterval> | null = null;
const POLL_MS = 4000;
const STATS_MS = 15000;

const visible = () => typeof document === "undefined" || !document.hidden;

/** 开始使用闪电数据；返回释放函数。第一个使用方触发立即拉取，最后一个释放时停止计时器。 */
export function acquireLightning(opts: { stats?: boolean } = {}): () => void {
  refs++;
  if (refs === 1) {
    void useLightningStore.getState().poll();
    pollTimer = setInterval(() => { if (visible()) void useLightningStore.getState().poll(); }, POLL_MS);
  }
  const wantStats = !!opts.stats;
  if (wantStats) {
    statsRefs++;
    if (statsRefs === 1) {
      void useLightningStore.getState().pollStats();
      statsTimer = setInterval(() => { if (visible()) void useLightningStore.getState().pollStats(); }, STATS_MS);
    }
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    refs--;
    if (wantStats) {
      statsRefs--;
      if (statsRefs === 0 && statsTimer) { clearInterval(statsTimer); statsTimer = null; }
    }
    if (refs === 0 && pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  };
}
