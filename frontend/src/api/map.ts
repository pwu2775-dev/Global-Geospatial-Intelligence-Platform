/** Map layers API client. */

import apiClient from "./client";
import type {
  MapLayersResponse,
  MapStylesResponse,
  PlaceSearchResult,
  SearchAllResponse,
} from "../types";

export async function fetchMapLayers(): Promise<MapLayersResponse> {
  const response = await apiClient.get<MapLayersResponse>("/map/layers");
  return response.data;
}

export async function fetchMapStyles(): Promise<MapStylesResponse> {
  const response = await apiClient.get<MapStylesResponse>("/map/styles");
  return response.data;
}

/** 历史空间检索（OpenHistoricalMap）：结果带 period 有效期。 */
export async function searchHistoricalPlaces(
  query: string,
  opts: Omit<SearchPlacesOptions, "sources"> = {},
): Promise<PlaceSearchResult[]> {
  const { limit = 10, signal, language, viewbox, bounded } = opts;
  const response = await apiClient.get<PlaceSearchResult[]>("/places/search-historical", {
    params: { q: query, limit, language, viewbox: viewbox?.join(","), bounded: bounded && viewbox ? true : undefined },
    signal,
  });
  return response.data;
}

export interface SearchPlacesOptions {
  limit?: number;
  signal?: AbortSignal;
  /** Accept-Language 回退链，如 "zh-CN,zh,en"。 */
  language?: string;
  /** [min_lon, min_lat, max_lon, max_lat]：有此值时用于结果排序偏向或硬限定。 */
  viewbox?: [number, number, number, number];
  /** true 时把 viewbox 当硬限定（仅当前视图检索），否则只作排序偏向。 */
  bounded?: boolean;
}

export async function searchPlaces(
  query: string,
  opts: SearchPlacesOptions = {},
): Promise<PlaceSearchResult[]> {
  const { limit = 10, signal, language, viewbox, bounded } = opts;
  const response = await apiClient.get<PlaceSearchResult[]>("/places/search", {
    params: {
      q: query,
      limit,
      language,
      viewbox: viewbox?.join(","),
      bounded: bounded && viewbox ? true : undefined,
    },
    signal,
  });
  return response.data;
}

export interface SearchPlacesOptions {
  limit?: number;
  signal?: AbortSignal;
  /** Accept-Language 回退链，如 "zh-CN,zh,en"。 */
  language?: string;
  /** [min_lon, min_lat, max_lon, max_lat]：有此值时用于结果排序偏向或硬限定。 */
  viewbox?: [number, number, number, number];
  /** true 时把 viewbox 当硬限定（仅当前视图检索），否则只作排序偏向。 */
  bounded?: boolean;
  /** 逗号分隔的搜索源：nominatim,photon,geonames,opencage；仅 /search-all 使用。 */
  sources?: string;
}

export interface SearchPlacesAllOptions extends SearchPlacesOptions {}

export async function searchPlacesAll(
  query: string,
  opts: SearchPlacesAllOptions = {},
): Promise<SearchAllResponse> {
  const { limit = 10, signal, language, viewbox, bounded, sources } = opts;
  const response = await apiClient.get<SearchAllResponse>("/places/search-all", {
    params: {
      q: query,
      limit,
      language,
      viewbox: viewbox?.join(","),
      bounded: bounded && viewbox ? true : undefined,
      sources,
    },
    signal,
  });
  return response.data;
}
