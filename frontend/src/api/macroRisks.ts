import apiClient from "./client";

export type RiskCategory = "war" | "disease" | "natural";
export type RiskSourceKind = "official" | "research" | "news";
export interface MacroRiskEvent {
  id: string; title: string; category: RiskCategory; type: string; source: string; sourceKind: RiskSourceKind;
  eventDate: string | null; severityLabel: string | null; severityRaw: unknown; countryCode: string | null;
  lon: number | null; lat: number | null; confidence: "source-country" | "boundary" | "country-title" | "unknown";
  url: string | null; scope: "country" | "global" | "global-context";
}
export interface MacroRiskSource {
  period_id?: string; limitations_ids?: (string | null)[];
  id: string; name: string; category: RiskCategory; sourceKind: RiskSourceKind;
  status: "ok" | "partial" | "unavailable" | "unconfigured"; count: number | null;
  updatedAt: string | null; period: string; scope: string; limitations: string[];
  contextCount?: number; providerCacheSeconds?: number; latestEventDate?: string | null;
}
export interface MacroRiskCategory {
  label_id?: string;
  id: RiskCategory; label: string; count: number | null; officialCount: number | null; newsCount: number | null;
  severities: Record<string, number>; updatedAt: string | null; coverage: "complete" | "partial" | "unavailable";
  researchCount?: number | null;
}
export interface MacroRiskSnapshot {
  country: string; days: number; generatedAt: string; window: { start: string; end: string };
  events: MacroRiskEvent[]; sources: MacroRiskSource[]; categories: MacroRiskCategory[];
  analysis: { timeBins: { date: string; war: number | null; disease: number | null; natural: number | null }[]; limitations: string[]; note: string; note_id?: string; limitations_ids?: (string | null)[] };
}
export const fetchMacroRisks = async (country: string, days: number, signal?: AbortSignal): Promise<MacroRiskSnapshot> =>
  (await apiClient.get<MacroRiskSnapshot>("/macro/risks", { signal, timeout: 60000, params: { country, days } })).data;
