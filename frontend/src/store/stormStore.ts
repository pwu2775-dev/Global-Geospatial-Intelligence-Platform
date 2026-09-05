import { createDisasterStore } from "./disasterSimFactory";

export interface StormParams {
  maxWindKmh: number;
  radiusOfMaxWindKm: number;
  stormBearingDeg: number;
  forwardSpeedKmh: number;
}

export interface StormResult {
  type: "FeatureCollection";
  features: GeoJSON.Feature[];
  summary: {
    category: number;
    category_label: string;
    wind_radii: { threshold: string; radius_km: number }[];
    storm_surge_m: { low: number; high: number };
    precipitation_estimate_mm: number;
  };
  meta: {
    center: { lat: number; lon: number };
    max_wind_kmh: number; radius_of_max_wind_km: number;
    storm_bearing_deg: number; forward_speed_kmh: number;
    sources: Record<string, never>;
    degraded: boolean;
    disclaimer: string;
  };
}

export const useStormStore = createDisasterStore<StormParams, StormResult>({
  maxWindKmh: 150, radiusOfMaxWindKm: 40, stormBearingDeg: 0, forwardSpeedKmh: 20,
});
