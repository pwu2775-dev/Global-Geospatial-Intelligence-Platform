/**
 * 城市热环境分析状态（不持久化）。
 * 数据流：load() 请求后端拼装的真实输入 → computeThermal() 得到结果；
 * 情景参数变化只走 recompute()，不再请求后端。
 */

import { create } from "zustand";
import apiClient from "../api/client";
import { textOf } from "../i18n/catalog";
import { P6D_SIM_STORE_TEXT } from "../i18n/catalogs/p6dSim";
import { currentLanguage } from "../i18n/store";
import type { Language } from "../i18n/types";
import { isDemo } from "../demo";
import { demoText } from "../i18n/catalogs/demo";
import { computeThermal } from "../utils/urbanThermal/model";
import { maskFromRing, validateAreaBBox } from "../utils/urbanThermal/polygonMask";
import {
  DEFAULT_SCENARIO,
  type AnalysisArea, type AreaKind, type ScenarioParams, type ThermalInputs, type ThermalResult,
} from "../utils/urbanThermal/types";

export type ThermalStatus = "idle" | "loading" | "ready" | "error";
export type ColorMode = "absolute" | "relative";
export type LngLat = [number, number];

interface UrbanThermalState {
  /** 分析范围类型：circle = 中心点 + 半径；rect / polygon = 手动选区（见 drawnArea） */
  areaMode: AreaKind;
  /** 已完成的手动选区；areaMode 为 rect/polygon 时 load() 使用它 */
  drawnArea: AnalysisArea | null;
  /** 正在绘制的手动选区类型（null = 未在绘制）；与 pickingCenter/drawingTransect 互斥 */
  drawingArea: "rect" | "polygon" | null;
  /** 绘制中的顶点草稿：rect 为第一个角点，polygon 为已点击的顶点 */
  draftRing: LngLat[];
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

  setAreaMode: (mode: AreaKind) => void;
  setDrawnArea: (area: AnalysisArea | null) => void;
  setDrawingArea: (kind: "rect" | "polygon" | null) => void;
  setDraftRing: (ring: LngLat[]) => void;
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

const st = (lang: Language, id: string): string =>
  textOf(lang, P6D_SIM_STORE_TEXT[id], "p6dSim", id);

function describeError(err: any, lang: Language = "zh-CN"): string {
  // 演示模式读不到快照（热岛分析要实时后端）：不叫用户重试
  if (isDemo) return demoText("unavailableQuery") ?? "";
  const status = err?.response?.status;
  const detail = err?.response?.data?.detail;
  if (typeof detail === "string" && detail) return detail;
  if (status === 422) return st(lang, "thermalInvalidParams");
  if (status === 503) return st(lang, "thermalSourcesUnavailable");
  if (err?.code === "ECONNABORTED") return st(lang, "thermalTimeout");
  return st(lang, "thermalRequestFailed");
}

export const useUrbanThermalStore = create<UrbanThermalState>((set, get) => ({
  areaMode: "circle",
  drawnArea: null,
  drawingArea: null,
  draftRing: [],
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

  setAreaMode: (areaMode) => set({ areaMode }),
  setDrawnArea: (drawnArea) => set({ drawnArea }),
  setDrawingArea: (drawingArea) => set({
    drawingArea, draftRing: [],
    ...(drawingArea ? { pickingCenter: false, drawingTransect: false } : {}),
  }),
  setDraftRing: (draftRing) => set({ draftRing }),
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
  setPickingCenter: (pickingCenter) => set({
    pickingCenter,
    ...(pickingCenter ? { drawingTransect: false, drawingArea: null, draftRing: [] } : {}),
  }),
  setDrawingTransect: (drawingTransect) => set({
    drawingTransect,
    ...(drawingTransect ? { pickingCenter: false, drawingArea: null, draftRing: [] } : {}),
  }),
  setDashboardOpen: (dashboardOpen) => set({ dashboardOpen }),

  load: async () => {
    const { areaMode, drawnArea, center, radiusKm, date } = get();
    let params: Record<string, string | number>;
    if (areaMode === "circle") {
      if (!center) { set({ status: "error", error: st(currentLanguage(), "thermalPickCenter") }); return; }
      params = { lat: center.lat, lon: center.lon, radius_km: radiusKm };
    } else {
      if (!drawnArea) { set({ status: "error", error: st(currentLanguage(), "thermalDrawArea") }); return; }
      const check = validateAreaBBox(drawnArea.bbox, currentLanguage());
      if (!check.ok) { set({ status: "error", error: check.reason }); return; }
      params = { bbox: drawnArea.bbox.join(",") };
    }
    if (date) params.date = date;
    const seq = ++loadSeq;
    set({ status: "loading", error: "", playing: false });
    try {
      const { data: raw } = await apiClient.get<ThermalInputs>("/urban-thermal/inputs", {
        params,
        timeout: 120000,
      });
      if (seq !== loadSeq) return;
      // 多边形选区：掩膜由前端按格心是否在多边形内算出；矩形/圆形无掩膜（全部在内）
      const data: ThermalInputs = areaMode === "polygon" && drawnArea
        ? { ...raw, mask: maskFromRing(raw.grid, drawnArea.ring) }
        : raw;
      const result = computeThermal(data, get().scenario);
      set({ inputs: data, result, status: "ready", selectedCell: null, transect: null });
    } catch (err: any) {
      if (seq !== loadSeq) return;
      set({ status: "error", error: describeError(err, currentLanguage()), inputs: null, result: null });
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
      // 退出 = 清掉地图上属于分析的一切可见内容（含选区边框、圆形范围）；半径/日期/情景等偏好保留
      drawingArea: null, draftRing: [], dashboardOpen: false, drawnArea: null, center: null,
    });
  },
}));
