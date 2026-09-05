import { createDisasterStore } from "./disasterSimFactory";

export interface WildfireScenario {
  id: string; name: string; fuel_moisture_pct: number; note: string;
}

export interface WildfireParams {
  scenarioId: string | null;
  fuelMoisturePct: number;
  hours: string;
  useHistorical: boolean;
  historicalDate: string;
}

export interface WildfireResult {
  type: "FeatureCollection";
  features: GeoJSON.Feature[];
  summary: {
    spread_rates: { head_mh: number; backing_mh: number; flank_mh: number; lb_ratio: number };
    steps: { hours: number; area_km2: number }[];
    affected_places: { name: string; population: number; distance_km: number }[];
    affected_facilities: { name: string; category: string; distance_km: number }[];
    affected_population: number;
  };
  meta: {
    ignition_point: { lat: number; lon: number };
    fuel_moisture_pct: number; scenario: WildfireScenario | null;
    weather: {
      temperature_c: number; humidity: number; precipitation: number; cloud_cover: number;
      wind_speed_kmh: number; wind_from_deg: number; observed_at: string | null; mode: string;
    };
    downwind_bearing: number;
    sources: { weather: string; population: string };
    degraded: boolean;
    disclaimer: string;
  };
}

export const useWildfireStore = createDisasterStore<WildfireParams, WildfireResult>({
  scenarioId: null, fuelMoisturePct: 10, hours: "1,3,6,12",
  useHistorical: false, historicalDate: new Date(Date.now() - 86400000).toISOString().slice(0, 10),
});
