import apiClient from "./client";

export interface FxCurrency { code: string; name: string; }
export interface FxProvider { id: string; name: string; }
export interface FxCatalog {
  currencies: FxCurrency[]; providers: FxProvider[];
  currency_count?: number; provider_count?: number; fetched_at?: string;
}
export interface FxRate {
  quote: string; rate: number | null; date: string | null;
  source_count?: number; providers?: { key: string; date: string; rate: number }[]; status?: string;
}
export interface FxLatest {
  base: string; provider: string; rates: FxRate[];
  served_at?: string; source?: string; source_url?: string;
  status?: string; note?: string;
}
export interface FxObservation {
  date: string; rate: number | null; source_count?: number;
  providers?: { key: string; date: string; rate: number }[]; status?: string;
}
export interface FxHistory {
  base: string; quote: string; provider: string; rates: FxObservation[];
  served_at?: string; source?: string; source_url?: string;
  status?: string; note?: string; analysis?: Record<string, unknown>;
}
export const getFxCatalog = (signal?: AbortSignal) => apiClient.get<FxCatalog>("/economy/fx/catalog", { signal, timeout: 35000 }).then(r => r.data);
export const getFxLatest = (base: string, provider: string, signal?: AbortSignal, quotes?: string) => apiClient.get<FxLatest>("/economy/fx/latest", { params: { base, provider, quotes }, signal, timeout: 35000 }).then(r => r.data);
export const getFxHistory = (base: string, quote: string, provider: string, start: string, end: string, signal?: AbortSignal) => apiClient.get<FxHistory>("/economy/fx/history", { params: { base, quote, provider, start, end }, signal, timeout: 35000 }).then(r => r.data);
