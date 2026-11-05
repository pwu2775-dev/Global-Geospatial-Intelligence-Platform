/**
 * 推演模拟（左侧「模拟」面板）的状态：当前推演类型、爆心、武器参数与结果。
 *
 * 与 analysisStore 分开：统计分析是"对现有实时数据做二次计算"，推演是
 * "对一个假设事件做后果建模"，两者的生命周期、参数语义、结果结构都不相干，
 * 塞进同一个 store 只会让两边都变难读。
 */

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { EFFECT_ORDER } from "../utils/nuclearSim";

export type SimKind = "nuclear" | "earthquake" | "flood" | "tsunami" | "wildfire" | "storm" | "evacuation" | "utility" | "asteroid";
export type BurstType = "air" | "surface";

export interface Weapon {
  id: string;
  name: string;
  country: string;
  year?: number;
  yield_kt: number;
  fission_fraction: number;
  category: string;
  note: string;
  source: string;
}

export interface CasualtyZone {
  psi: number;
  radius_km: number;
  population: number;
  fatalities: number;
  injuries: number;
}

export interface NuclearSummary {
  cloud: {
    cloud_base_m: number;
    cloud_top_m: number;
    cap_radius_m: number;
    stem_radius_m: number;
    estimated: boolean;
    source: string;
  };
  fireball: { radius_km: number };
  crater: { radius_km: number; depth_m: number };
  overpressure: { psi: number; radius_km: number; label: string }[];
  thermal: { degree: number; radius_km: number; label: string }[];
  radiation: { rem: number; radius_km: number; label: string }[];
  fallout: { dose_rate: number; length_km: number; width_km: number; note: string }[];
  casualties: { exposed_population: number; fatalities: number; injuries: number; zones: CasualtyZone[] };
  facilities: {
    name: string; category: string; kind: string; distance_km: number; lat: number; lon: number;
    terrain_shielded: boolean; damage_severity: string; damage_psi_band: number | null;
  }[];
  facility_count: number;
  places: {
    name: string; kind: string; population: number; population_estimated: boolean; distance_km: number;
    terrain_shielded: boolean; population_exposed: number;
  }[];
  fire_risk: { score: number; level: string };
  infrastructure_outage: Record<"power" | "water" | "telecom", {
    status: string; worst_severity: string | null; destroyed_count: number; total_count: number;
  }>;
}

export interface NuclearMeta {
  ground_zero: { lat: number; lon: number };
  yield_kt: number;
  burst: BurstType;
  effective_burst: BurstType;
  fission_fraction: number;
  weapon: Weapon | null;
  elevation_m: number | null;
  weather: {
    temperature_c: number; humidity: number; precipitation: number; cloud_cover: number;
    wind_speed_kmh: number; wind_from_deg: number; observed_at: string | null; mode: string;
  };
  visibility_factor: number;
  downwind_bearing: number;
  optimum_burst_height_m: number;
  burst_height_m: number;
  peak_terrain_relief_m: number | null;
  terrain_obstructs_burst: boolean;
  sources: { weather: string; elevation: string; population: string; terrain_shielding: string };
  degraded: boolean;
  disclaimer: string;
}

export interface NuclearResult {
  type: "FeatureCollection";
  features: GeoJSON.Feature[];
  max_radius_km: number;
  summary: NuclearSummary;
  meta: NuclearMeta;
}

interface SimulationState {
  activeSim: SimKind | null;
  setActiveSim: (v: SimKind | null) => void;

  /** 爆心；null 表示尚未选取，面板会提示先在地图上取点。 */
  groundZero: { lat: number; lon: number } | null;
  setGroundZero: (v: { lat: number; lon: number } | null) => void;
  /** 取点模式：开启后地图的下一次点击落为爆心，其它点击交互暂时让位。 */
  pickMode: boolean;
  setPickMode: (v: boolean) => void;

  weaponId: string | null;
  yieldKt: number;
  burst: BurstType;
  /** 自定义空爆高度(m)；null 表示用后端算出的对 5psi 最优高度，仅对 burst=air 有意义。 */
  burstHeightM: number | null;
  useHistorical: boolean;
  historicalDate: string;
  setWeaponId: (v: string | null) => void;
  setYieldKt: (v: number) => void;
  setBurst: (v: BurstType) => void;
  setBurstHeightM: (v: number | null) => void;
  setUseHistorical: (v: boolean) => void;
  setHistoricalDate: (v: string) => void;

  weapons: Weapon[];
  setWeapons: (v: Weapon[]) => void;

  result: NuclearResult | null;
  loading: boolean;
  error: string;
  setResult: (v: NuclearResult | null) => void;
  setLoading: (v: boolean) => void;
  setError: (v: string) => void;

  /** 范围文字与真实高度爆云只控制展示，不改变/清空推演结果。 */
  showEffectLabels: boolean;
  showCloudHeight: boolean;
  setShowEffectLabels: (v: boolean) => void;
  setShowCloudHeight: (v: boolean) => void;

  /** 各效应大类的显示开关——沉降羽流跨度可达数百公里，常需要单独关掉。 */
  visibleEffects: Set<string>;
  toggleEffect: (kind: string) => void;

  reset: () => void;
}

export const useSimulationStore = create<SimulationState>()(persist((set) => ({
  activeSim: null,
  setActiveSim: (activeSim) => set({ activeSim }),

  groundZero: null,
  setGroundZero: (groundZero) => set({ groundZero, pickMode: false }),
  pickMode: false,
  setPickMode: (pickMode) => set({ pickMode }),

  weaponId: "w87",
  yieldKt: 300,
  burst: "air",
  burstHeightM: null,
  useHistorical: false,
  historicalDate: new Date(Date.now() - 86400000).toISOString().slice(0, 10),
  // 换型号时结果立即作废：留着旧结果会让人以为图上画的就是新选的型号
  setWeaponId: (weaponId) => set({ weaponId, result: null }),
  setYieldKt: (yieldKt) => set({ yieldKt, weaponId: null, result: null }),
  setBurst: (burst) => set({ burst, result: null }),
  setBurstHeightM: (burstHeightM) => set({ burstHeightM, result: null }),
  setUseHistorical: (useHistorical) => set({ useHistorical, result: null }),
  setHistoricalDate: (historicalDate) => set({ historicalDate, result: null }),

  weapons: [],
  setWeapons: (weapons) => set({ weapons }),

  result: null,
  loading: false,
  error: "",
  setResult: (result) => set({ result }),
  setLoading: (loading) => set({ loading }),
  setError: (error) => set({ error }),

  showEffectLabels: false,
  showCloudHeight: false,
  setShowEffectLabels: (showEffectLabels) => set({ showEffectLabels }),
  setShowCloudHeight: (showCloudHeight) => set({ showCloudHeight }),

  visibleEffects: new Set(EFFECT_ORDER),
  toggleEffect: (kind) => set((s) => {
    const next = new Set(s.visibleEffects);
    if (next.has(kind)) next.delete(kind); else next.add(kind);
    return { visibleEffects: next };
  }),

  reset: () => set({
    activeSim: null, groundZero: null, pickMode: false,
    result: null, loading: false, error: "",
  }),
}), {
  name: "ggip-simulation-settings",
  version: 1,
  // 只固化"地图上是否显示范围文字"这一个展示偏好；爆心/当量/推演结果等
  // 全是会话内的临时状态，刷新页面后理应清空，不该跟着这个开关一起持久化。
  partialize: (s) => ({ showEffectLabels: s.showEffectLabels }) as any,
}));
