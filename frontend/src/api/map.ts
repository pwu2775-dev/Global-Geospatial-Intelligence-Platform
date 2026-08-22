/** Map layers API client. */

import apiClient from "./client";
import type { MapLayersResponse, MapStylesResponse, PlaceSearchResult } from "../types";

export async function fetchMapLayers(): Promise<MapLayersResponse> {
  const response = await apiClient.get<MapLayersResponse>("/map/layers");
  return response.data;
}

export async function fetchMapStyles(): Promise<MapStylesResponse> {
  const response = await apiClient.get<MapStylesResponse>("/map/styles");
  return response.data;
}

export async function searchPlaces(
  query: string,
  limit = 10,
  signal?: AbortSignal,
): Promise<PlaceSearchResult[]> {
  const response = await apiClient.get<PlaceSearchResult[]>("/places/search", {
    params: { q: query, limit },
    signal,
  });
  return response.data;
}
