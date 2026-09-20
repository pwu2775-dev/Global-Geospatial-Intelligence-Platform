/**
 * 城市热环境分析状态（不持久化）。
 * 数据流：load() 请求后端拼装的真实输入 → computeThermal() 得到结果；
 * 情景参数变化只走 recompute()，不再请求后端。
 */

import { create } from "zustand";
import apiClient from "../api/client";
import { computeThermal } from "../utils/urbanThermal/model";
import {
  DEFAULT_SCENARIO,
  type ScenarioParams, type ThermalInputs, type ThermalResult,
} from "../utils/urbanThermal/types";

export type ThermalStatus = "idle" | "loading" | "ready" | "error";
export type ColorMode = "absolute" | "relative";
export type LngLat = [number, number];

interface UrbanThermalState {
  center: { lat: number; lon: number } | null;
  radiusKm: number;
  /** YYYY-MM-DD；null = 今天（预报） */
  date: string | null;
  status: ThermalStatus;
  error: string;
  inputs: ThermalInputs | null;
  result: ThermalResult | null;
  scenario: ScenarioParams;

  hour: number;
  playing: boolean;
  selectedCell: number | null;
  colorMode: ColorMode;
  showWind: boolean;
  showUpdraft: boolean;
  /** 剖面线两端点 [lng, lat] */
  transect: [LngLat, LngLat] | null;
  /** true 时地图点击用于选取分析中心 */
  pickingCenter: boolean;
  /** true 时地图两次点击用于绘制剖面线 */
  drawingTransect: boolean;
  dashboardOpen: boolean;

  setCenter: (center: { lat: number; lon: number } | null) => void;
  setRadiusKm: (radiusKm: number) => void;
  setDate: (date: string | null) => void;
  setScenario: (patch: Partial<ScenarioParams>) => void;
  resetScenario: () => void;
  setHour: (hour: number) => void;
  setPlaying: (playing: boolean) => void;
  setSelectedCell: (cell: number | null) => void;
  setColorMode: (mode: ColorMode) => void;
  setShowWind: (v: boolean) => void;
  setShowUpdraft: (v: boolean) => void;
  setTransect: (t: [LngLat, LngLat] | null) => void;
  setPickingCenter: (v: boolean) => void;
  setDrawingTransect: (v: boolean) => void;
  setDashboardOpen: (v: boolean) => void;
  load: () => Promise<void>;
  recompute: () => void;
  clear: () => void;
}

let loadSeq = 0;

function describeError(err: any): string {
  const status = err?.response?.status;
  const detail = err?.response?.data?.detail;
  if (typeof detail === "string" && detail) return detail;
  if (status === 422) return "参数无效，请检查中心点、半径与日期。";
  if (status === 503) return "关键数据源暂不可用（土地利用或气象），无法估算，未使用任何替代数据。";
  if (err?.code === "ECONNABORTED") return "请求超时：外部数据源较慢，请稍后重试。";
  return "请求失败，请稍后重试。";
}

export const useUrbanThermalStore = create<UrbanThermalState>((set, get) => ({
  center: null,
  radiusKm: 10,
  date: null,
  status: "idle",
  error: "",
  inputs: null,
  result: null,
  scenario: { ...DEFAULT_SCENARIO },

  hour: 14,
  playing: false,
  selectedCell: null,
  colorMode: "relative",
  showWind: true,
  showUpdraft: false,
  transect: null,
  pickingCenter: false,
  drawingTransect: false,
  dashboardOpen: false,

  setCenter: (center) => set({ center }),
  setRadiusKm: (radiusKm) => set({ radiusKm }),
  setDate: (date) => set({ date }),
  setScenario: (patch) => {
    set((s) => ({ scenario: { ...s.scenario, ...patch } }));
    get().recompute();
  },
  resetScenario: () => {
    set({ scenario: { ...DEFAULT_SCENARIO } });
    get().recompute();
  },
  setHour: (hour) => set({ hour: ((Math.round(hour) % 24) + 24) % 24 }),
  setPlaying: (playing) => set({ playing }),
  setSelectedCell: (selectedCell) => set({ selectedCell }),
  setColorMode: (colorMode) => set({ colorMode }),
  setShowWind: (showWind) => set({ showWind }),
  setShowUpdraft: (showUpdraft) => set({ showUpdraft }),
  setTransect: (transect) => set({ transect }),
  setPickingCenter: (pickingCenter) => set({ pickingCenter, drawingTransect: pickingCenter ? false : get().drawingTransect }),
  setDrawingTransect: (drawingTransect) => set({ drawingTransect, pickingCenter: drawingTransect ? false : get().pickingCenter }),
  setDashboardOpen: (dashboardOpen) => set({ dashboardOpen }),

  load: async () => {
    const { center, radiusKm, date } = get();
    if (!center) { set({ status: "error", error: "请先在地图上选取分析中心点。" }); return; }
    const seq = ++loadSeq;
    set({ status: "loading", error: "", playing: false });
    try {
      const { data } = await apiClient.get<ThermalInputs>("/urban-thermal/inputs", {
        params: { lat: center.lat, lon: center.lon, radius_km: radiusKm, ...(date ? { date } : {}) },
        timeout: 120000,
      });
      if (seq !== loadSeq) return;
      const result = computeThermal(data, get().scenario);
      set({ inputs: data, result, status: "ready", selectedCell: null, transect: null });
    } catch (err: any) {
      if (seq !== loadSeq) return;
      set({ status: "error", error: describeError(err), inputs: null, result: null });
    }
  },

  recompute: () => {
    const { inputs, scenario } = get();
    if (!inputs) return;
    set({ result: computeThermal(inputs, scenario) });
  },

  clear: () => {
    ++loadSeq;
    set({
      status: "idle", error: "", inputs: null, result: null, selectedCell: null,
      transect: null, playing: false, pickingCenter: false, drawingTransect: false,
    });
  },
}));
