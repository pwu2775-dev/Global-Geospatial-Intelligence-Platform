import { createDisasterStore } from "./disasterSimFactory";

export interface EarthquakeCatalogItem {
  id: string; name: string; year: number; magnitude: number; depth_km: number; note: string; source: string;
}

export interface EarthquakeParams {
  earthquakeId: string | null;
  magnitude: number;
  depthKm: number;
}

export interface EarthquakeResult {
  type: "FeatureCollection";
  features: GeoJSON.Feature[];
  summary: {
    intensity_rings: { level: number; radius_km: number; label: string }[];
    site_note: string;
    casualties: { exposed_population: number; fatalities: number; injuries: number };
  };
  meta: {
    epicenter: { lat: number; lon: number };
    magnitude: number; depth_km: number;
    earthquake: EarthquakeCatalogItem | null;
    elevation_m: number | null;
    epicenter_intensity: number;
    sources: { elevation: string; population: string };
    degraded: boolean;
    disclaimer: string;
  };
}

export const useEarthquakeStore = createDisasterStore<EarthquakeParams, EarthquakeResult>({
  earthquakeId: null, magnitude: 6.5, depthKm: 10,
});
