import { createDisasterStore } from "./disasterSimFactory";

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

export const useEvacuationStore = createDisasterStore<EvacuationParams, EvacuationResult>({
  radiusKm: 3, searchRadiusKm: 15, historicalDate: null,
});
