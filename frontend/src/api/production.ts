import apiClient from "./client";
import type { MacroCountry, MacroCompare, MacroSeries } from "./macro";
export type ProductionFamily = "agriculture" | "industry" | "productivity";
export interface ProductionIndicator { id: string; label: string; unit: string; description: string; family: ProductionFamily; source: string; source_code: string; source_id: number; method_url: string; frequency: string }
export interface ProductionMetric extends ProductionIndicator { value: number | null; period: string | null; status: string; note?: string; previous_period?: string | null; previous_value?: number | null; annual_change?: number | null; annual_change_pct?: number | null; change_status?: string; source_last_updated?: string; source_checked_at?: string; dataset_version?: string; source_url?: string }
export interface ProductionCatalog { countries: MacroCountry[]; indicators: ProductionIndicator[]; country_catalog?: {status: string; note?: string} }
export interface ProductionSnapshot { country: string; label: string; family: ProductionFamily; metrics: Record<string, ProductionMetric>; checked_at: string }
export interface ProductionSeries extends MacroSeries { [key: string]: unknown }
export interface ProductionCompare extends MacroCompare { [key: string]: unknown }
const config = (signal?: AbortSignal) => ({signal, timeout: 60000});
export const fetchProductionCatalog = async (signal?: AbortSignal) => (await apiClient.get<ProductionCatalog>("/production/catalog", config(signal))).data;
export const fetchProductionSnapshot = async (country: string, year: string, family: ProductionFamily, signal?: AbortSignal) => (await apiClient.get<ProductionSnapshot>("/production/snapshot", {...config(signal), params: {country, year, family}})).data;
export const fetchProductionSeries = async (country: string, indicator: string, start: number, end: number, signal?: AbortSignal) => (await apiClient.get<ProductionSeries>("/production/series", {...config(signal), params: {country, indicator, start, end}})).data;
export const fetchProductionCompare = async (countries: string[], indicator: string, year: string, signal?: AbortSignal) => (await apiClient.get<ProductionCompare>("/production/compare", {...config(signal), params: {countries: countries.join(","), indicator, year}})).data;
export interface UnidoOption { c: string; lang?: {en?: string}; iso3?: string; type?: string; base_year?: string | number }
export interface UnidoCatalog { dataset: string; status: string; countries: UnidoOption[]; variables: UnidoOption[]; activities: UnidoOption[]; periods: string[]; source_publication_date?: string }
export interface UnidoSeries { dataset: string; country: string; country_name?: string; variable: string; activity: string; frequency: string; unit: string; base_year?: string | number | null; seasonally_adjusted?: boolean | string; source: string; source_url: string; source_publication_date?: string; checked_at?: string; note?: string; time: string[]; values: (number | null)[]; status: string; [key: string]: unknown }
export const fetchUnidoCatalog = async (dataset: string, signal?: AbortSignal) => (await apiClient.get<UnidoCatalog>("/production/unido/catalog", {...config(signal), params: {dataset}})).data;
export const fetchUnidoSeries = async (country: string, dataset: string, variable: string, activity: string, frequency: string, signal?: AbortSignal) => (await apiClient.get<UnidoSeries>("/production/unido/series", {...config(signal), params: {country, dataset, variable, activity, frequency, limit: dataset === "CIP" ? 10 : 24}})).data;
