/**
 * 全球气候仪表盘 store：概览 / 单指标序列 / 排放前 N / 城市空气质量。
 * 每类数据都有独立的 idle|loading|ready|error 状态，失败时保留后端 detail，绝不吞错。
 * 不持久化：均为实时/缓存数据，刷新后重新拉取。
 */

import { create } from "zustand";
import apiClient from "../api/client";
import type { AirQualityResponse, ClimateOverview, ClimateSeries, EmissionsTop } from "../utils/globalClimate/types";
import { fill, textOf } from "../i18n/catalog";
import { P6D_MISC_TEXT } from "../i18n/catalogs/p6dMisc";
import { currentLanguage } from "../i18n/store";

const tx = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6D_MISC_TEXT[id], "p6dMisc", id);
  return v ? fill(s, v) : s;
};

export type LoadStatus = "idle" | "loading" | "ready" | "error";
export type ClimatePage = "overview" | "trends" | "atmosphere" | "typhoon" | "lightning";

export interface Slot<T> { status: LoadStatus; data: T | null; error: string | null }
const emptySlot = <T,>(): Slot<T> => ({ status: "idle", data: null, error: null });

/** 从 axios 错误里取后端 detail（字符串或对象），否则回退到状态码/消息。 */
export function errorDetail(e: unknown): string {
  const err = e as { response?: { status?: number; data?: { detail?: unknown } }; message?: string };
  const d = err?.response?.data?.detail;
  const status = err?.response?.status;
  let text = "";
  if (typeof d === "string") text = d;
  else if (d != null) { try { text = JSON.stringify(d); } catch { text = String(d); } }
  if (text) return status ? tx("climateDetailWithStatus", { text, status }) : text;
  if (status) return tx("climateRequestFailedWithStatus", { status });
  return err?.message || tx("climateUnknownError");
}

interface ClimateState {
  page: ClimatePage;
  setPage: (p: ClimatePage) => void;
  /** 趋势页当前指标 id */
  selectedIndicator: string;
  /** 概览点击指标卡：选中并切到趋势页 */
  selectIndicator: (id: string) => void;

  overview: Slot<ClimateOverview>;
  loadOverview: (force?: boolean) => Promise<void>;

  series: Record<string, Slot<ClimateSeries>>;
  loadSeries: (id: string, force?: boolean) => Promise<void>;

  /** key = `${year ?? "latest"}:${limit}` */
  emissions: Record<string, Slot<EmissionsTop>>;
  loadEmissions: (year?: number, limit?: number, force?: boolean) => Promise<void>;

  airQuality: Slot<AirQualityResponse>;
  loadAirQuality: (force?: boolean) => Promise<void>;
}

export const emissionsKey = (year?: number, limit = 15) => `${year ?? "latest"}:${limit}`;

const initial = () => ({
  page: "overview" as ClimatePage,
  selectedIndicator: "co2",
  overview: emptySlot<ClimateOverview>(),
  series: {} as Record<string, Slot<ClimateSeries>>,
  emissions: {} as Record<string, Slot<EmissionsTop>>,
  airQuality: emptySlot<AirQualityResponse>(),
});

export const useClimateStore = create<ClimateState>((set, get) => ({
  ...initial(),
  setPage: (page) => set({ page }),
  selectIndicator: (id) => set({ selectedIndicator: id, page: "trends" }),

  loadOverview: async (force = false) => {
    const cur = get().overview;
    if (cur.status === "loading" || (!force && cur.status === "ready")) return;
    set({ overview: { ...cur, status: "loading", error: null } });
    try {
      const r = await apiClient.get<ClimateOverview>("/climate/overview");
      set({ overview: { status: "ready", data: r.data, error: null } });
    } catch (e) {
      set({ overview: { status: "error", data: null, error: errorDetail(e) } });
    }
  },

  loadSeries: async (id, force = false) => {
    const cur = get().series[id] ?? emptySlot<ClimateSeries>();
    if (cur.status === "loading" || (!force && cur.status === "ready")) return;
    set((s) => ({ series: { ...s.series, [id]: { ...cur, status: "loading", error: null } } }));
    try {
      const r = await apiClient.get<ClimateSeries>(`/climate/series/${id}`);
      set((s) => ({ series: { ...s.series, [id]: { status: "ready", data: r.data, error: null } } }));
    } catch (e) {
      set((s) => ({ series: { ...s.series, [id]: { status: "error", data: null, error: errorDetail(e) } } }));
    }
  },

  loadEmissions: async (year, limit = 15, force = false) => {
    const key = emissionsKey(year, limit);
    const cur = get().emissions[key] ?? emptySlot<EmissionsTop>();
    if (cur.status === "loading" || (!force && cur.status === "ready")) return;
    set((s) => ({ emissions: { ...s.emissions, [key]: { ...cur, status: "loading", error: null } } }));
    try {
      const params: Record<string, number> = { limit };
      if (year != null) params.year = year;
      const r = await apiClient.get<EmissionsTop>("/climate/emissions/top", { params });
      set((s) => ({ emissions: { ...s.emissions, [key]: { status: "ready", data: r.data, error: null } } }));
    } catch (e) {
      set((s) => ({ emissions: { ...s.emissions, [key]: { status: "error", data: null, error: errorDetail(e) } } }));
    }
  },

  loadAirQuality: async (force = false) => {
    const cur = get().airQuality;
    if (cur.status === "loading" || (!force && cur.status === "ready")) return;
    set({ airQuality: { ...cur, status: "loading", error: null } });
    try {
      const r = await apiClient.get<AirQualityResponse>("/climate/air-quality");
      set({ airQuality: { status: "ready", data: r.data, error: null } });
    } catch (e) {
      set({ airQuality: { status: "error", data: null, error: errorDetail(e) } });
    }
  },
}));

/** 测试用：复位。 */
export function resetClimateStore() { useClimateStore.setState(initial()); }
