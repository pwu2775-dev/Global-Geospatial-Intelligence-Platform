/**
 * 台湾周边解放军活动图层的数据与选择状态（数据经后端 /osint/taiwan-adiz 代理，
 * 源自台湾国防部每日通报示意图；图形为示意，非实测航迹）。
 *  - 模式：单日 / 区间；日期均为"活动日"（06:00–次日06:00 UTC+8）
 *  - 用递增序号丢弃过期响应，快速连点前后一天不会被慢响应覆盖
 */

import { create } from "zustand";
import { persist } from "zustand/middleware";
import apiClient from "../api/client";
import { textOf } from "../i18n/catalog";
import { P6D_MISC_TEXT } from "../i18n/catalogs/p6dMisc";
import { currentLanguage } from "../i18n/store";

const tx = (id: string) => textOf(currentLanguage(), P6D_MISC_TEXT[id], "p6dMisc", id);

export const ADIZ_LAYER_ID = "osint-taiwan-adiz";
export const MAX_SPAN_DAYS = 366;

export interface AdizDay {
  date: string; publication_date: string | null;
  aircraft_sorties: number | null; adiz_violation_sorties: number | null; median_line_crossings: number | null;
  plan_vessels: number | null; official_ships: number | null; adiz_sectors: string | null; has_diagram: boolean;
}
export interface AdizNotice {
  attribution: string; derivative_note: string; caveat: string; positional_uncertainty_km: number;
  source_url: string; producer: string; producer_url: string; stale?: boolean;
}
export interface AdizTotals {
  days: number; days_with_median_crossing: number; missing: Record<string, number>;
  aircraft_sorties: number; adiz_violation_sorties: number; median_line_crossings: number; plan_vessels: number; official_ships: number;
}
export type AdizMode = "day" | "range";

interface State {
  meta: (AdizNotice & { min_date: string | null; max_date: string | null; days: AdizDay[] }) | null;
  reference: GeoJSON.FeatureCollection | null;
  activity: (GeoJSON.FeatureCollection & { totals?: AdizTotals; range?: { start: string; end: string } }) | null;
  loading: boolean;
  error: string | null;
  mode: AdizMode;
  start: string | null;    // 单日模式即当天
  end: string | null;
  fillOpacity: number;
  loadMeta: () => Promise<void>;
  loadReference: () => Promise<void>;
  loadActivity: () => Promise<void>;
  setMode: (m: AdizMode) => void;
  setDay: (d: string) => void;
  setRange: (start: string, end: string) => void;
  shiftDay: (delta: number) => void;
  setFillOpacity: (v: number) => void;
}

const addDays = (iso: string, n: number) => {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const clamp = (d: string, lo: string | null, hi: string | null) => (lo && d < lo ? lo : hi && d > hi ? hi : d);

let seq = 0;

export const useTaiwanAdizStore = create<State>()(persist((set, get) => ({
  meta: null, reference: null, activity: null, loading: false, error: null,
  mode: "day", start: null, end: null, fillOpacity: 0.4,

  loadMeta: async () => {
    try {
      const r = await apiClient.get("/osint/taiwan-adiz/meta");
      const meta = r.data;
      const { start } = get();
      const day = start && meta.min_date && start >= meta.min_date && start <= meta.max_date ? start : meta.max_date;
      set({ meta, start: day, end: get().mode === "day" ? day : get().end ?? day, error: null });
    } catch (e: any) {
      set({ error: e?.response?.data?.error ?? tx("adizSourceUnavailable") });
    }
  },

  loadReference: async () => {
    if (get().reference) return;
    try { set({ reference: (await apiClient.get("/osint/taiwan-adiz/reference")).data }); } catch { /* 图层仍可显示活动区域 */ }
  },

  loadActivity: async () => {
    const { start, end, mode } = get();
    if (!start) return;
    const id = ++seq;
    set({ loading: true, error: null });
    try {
      const r = await apiClient.get("/osint/taiwan-adiz/activity", { params: { start, end: mode === "day" ? start : end ?? start } });
      if (id === seq) set({ activity: r.data, loading: false });
    } catch (e: any) {
      if (id === seq) set({ loading: false, error: e?.response?.data?.error ?? tx("adizActivityLoadFailed") });
    }
  },

  setMode: (mode) => {
    const { start, end } = get();
    set({ mode, end: mode === "day" ? start : end ?? start });
  },
  setDay: (d) => { const m = get().meta; const day = clamp(d, m?.min_date ?? null, m?.max_date ?? null); set({ start: day, end: day }); },
  setRange: (a, b) => {
    const m = get().meta;
    let s = clamp(a, m?.min_date ?? null, m?.max_date ?? null);
    let e = clamp(b, m?.min_date ?? null, m?.max_date ?? null);
    if (e < s) [s, e] = [e, s];
    // 超过后端上限则把开始日期收拢，保证请求合法
    if ((Date.parse(e) - Date.parse(s)) / 86400000 + 1 > MAX_SPAN_DAYS) s = addDays(e, -(MAX_SPAN_DAYS - 1));
    set({ start: s, end: e });
  },
  shiftDay: (delta) => {
    const { start, meta } = get();
    if (!start) return;
    const d = clamp(addDays(start, delta), meta?.min_date ?? null, meta?.max_date ?? null);
    set({ start: d, end: d });
  },
  setFillOpacity: (fillOpacity) => set({ fillOpacity }),
}), { name: "ggip-taiwan-adiz", version: 1, partialize: (s) => ({ mode: s.mode, fillOpacity: s.fillOpacity }) }));
