import { create } from "zustand";
import type { DisasterSimState } from "./disasterSimFactory";
import type { CandidateSafety, HazardKind } from "../utils/evacuationHazard";

export type EvacuationCategory = "shelter" | "plaza" | "station" | "airport" | "highway";

export interface EvacuationParams {
  radiusKm: number;
  searchRadiusKm: number;
  /** UTC 日期 YYYY-MM-DD；null 取实时气象 */
  historicalDate: string | null;
}

export interface EvacuationWeather {
  temperature_c: number;
  humidity: number;
  precipitation: number;
  cloud_cover: number;
  wind_speed_kmh: number;
  wind_from_deg: number;
  observed_at: string | null;
  mode: "current" | "archive" | "default";
}

export interface EvacuationCandidate {
  category: EvacuationCategory;
  name: string;
  lat: number;
  lon: number;
  distance_km: number;
  profile: "walking" | "driving";
  routed: boolean;
  duration_s: number;
  weather_note: string;
  safety?: CandidateSafety;
  safety_reason?: string;
  hazard_at_destination?: "lethal" | "severe" | "moderate" | "light" | null;
  /** 按严重等级择要显示的穿越危险区；`null` 表示**未知**（该候选没有真实路由几何），
   *  与空数组表示的「未穿越」含义完全不同。 */
  route_crosses?: { label: string; severity: "lethal" | "severe" | "moderate" | "light" }[] | null;
  /** 实际穿越的危险区总条数（同心环灾害下可能远多于展示条数）。 */
  route_crosses_count?: number | null;
  route_worst_severity?: "lethal" | "severe" | "moderate" | "light" | null;
  in_time?: boolean | null;
  time_margin_s?: number | null;
}

export interface EvacuationHazardSummary {
  kind: HazardKind;
  label: string;
  zone_count: number;
  origin_in_hazard: "lethal" | "severe" | "moderate" | "light" | null;
  deadline_s: number | null;
  /** 危险是否已经作用在起点上（瞬时效应）。为 true 时不存在撤离时间窗，
   *  各候选的 in_time 一律为 null——不能显示成「来不及」。 */
  hazard_already_present: boolean;
  /** 时间窗的口径说明（时间步多边形给出的是上界，实际可能更早抵达）。 */
  deadline_note: string | null;
  advisory: string;
  safe_candidate_count: number;
  unsafe_candidate_count: number;
}

export interface EvacuationResult {
  type: "FeatureCollection";
  features: GeoJSON.Feature[];
  summary: {
    population_estimate: number;
    population_estimated: boolean;
    weather: EvacuationWeather;
    by_category: Record<EvacuationCategory, EvacuationCandidate[]>;
    best_overall: EvacuationCandidate | null;
    hazard?: EvacuationHazardSummary;
  };
  meta: {
    origin: { lat: number; lon: number };
    radius_km: number;
    search_radius_km: number;
    category_names: Record<EvacuationCategory, string>;
    sources: Record<string, string>;
    degraded: boolean;
    disclaimer: string;
  };
}

interface EvacuationState extends DisasterSimState<EvacuationParams, EvacuationResult> {
  /** 当前挂接的灾害结果只以 kind 标识；几何始终从对应 store 的当前 result 读取。 */
  hazardKind: HazardKind | null;
  setHazardKind: (kind: HazardKind | null) => void;
  /** 仅用于失效判断的当前灾害 result 引用；不序列化也不作为请求数据。 */
  hazardSourceResult: object | null;
  setHazardSourceResult: (result: object | null) => void;
}

const defaultParams: EvacuationParams = { radiusKm: 3, searchRadiusKm: 15, historicalDate: null };

export const useEvacuationStore = create<EvacuationState>((set) => ({
  groundZero: null,
  setGroundZero: (groundZero) => set({ groundZero, pickMode: false, result: null }),
  pickMode: false,
  setPickMode: (pickMode) => set({ pickMode }),
  params: defaultParams,
  setParams: (params) => set((state) => ({ params: { ...state.params, ...params }, result: null })),
  result: null,
  loading: false,
  error: "",
  setResult: (result) => set({ result }),
  setLoading: (loading) => set({ loading }),
  setError: (error) => set({ error }),
  stepValue: null,
  setStepValue: (stepValue) => set({ stepValue }),
  hazardKind: null,
  setHazardKind: (hazardKind) => set({ hazardKind, result: null, hazardSourceResult: null }),
  hazardSourceResult: null,
  setHazardSourceResult: (hazardSourceResult) => set({ hazardSourceResult }),
  reset: () => set({
    groundZero: null, pickMode: false, result: null, loading: false, error: "", stepValue: null, hazardKind: null, hazardSourceResult: null,
  }),
}));
