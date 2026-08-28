/** OONI network-interference analysis API client and shared DTOs. */

import apiClient from "./client";

export type OoniWindow = "24h" | "7d" | "30d";
export type OoniCategory = "web" | "im" | "circumvention";
export type OoniDetailTab = "asn" | "tests" | "domains";

export interface OoniCounts {
  ok_count: number;
  anomaly_count: number;
  confirmed_count: number;
  failure_count: number;
  measurement_count: number;
  valid_count: number;
  anomaly_rate: number | null;
  confirmed_rate: number | null;
  failure_rate: number | null;
  sample_sufficient: boolean;
}

export interface OoniMeta {
  source: string;
  license: string;
  since: string;
  until: string;
  fetched_at: string;
  stale: boolean;
}

export interface OoniCountrySummary extends OoniCounts {
  probe_cc: string;
}

export interface OoniCountriesResponse {
  countries: OoniCountrySummary[];
  totals: OoniCounts & { country_count: number; low_sample_country_count: number };
  meta: OoniMeta;
}

export interface OoniDaily extends OoniCounts {
  measurement_start_day: string;
}

export interface OoniAsn extends OoniCounts {
  probe_asn: string;
}

export interface OoniTest extends OoniCounts {
  test_name: string;
}

export interface OoniDomain extends OoniCounts {
  domain: string;
}

export interface OoniCountryDetail {
  country_code: string;
  totals: OoniCounts;
  daily: OoniDaily[];
  asns: OoniAsn[];
  tests: OoniTest[];
  domains: { available: boolean; items: OoniDomain[]; reason?: string };
  meta: OoniMeta;
}

export async function fetchOoniCountries(
  window: OoniWindow,
  category: OoniCategory,
  signal?: AbortSignal,
): Promise<OoniCountriesResponse> {
  const response = await apiClient.get<OoniCountriesResponse>("/osint/ooni/countries", {
    params: { window, category }, signal,
  });
  return response.data;
}

export async function fetchOoniCountry(
  countryCode: string,
  window: OoniWindow,
  category: OoniCategory,
  signal?: AbortSignal,
): Promise<OoniCountryDetail> {
  const cc = countryCode.toUpperCase();
  const response = await apiClient.get<OoniCountryDetail>(`/osint/ooni/country/${cc}`, {
    params: { window, category }, signal,
  });
  return response.data;
}
