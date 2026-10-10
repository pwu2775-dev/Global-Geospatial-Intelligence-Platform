/**
 * 「能源」面板扩展块的数据接口：油气/燃料、全球能源结构、点位可再生资源。
 *
 * 字段名与结构**严格对齐** `backend/app/api/v1/power.py` 的实际返回（不臆造字段）。
 * 超时口径：`/power/world/*` 与 `/power/resource` 为 45000，其余 30000。
 */

import apiClient from "./client";

const T30 = 30000;
const T45 = 45000;

// ── /power/fuels/*（美国化石能源，需 EIA 密钥）────────────────────────────────
export interface SeriesPoint { period: string; value: number; }
export interface FuelLatest { period: string; value: number; units: string | null; }
/** 单项要么给出 `latest` + `series`，要么给出 `error`（三项互不影响）。 */
export interface FuelMetric { latest?: FuelLatest; series?: SeriesPoint[]; error?: string; }
export interface UsFuelsResponse {
  enabled: boolean;
  note?: string;
  attribution?: string;
  natural_gas_storage?: FuelMetric;
  crude_production?: FuelMetric;
  coal_production?: FuelMetric;
}
export interface FuelImportOrigin { origin: string; quantity_kbbl: number; share_pct: number; }
export interface FuelImportsResponse {
  enabled: boolean;
  note?: string;
  error?: string;
  attribution?: string;
  range?: { start: string | null; end: string | null };
  total_kbbl?: number;
  origins?: FuelImportOrigin[];
}

// ── /economy/energy（既有端点，复用：WTI/Brent/亨利港价格）────────────────────
export interface EnergyPrice {
  id: string;
  name: string;
  unit: string;
  value: number;
  date: string;
  prev?: number | null;
  change?: number | null;
}
export interface EnergyPricesResponse {
  enabled: boolean;
  prices: EnergyPrice[];
  note?: string;
  count?: number;
  source?: string;
}

// ── /power/world/*（EIA 国际口径）────────────────────────────────────────────
export interface WorldCountry { id: string; name: string; }
export interface WorldCountriesResponse {
  enabled: boolean;
  note?: string;
  error?: string;
  countries: WorldCountry[];
  attribution?: string;
}
export interface WorldEnergyMixItem {
  fuel: string;
  label: string;
  value: number | null;
  unit: string;
  /** 仅在五类同一单位(quadrillion Btu)内部计算；缺值时为 null。 */
  share_pct: number | null;
}
export interface WorldEnergyResponse {
  enabled: boolean;
  note?: string;
  error?: string;
  country?: string;
  activity?: string;
  activity_name?: string;
  year?: number | null;
  mix?: WorldEnergyMixItem[];
  primary_energy?: { unit: string; series: { year: number; value: number }[] };
  attribution?: string;
}

// ── /power/world/owid/*（OWID 全球能源，免密钥。缺失就是 null，绝不写 0）─────
export interface OwidCountry {
  iso: string;
  country: string;
  latest_year: number;
  primary_energy: number | null;
  population: number | null;
}
export interface OwidCountriesResponse {
  error?: string;
  countries: OwidCountry[];
  meta?: Record<string, unknown>;
}
export interface OwidMixSuffix {
  consumption?: number | null;
  electricity?: number | null;
  share_energy?: number | null;
  share_elec?: number | null;
  per_capita?: number | null;
}
export interface OwidYearRow {
  country: string;
  iso: string;
  year: number;
  is_country: boolean;
  population: number | null;
  gdp: number | null;
  primary_energy: number | null;
  electricity_generation: number | null;
  electricity_demand: number | null;
  energy_per_capita: number | null;
  energy_per_gdp: number | null;
  carbon_intensity_elec: number | null;
  mix: Record<string, OwidMixSuffix>;
}
export interface OwidSeriesResponse {
  found: boolean;
  iso: string;
  country?: string;
  years?: OwidYearRow[];
  range?: { start: number; end: number };
  attribution?: string;
  error?: string;
  meta?: Record<string, unknown>;
}
export interface OwidCompareValue {
  iso: string;
  country: string | null;
  year: number;
  metric: string;
  value: number | null;
  mix: Record<string, OwidMixSuffix> | null;
}
export interface OwidCompareResponse {
  found: boolean;
  metric: string;
  year: number;
  values: OwidCompareValue[];
  error?: string;
  meta?: Record<string, unknown>;
}

// ── /power/world/wb（World Bank 能源指标，免密钥）────────────────────────────
export interface WorldBankValue {
  iso: string;
  country: string;
  year: string;
  value: number;
  unit: string;
}
export interface WorldBankResponse {
  indicator?: { id: string; name: string; unit: string };
  values: WorldBankValue[];
  attribution?: string;
  note?: string;
}

// ── /power/resource（NASA POWER 气候态 + Global Solar Atlas，免密钥）────────
export interface NasaPowerData {
  elevation_m: number | null;
  annual: Record<string, number | null>;
  units: Record<string, string | null>;
  labels: Record<string, string | null>;
  sources: string[];
  period: string | null;
  note: string;
}
export interface SolarLayerInfo {
  unit: string | null;
  method: string | null;
  period: string | null;
  updated: string | null;
  version: string | null;
  sources: string[] | null;
}
export interface SolarAtlasData {
  annual: Record<string, number | null>;
  labels: Record<string, string | null>;
  layers: Record<string, SolarLayerInfo>;
  note: string;
}
export interface RenewableErrors { power?: string; solar_atlas?: string; }
export interface RenewableResourceResponse {
  lat: number;
  lon: number;
  power: NasaPowerData | null;
  solar_atlas: SolarAtlasData | null;
  errors: RenewableErrors;
  available: boolean;
  attribution?: string;
  error?: string;
}

export async function fetchUsFuels(signal?: AbortSignal): Promise<UsFuelsResponse> {
  return (await apiClient.get<UsFuelsResponse>("/power/fuels/us", { signal, timeout: T30 })).data;
}

export async function fetchFuelImports(
  params: { months?: number; limit?: number }, signal?: AbortSignal,
): Promise<FuelImportsResponse> {
  return (await apiClient.get<FuelImportsResponse>("/power/fuels/imports", {
    params, signal, timeout: T30,
  })).data;
}

/** 复用既有 `/economy/energy`（EIA 价格），不重新实现后端。 */
export async function fetchEnergyPrices(signal?: AbortSignal): Promise<EnergyPricesResponse> {
  return (await apiClient.get<EnergyPricesResponse>("/economy/energy", { signal, timeout: T30 })).data;
}

export async function fetchWorldCountries(signal?: AbortSignal): Promise<WorldCountriesResponse> {
  return (await apiClient.get<WorldCountriesResponse>("/power/world/countries", {
    signal, timeout: T45,
  })).data;
}

export async function fetchWorldEnergy(
  params: { country: string; activity: "1" | "2" }, signal?: AbortSignal,
): Promise<WorldEnergyResponse> {
  return (await apiClient.get<WorldEnergyResponse>("/power/world/energy", {
    params, signal, timeout: T45,
  })).data;
}

export async function fetchOwidCountries(signal?: AbortSignal): Promise<OwidCountriesResponse> {
  return (await apiClient.get<OwidCountriesResponse>("/power/world/owid/countries", {
    signal, timeout: T45,
  })).data;
}

export async function fetchOwidSeries(
  params: { iso: string; start?: number; end?: number }, signal?: AbortSignal,
): Promise<OwidSeriesResponse> {
  return (await apiClient.get<OwidSeriesResponse>("/power/world/owid/series", {
    params, signal, timeout: T45,
  })).data;
}

export async function fetchOwidCompare(
  params: { isos: string[]; year: number; metric?: string }, signal?: AbortSignal,
): Promise<OwidCompareResponse> {
  return (await apiClient.get<OwidCompareResponse>("/power/world/owid/compare", {
    params: { isos: params.isos.join(","), year: params.year, metric: params.metric ?? "primary_energy" },
    signal, timeout: T45,
  })).data;
}

export async function fetchWorldBankEnergy(
  params: { countries: string[]; indicator: string }, signal?: AbortSignal,
): Promise<WorldBankResponse> {
  return (await apiClient.get<WorldBankResponse>("/power/world/wb", {
    params: { countries: params.countries.join(";"), indicator: params.indicator },
    signal, timeout: T45,
  })).data;
}

export async function fetchRenewableResource(
  params: { lat: number; lon: number }, signal?: AbortSignal,
): Promise<RenewableResourceResponse> {
  return (await apiClient.get<RenewableResourceResponse>("/power/resource", {
    params, signal, timeout: T45,
  })).data;
}
