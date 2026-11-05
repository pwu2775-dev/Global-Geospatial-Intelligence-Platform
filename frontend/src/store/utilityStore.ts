/**
 * 供水供电异常推演 store——与 disasterSimFactory 的灾害推演不同构：本推演的
 * 作用范围是**框选区域**（bbox）而非单点，故不沿用 groundZero/pickMode，
 * 改为 drawMode（地图上拖拽画框）+ bbox。另含与其他推演的联动字段
 * （hazardKind/hazardSourceResult，语义与 evacuationStore 同一套）：
 * 风暴/洪水/海啸/野火/地震面板可把结果移交过来，作为断电断水的灾害来源。
 */

import { create } from "zustand";

export interface UtilityBbox { south: number; west: number; north: number; east: number; }

export type UtilityKind = "power" | "water" | "both";

export interface UtilityParams {
  kind: UtilityKind;
  durationHours: number;
}

export interface UtilityDemandItem {
  name: string;
  sector: string;
  impact_level: number;
  impact_level_label: string;
  impact_note: string;
  power_buffer_exceeded: boolean;
  water_buffer_exceeded: boolean;
}

export interface UtilityResult {
  type: "FeatureCollection";
  features: GeoJSON.Feature[];
  summary: {
    area_km2: number;
    kind: UtilityKind;
    duration_hours: number;
    source_kind: string | null;
    hazard: {
      source_kind: string; label: string;
      damage_ratio_low: number; damage_ratio_high: number;
      affected_capacity_mw_low: number | null; affected_capacity_mw_high: number | null;
      note: string;
    } | null;
    supply: {
      power: {
        counts: Record<string, number>;
        wri_capacity_mw: number | null;
        wri_fuel_mix: { fuel: string; label?: string; plants: number; capacity_mw: number | null }[];
        osm_capacity_mw: number | null;
      };
      water: { counts: Record<string, number> };
    };
    demand: {
      counts: Record<string, number>;
      assessed: UtilityDemandItem[];
      affected_population: number | null;
      population_estimated: boolean;
    };
    network: {
      power_line_km: number; power_segments: number;
      pipeline_km: number; pipeline_segments: number;
      electrified_rail_km: number; rail_segments: number;
      network_failed: boolean; rail_failed: boolean;
    };
    notes: string[];
  };
  meta: {
    bbox: UtilityBbox;
    kind: UtilityKind;
    duration_hours: number;
    source_kind: string | null;
    wri_meta: { source?: string; attribution?: string };
    counts: { supply: number; demand: number; places: number; network: number };
    sources: Record<string, string>;
    degraded: boolean;
    disclaimer: string;
  };
}

export interface UtilityState {
  bbox: UtilityBbox | null;
  setBbox: (v: UtilityBbox | null) => void;
  /** 框选模式：开启后在地图上按住左键拖拽画矩形，松开落为分析范围。 */
  drawMode: boolean;
  setDrawMode: (v: boolean) => void;

  /** 联动灾害来源（来自风暴/洪水/海啸/野火/地震推演的移交）。 */
  hazardKind: string | null;
  hazardSourceResult: unknown;
  setHazard: (kind: string, result: unknown) => void;
  clearHazard: () => void;

  params: UtilityParams;
  setParams: (v: Partial<UtilityParams>) => void;

  result: UtilityResult | null;
  loading: boolean;
  error: string;
  setResult: (v: UtilityResult | null) => void;
  setLoading: (v: boolean) => void;
  setError: (v: string) => void;

  reset: () => void;
}

export const useUtilityStore = create<UtilityState>((set) => ({
  bbox: null,
  setBbox: (bbox) => set({ bbox, drawMode: false }),
  drawMode: false,
  setDrawMode: (drawMode) => set({ drawMode }),

  hazardKind: null,
  hazardSourceResult: null,
  setHazard: (hazardKind, hazardSourceResult) => set({ hazardKind, hazardSourceResult }),
  clearHazard: () => set({ hazardKind: null, hazardSourceResult: null }),

  params: { kind: "both", durationHours: 24 },
  // 改参数后旧结果立即作废，与灾害推演工厂同一取舍
  setParams: (p) => set((s) => ({ params: { ...s.params, ...p }, result: null })),

  result: null,
  loading: false,
  error: "",
  setResult: (result) => set({ result }),
  setLoading: (loading) => set({ loading }),
  setError: (error) => set({ error }),

  reset: () => set({
    bbox: null, drawMode: false, hazardKind: null, hazardSourceResult: null,
    result: null, loading: false, error: "",
  }),
}));
