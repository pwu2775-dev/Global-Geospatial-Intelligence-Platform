import { textOf } from "../i18n/catalog";
import { countryName } from "../i18n/catalogs/countryNames";
import { P6D_SITES_TEXT } from "../i18n/catalogs/p6dSites";
import { currentLanguage } from "../i18n/store";
import type { Language } from "../i18n/types";
import apiClient from "./client";

export interface MacroMetadataSource { source: string; url: string; status: "ok" | "unavailable"; checked_at: string; license?: string; dataset_version?: string; data_url?: string; metadata_url?: string; sha256?: string }
export interface MacroPoliticalRegime { id: number; label: string; year: number; source: string; url: string; dataset_version: string; license: string; data_url?: string; metadata_url?: string; sha256?: string }
export interface MacroCountry { code: string; name: string; flag: string | null; lon: number | null; lat: number | null; official_name?: string; iso2?: string; region?: string; income_level?: { id: string; value: string }; continents?: string[]; political_regime?: MacroPoliticalRegime | null; metadata_sources?: { continents: MacroMetadataSource; political_regime: MacroMetadataSource } }
export interface MacroIndicator { id: string; label: string; unit: string; description: string; domain?: "health" | "tech" }
export interface MacroMetric { value: number | null; period: string | null; unit: string; label: string; source: string; status: "ok" | "missing" | "failed"; note: string }
export interface MacroSnapshot { country: string; label: string; metrics: Record<string, MacroMetric>; checked_at: string }
export interface MacroCompare { indicator: string; label: string; unit: string; period: string | null; rows: { code: string; name: string; flag: string | null; value: number | null; period: string | null; status: string }[]; source: string; note: string }
export interface MacroSeries { indicator: string; label: string; country: string; unit: string; time: string[]; values: (number | null)[]; source: string; note: string; status?: "ok" | "missing" | "failed" }
export const FALLBACK_COUNTRIES: MacroCountry[] = [
  { code: "WLD", name: "全球", flag: null, lon: 0, lat: 20 },
  { code: "CHN", name: "中国", flag: "cn", lon: 104, lat: 35 },
  { code: "USA", name: "美国", flag: "us", lon: -98, lat: 39 },
  { code: "DEU", name: "德国", flag: "de", lon: 10, lat: 51 },
  { code: "JPN", name: "日本", flag: "jp", lon: 138, lat: 36 },
  { code: "SGP", name: "新加坡", flag: "sg", lon: 103.82, lat: 1.35 },
  { code: "NLD", name: "荷兰", flag: "nl", lon: 5, lat: 52 },
  { code: "GBR", name: "英国", flag: "gb", lon: -2, lat: 54 },
  { code: "FRA", name: "法国", flag: "fr", lon: 2, lat: 47 },
  { code: "IND", name: "印度", flag: "in", lon: 79, lat: 22 },
  { code: "BRA", name: "巴西", flag: "br", lon: -52, lat: -14 },
  { code: "AUS", name: "澳大利亚", flag: "au", lon: 134, lat: -25 },
  { code: "ZAF", name: "南非", flag: "za", lon: 25, lat: -30 },
];

export function macroCountryName(code: string, language: Language = currentLanguage()): string {
  if (code === "WLD") return textOf(language, P6D_SITES_TEXT.macroGlobal, "p6dSites", "macroGlobal");
  return countryName(code, language) ?? FALLBACK_COUNTRIES.find((c) => c.code === code)?.name ?? code;
}

export function localizedFallbackCountries(language: Language = currentLanguage()): MacroCountry[] {
  return FALLBACK_COUNTRIES.map((c) => ({ ...c, name: macroCountryName(c.code, language) }));
}

const cfg = (signal?: AbortSignal) => ({ signal, timeout: 45000 });
export const fetchMacroCatalog = async (signal?: AbortSignal) => (await apiClient.get<{ countries: MacroCountry[]; indicators: MacroIndicator[]; country_catalog?: {status: string; note: string} }>("/macro/catalog", cfg(signal))).data;
export const fetchMacroSnapshot = async (country: string, year: string, signal?: AbortSignal) => (await apiClient.get<MacroSnapshot>("/macro/snapshot", { ...cfg(signal), params: { country, year } })).data;
export const fetchMacroCompare = async (countries: string[], indicator: string, year: string, signal?: AbortSignal) => (await apiClient.get<MacroCompare>("/macro/compare", { ...cfg(signal), params: { countries: countries.join(","), indicator, year } })).data;
export const fetchMacroSeries = async (country: string, indicator: string, start: number, end: number, signal?: AbortSignal) => (await apiClient.get<MacroSeries>("/macro/series", { ...cfg(signal), params: { country, indicator, start, end } })).data;

export interface MacroPort { id: string; name: string; country: string; lon: number; lat: number; vessels: number | null; period: string | null }
export function macroPorts(fc: GeoJSON.FeatureCollection, lang: Language = currentLanguage()): MacroPort[] {
  return (fc.features ?? []).flatMap(f => {
    const p = f.properties ?? {}, g = f.geometry;
    if (g.type !== "Point" || !Number.isFinite(g.coordinates[0]) || !Number.isFinite(g.coordinates[1])) return [];
    const value = typeof p.vessel_count_total === "number" && Number.isFinite(p.vessel_count_total) ? p.vessel_count_total : null;
    const portName = textOf(lang, P6D_SITES_TEXT.macroUnnamedPort, "p6dSites", "macroUnnamedPort");
    return [{ id: String(p.portid ?? f.id ?? `${g.coordinates[0]},${g.coordinates[1]}`), name: String(p.portname ?? portName), country: String(p.country ?? ""), lon: g.coordinates[0], lat: g.coordinates[1], vessels: value, period: typeof p.date === "string" ? p.date : null }];
  });
}
export const fetchMacroPorts = async (signal?: AbortSignal) => macroPorts((await apiClient.get<GeoJSON.FeatureCollection>("/transport/ports/activity", { signal, timeout: 90000 })).data);

export interface MacroQuake { id: string; title: string; lon: number; lat: number; mag: number | null; time: number | null }
export const fetchMacroQuakes = async (signal?: AbortSignal): Promise<MacroQuake[]> => {
  const fc = (await apiClient.get<GeoJSON.FeatureCollection>("/osint/earthquakes", { signal, timeout: 20000, params: { period: "day", min_mag: 4 } })).data;
  const quakeEvent = textOf(currentLanguage(), P6D_SITES_TEXT.macroEarthquakeEvent, "p6dSites", "macroEarthquakeEvent");
  return (fc.features ?? []).flatMap(f => {
    if (f.geometry.type !== "Point") return [];
    const p = f.properties ?? {};
    // 原有 USGS 端点按 2.5/4.5 等分档取源；宏观明确标 M4+，再按实际震级筛选。
    if (typeof p.mag !== "number" || !Number.isFinite(p.mag) || p.mag < 4) return [];
    return [{ id: String(f.id ?? p.id ?? p.title), title: String(p.title ?? p.place ?? quakeEvent), lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], mag: typeof p.mag === "number" ? p.mag : null, time: typeof p.time === "number" ? p.time : null }];
  });
};
