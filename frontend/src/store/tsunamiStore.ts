import { createDisasterStore } from "./disasterSimFactory";

export interface TsunamiCatalogItem {
  id: string; name: string; year: number; magnitude: number | null; depth_km: number | null;
  is_undersea: boolean; note: string; source: string;
}

export interface TsunamiParams {
  tsunamiId: string | null;
  magnitude: number;
  depthKm: number;
  isUndersea: boolean;
}

export interface TsunamiResult {
  type: "FeatureCollection";
  features: GeoJSON.Feature[];
  summary: {
    nearfield_runup_m: number;
    tsunami_magnitude: number;
    produces_tsunami: boolean;
    runup_estimates: { distance_km: number; runup_m: number; warning_level: string }[];
    note: string | null;
  };
  meta: {
    epicenter: { lat: number; lon: number };
    magnitude: number | null; depth_km: number; is_undersea: boolean;
    tsunami: TsunamiCatalogItem | null;
    assumed_ocean_depth_m: number;
    sources: Record<string, never>;
    degraded: boolean;
    disclaimer: string;
  };
}

export const useTsunamiStore = createDisasterStore<TsunamiParams, TsunamiResult>({
  tsunamiId: null, magnitude: 8.5, depthKm: 20, isUndersea: true,
});
