/** 统计分析工具（密度分析 / 设施覆盖分析）的开关、参数与实时统计结果。 */

import { create } from "zustand";
import type {
  OoniCategory, OoniCountriesResponse, OoniCountryDetail, OoniDetailTab, OoniWindow,
} from "../api/ooni";
import type { ViewshedMeta } from "../types";

export type DensitySource = "ships" | "aircraft" | "both";
export type CoverageFacility = "substations" | "telecom";
export type ConflictDomain = "aircraft" | "ships";
export type ViewshedPrecision = "low" | "medium" | "high";

export interface DensityStats {
  totalPoints: number;
  cellsWithData: number;
  totalCells: number;
  maxCount: number;
  avgCount: number;
  cellKm: number;
  overflow: boolean; // 视野内该格子尺寸下格子数过多，未渲染，需要放大地图或调大格子
}

export interface CoverageStats {
  facilityCount: number;
  totalAreaKm2: number; // 各设施独立缓冲区面积之和，重叠部分未去重
  radiusKm: number;
  layerActive: boolean; // 对应底图图层是否已开启；关闭时查询不到设施
}

export interface ConflictPairSummary {
  aId: string; aLabel: string;
  bId: string; bLabel: string;
  cpaMeters: number;
  tcpaSeconds: number;
  midpoint: [number, number];
}

export interface ConflictStats {
  scannedCount: number;      // 参与两两比对的目标数（已按当前视野+图层裁剪）
  pairs: ConflictPairSummary[];
  overflow: boolean;         // 视野内目标过多（超出两两比对的安全上限），本轮未计算
}

interface AnalysisState {
  densityEnabled: boolean;
  densitySource: DensitySource;
  densityCellKm: number;
  densityStats: DensityStats | null;
  setDensityEnabled: (v: boolean) => void;
  setDensitySource: (v: DensitySource) => void;
  setDensityCellKm: (v: number) => void;
  setDensityStats: (v: DensityStats | null) => void;

  coverageEnabled: boolean;
  coverageFacility: CoverageFacility;
  coverageRadiusKm: number;
  coverageStats: CoverageStats | null;
  setCoverageEnabled: (v: boolean) => void;
  setCoverageFacility: (v: CoverageFacility) => void;
  setCoverageRadiusKm: (v: number) => void;
  setCoverageStats: (v: CoverageStats | null) => void;

  conflictEnabled: boolean;
  conflictDomain: ConflictDomain;
  conflictMaxCpaKm: number;
  conflictMaxTcpaMin: number;
  conflictStats: ConflictStats | null;
  setConflictEnabled: (v: boolean) => void;
  setConflictDomain: (v: ConflictDomain) => void;
  setConflictMaxCpaKm: (v: number) => void;
  setConflictMaxTcpaMin: (v: number) => void;
  setConflictStats: (v: ConflictStats | null) => void;

  viewshedEnabled: boolean;
  viewshedPrecision: ViewshedPrecision;
  viewshedRadiusKm: number;
  viewshedObserverHeightM: number;
  viewshedTargetHeightM: number;
  viewshedResult: { type: "FeatureCollection"; features: GeoJSON.Feature[]; meta: ViewshedMeta } | null;
  viewshedLoading: boolean;
  viewshedError: string | null;
  setViewshedEnabled: (v: boolean) => void;
  setViewshedPrecision: (v: ViewshedPrecision) => void;
  setViewshedRadiusKm: (v: number) => void;
  setViewshedObserverHeightM: (v: number) => void;
  setViewshedTargetHeightM: (v: number) => void;
  setViewshedResult: (v: AnalysisState["viewshedResult"]) => void;
  setViewshedLoading: (v: boolean) => void;
  setViewshedError: (v: string | null) => void;

  ooniEnabled: boolean;
  ooniWindow: OoniWindow;
  ooniCategory: OoniCategory;
  ooniSelectedCountry: string | null;
  ooniActiveDetailTab: OoniDetailTab;
  ooniCountries: OoniCountriesResponse | null;
  ooniCountryDetail: OoniCountryDetail | null;
  ooniLoading: boolean;
  ooniDetailLoading: boolean;
  ooniError: string | null;
  ooniDetailError: string | null;
  setOoniEnabled: (v: boolean) => void;
  setOoniWindow: (v: OoniWindow) => void;
  setOoniCategory: (v: OoniCategory) => void;
  setOoniSelectedCountry: (v: string | null) => void;
  setOoniActiveDetailTab: (v: OoniDetailTab) => void;
  setOoniCountries: (v: OoniCountriesResponse | null) => void;
  setOoniCountryDetail: (v: OoniCountryDetail | null) => void;
  setOoniLoading: (v: boolean) => void;
  setOoniDetailLoading: (v: boolean) => void;
  setOoniError: (v: string | null) => void;
  setOoniDetailError: (v: string | null) => void;
  resetOoni: () => void;
}

export const useAnalysisStore = create<AnalysisState>((set) => ({
  densityEnabled: false,
  densitySource: "both",
  densityCellKm: 20,
  densityStats: null,
  setDensityEnabled: (densityEnabled) => set({ densityEnabled }),
  setDensitySource: (densitySource) => set({ densitySource }),
  setDensityCellKm: (densityCellKm) => set({ densityCellKm }),
  setDensityStats: (densityStats) => set({ densityStats }),

  coverageEnabled: false,
  coverageFacility: "substations",
  coverageRadiusKm: 5,
  coverageStats: null,
  setCoverageEnabled: (coverageEnabled) => set({ coverageEnabled }),
  setCoverageFacility: (coverageFacility) => set({ coverageFacility }),
  setCoverageRadiusKm: (coverageRadiusKm) => set({ coverageRadiusKm }),
  setCoverageStats: (coverageStats) => set({ coverageStats }),

  conflictEnabled: false,
  conflictDomain: "aircraft",
  conflictMaxCpaKm: 9.3,   // 约 5 海里，民航程序管制常见的横向间隔量级
  conflictMaxTcpaMin: 15,
  conflictStats: null,
  setConflictEnabled: (conflictEnabled) => set({ conflictEnabled }),
  setConflictDomain: (conflictDomain) => set({ conflictDomain }),
  setConflictMaxCpaKm: (conflictMaxCpaKm) => set({ conflictMaxCpaKm }),
  setConflictMaxTcpaMin: (conflictMaxTcpaMin) => set({ conflictMaxTcpaMin }),
  setConflictStats: (conflictStats) => set({ conflictStats }),

  viewshedEnabled: false,
  viewshedPrecision: "medium",
  viewshedRadiusKm: 10,
  viewshedObserverHeightM: 1.7,
  viewshedTargetHeightM: 0,
  viewshedResult: null,
  viewshedLoading: false,
  viewshedError: null,
  setViewshedEnabled: (viewshedEnabled) => set(viewshedEnabled ? { viewshedEnabled } : {
    viewshedEnabled, viewshedResult: null, viewshedError: null,
  }),
  setViewshedPrecision: (viewshedPrecision) => set({ viewshedPrecision }),
  setViewshedRadiusKm: (viewshedRadiusKm) => set({ viewshedRadiusKm }),
  setViewshedObserverHeightM: (viewshedObserverHeightM) => set({ viewshedObserverHeightM }),
  setViewshedTargetHeightM: (viewshedTargetHeightM) => set({ viewshedTargetHeightM }),
  setViewshedResult: (viewshedResult) => set({ viewshedResult }),
  setViewshedLoading: (viewshedLoading) => set({ viewshedLoading }),
  setViewshedError: (viewshedError) => set({ viewshedError }),

  ooniEnabled: false,
  ooniWindow: "7d",
  ooniCategory: "web",
  ooniSelectedCountry: null,
  ooniActiveDetailTab: "asn",
  ooniCountries: null,
  ooniCountryDetail: null,
  ooniLoading: false,
  ooniDetailLoading: false,
  ooniError: null,
  ooniDetailError: null,
  setOoniEnabled: (ooniEnabled) => set(ooniEnabled ? { ooniEnabled } : {
    ooniEnabled, ooniSelectedCountry: null, ooniCountryDetail: null,
    ooniDetailError: null, ooniDetailLoading: false,
  }),
  setOoniWindow: (ooniWindow) => set({
    ooniWindow, ooniSelectedCountry: null, ooniCountryDetail: null,
  }),
  setOoniCategory: (ooniCategory) => set({
    ooniCategory, ooniSelectedCountry: null, ooniCountryDetail: null,
  }),
  setOoniSelectedCountry: (ooniSelectedCountry) => set({
    ooniSelectedCountry, ooniCountryDetail: null, ooniDetailError: null,
  }),
  setOoniActiveDetailTab: (ooniActiveDetailTab) => set({ ooniActiveDetailTab }),
  setOoniCountries: (ooniCountries) => set({ ooniCountries }),
  setOoniCountryDetail: (ooniCountryDetail) => set({ ooniCountryDetail }),
  setOoniLoading: (ooniLoading) => set({ ooniLoading }),
  setOoniDetailLoading: (ooniDetailLoading) => set({ ooniDetailLoading }),
  setOoniError: (ooniError) => set({ ooniError }),
  setOoniDetailError: (ooniDetailError) => set({ ooniDetailError }),
  resetOoni: () => set({
    ooniEnabled: false, ooniWindow: "7d", ooniCategory: "web",
    ooniSelectedCountry: null, ooniActiveDetailTab: "asn",
    ooniCountries: null, ooniCountryDetail: null,
    ooniLoading: false, ooniDetailLoading: false,
    ooniError: null, ooniDetailError: null,
  }),
}));
