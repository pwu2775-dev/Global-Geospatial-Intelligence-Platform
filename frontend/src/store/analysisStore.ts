/** 统计分析工具（密度分析 / 设施覆盖分析）的开关、参数与实时统计结果。 */

import { create } from "zustand";

export type DensitySource = "ships" | "aircraft" | "both";
export type CoverageFacility = "substations" | "telecom";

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
}));
