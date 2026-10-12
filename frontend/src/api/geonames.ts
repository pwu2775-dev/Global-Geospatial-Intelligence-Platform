import apiClient from "./client";

export interface GeoNamesPlace {
  geoname_id: number;
  name: string | null;
  toponym_name: string | null;
  ascii_name: string | null;
  country_code: string | null;
  country_name: string | null;
  admin_code: string | null;
  admin_name: string | null;
  latitude: number | null;
  longitude: number | null;
  population: number | null;
  elevation_m: number | null;
  feature_class: string | null;
  feature_code: string | null;
  timezone?: string | null;
  timezone_offset?: number | null;
}

export interface GeoNamesResponse {
  enabled: boolean;
  results: GeoNamesPlace[];
  count: number;
  total_results?: number | null;
  start_row?: number;
  limit?: number;
  next_start_row?: number | null;
  feature?: GeoNamesPlace | null;
  attribution?: string;
  note?: string;
  error?: string;
}

const TIMEOUT = 20000;

export async function searchGeoNames(params: {
  q: string; limit?: number; startRow?: number; country?: string; featureClass?: string; language?: string;
}, signal?: AbortSignal): Promise<GeoNamesResponse> {
  return (await apiClient.get<GeoNamesResponse>("/geonames/search", { params, signal, timeout: TIMEOUT })).data;
}

export async function findNearbyGeoNames(params: {
  lat: number; lon: number; radius_km?: number; limit?: number; language?: string;
}, signal?: AbortSignal): Promise<GeoNamesResponse> {
  return (await apiClient.get<GeoNamesResponse>("/geonames/nearby", { params, signal, timeout: TIMEOUT })).data;
}

export async function getGeoNamesFeature(id: number, language = "local", signal?: AbortSignal): Promise<GeoNamesResponse> {
  return (await apiClient.get<GeoNamesResponse>(`/geonames/features/${id}`, {
    params: { language }, signal, timeout: TIMEOUT,
  })).data;
}
