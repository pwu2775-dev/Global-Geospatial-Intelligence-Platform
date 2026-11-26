import { textOf } from "../i18n/catalog";
import { P6D_SIM_DENSITY_TEXT } from "../i18n/catalogs/p6dSim";
import { currentLanguage } from "../i18n/store";
import type { Language } from "../i18n/types";
import { createDisasterStore } from "./disasterSimFactory";

export interface AsteroidParams {
  diameterM: number;
  velocityKmS: number;
  densityKgM3: number;
  angleDeg: number;
  approachAzimuthDeg: number;
  oceanImpact: boolean;
}

export interface AsteroidCasualties {
  exposed_population: number;
  fatalities: number;
  injuries: number;
  zones: { psi: number; radius_km: number; population: number; fatalities: number; injuries: number }[];
}

export interface AsteroidResult {
  type: "FeatureCollection";
  features: GeoJSON.Feature[];
  summary: {
    diameter_m: number; velocity_km_s: number; density_kg_m3: number;
    angle_deg: number; approach_azimuth_deg: number; ocean_impact: boolean;
    mass_kg: number; energy_j: number; yield_kt: number; yield_mt: number;
    burst: "air" | "surface";
    burst_height_m: number | null;
    cloud: { cloud_base_m: number; cloud_top_m: number; cap_radius_m: number; stem_radius_m: number; estimated: boolean };
    crater: { diameter_km: number; depth_m: number } | null;
    ejecta_rings: { thickness_m: number; radius_km: number }[];
    seismic_mw: number;
    thermal_rings: { degree: number; radius_km: number }[];
    overpressure_rings: { psi: number; radius_km: number; label: string }[];
    casualties: AsteroidCasualties;
    affected_places: { name: string; kind: string; population: number; population_estimated: boolean; distance_km: number }[];
    affected_facilities: { name: string; category: string; severity: string; distance_km: number }[];
    infrastructure_outage: Record<string, { status: string; worst_severity: string | null; destroyed_count: number; total_count: number }>;
    dust_plume: {
      enabled: boolean;
      downwind_bearing_deg: number | null;
      wind_speed_kmh: number | null;
      contours: { concentration_mg_m3: number; length_km: number; width_km: number; label: string }[];
      aviation_radius_km: number;
    };
    aviation: {
      airports: { name: string; iata: string | null; distance_km: number; status: string }[];
      airports_total: number;
      aircraft: { icao24: string; callsign: string | null; altitude_m: number | null; on_ground: boolean; distance_km: number; status: string }[];
      aircraft_total: number;
      aircraft_status_counts: Record<string, number>;
    };
    marine: {
      radius_km: number;
      ships: { mmsi: number; name: string | null; type_name: string | null; sog: number | null; lat: number; lon: number; distance_km: number; status: string }[];
      ships_total: number;
      ships_matched: number;
      ship_status_counts: Record<string, number>;
    };
    notes: string[];
  };
  meta: {
    impact_point: { lat: number; lon: number };
    asteroid_id: string | null;
    weather: { visibility_factor: number; mode: string | null };
    sources: Record<string, string>;
    degraded: boolean;
    disclaimer: string;
  };
}

export interface AsteroidCatalogItem {
  id: string; name: string; diameter_m: number; velocity_km_s: number;
  density_kg_m3: number; angle_deg: number; note: string; source: string;
}

export interface DensityPreset {
  id: string; name: string; density_kg_m3: number; note: string;
}

export const DENSITY_PRESETS: DensityPreset[] = [
  { id: "icy", name: "冰质/彗星", density_kg_m3: 500, note: "强度低，更小的直径即在高空解体" },
  { id: "stony", name: "石质", density_kg_m3: 3000, note: "最常见的小行星成分" },
  { id: "iron", name: "铁质", density_kg_m3: 7800, note: "强度高，通常能到达地面成坑" },
];

const DENSITY_NAME_ID: Record<string, string> = {
  icy: "densityIcyName", stony: "densityStonyName", iron: "densityIronName",
};
const DENSITY_NOTE_ID: Record<string, string> = {
  "强度低，更小的直径即在高空解体": "densityIcyNote",
  "最常见的小行星成分": "densityStonyNote",
  "强度高，通常能到达地面成坑": "densityIronNote",
};

export function densityPresetName(preset: DensityPreset, lang: Language = currentLanguage()): string {
  const id = DENSITY_NAME_ID[preset.id];
  return id ? textOf(lang, P6D_SIM_DENSITY_TEXT[id], "p6dSim", id, preset.name) : preset.name;
}

export function densityPresetNote(preset: DensityPreset, lang: Language = currentLanguage()): string {
  const id = DENSITY_NOTE_ID[preset.note];
  return id ? textOf(lang, P6D_SIM_DENSITY_TEXT[id], "p6dSim", id, preset.note) : preset.note;
}

export const useAsteroidStore = createDisasterStore<AsteroidParams, AsteroidResult>({
  diameterM: 60, velocityKmS: 19, densityKgM3: 3000,
  angleDeg: 45, approachAzimuthDeg: 0, oceanImpact: false,
});
