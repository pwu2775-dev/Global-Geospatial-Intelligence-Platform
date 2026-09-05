import { createDisasterStore } from "./disasterSimFactory";

export interface FloodScenario {
  id: string; name: string; rise_m: number; note: string;
}

export interface FloodParams {
  scenarioId: string | null;
  riseM: number;
  radiusKm: number;
}

export interface FloodResult {
  type: "FeatureCollection";
  features: GeoJSON.Feature[];
  summary: {
    flooded_area_km2: number;
    affected_places: { name: string; population: number; flooded: boolean; depth_category: string }[];
    affected_facilities: { name: string; category: string; flooded: boolean; depth_category: string }[];
    affected_population: number;
  };
  meta: {
    center: { lat: number; lon: number };
    rise_m: number;
    scenario: FloodScenario | null;
    radius_km: number;
    base_elevation_m: number;
    sources: { elevation: string; population: string };
    degraded: boolean;
    disclaimer: string;
  };
}

export const useFloodStore = createDisasterStore<FloodParams, FloodResult>({
  scenarioId: null, riseM: 3, radiusKm: 8,
});
