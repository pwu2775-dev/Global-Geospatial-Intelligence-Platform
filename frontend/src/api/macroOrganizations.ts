import apiClient from "./client";

export interface MacroOrganizationMember { code: string; name: string; officialName: string; flag: string | null }
export interface MacroOrganization {
  id: string; name: string; fullName: string; memberCount: number; membershipAsOf: string;
  membershipSourceUrl: string; websiteUrl: string; members: MacroOrganizationMember[];
  membershipNote?: string;
  participants?: { id: string; name: string; fullName: string; flag: string | null; websiteUrl: string }[];
}
export interface MacroOrganizationReading { value: number | null; period: string | null; status: string }
export interface MacroOrganizationMetric extends MacroOrganizationReading {
  coveredValue: number | null; unit: string; label: string; source: string; note: string;
}
export type OrganizationMetricId = "gdp" | "population" | "gdp_per_capita";
export interface MacroOrganizationSnapshot {
  organization: MacroOrganization; requestedPeriod: string; period: string | null; selectionBasis: string;
  status: string; memberCount: number; coveredCount: number; missingMembers: { code: string; name: string }[];
  metrics: Record<OrganizationMetricId, MacroOrganizationMetric>;
  members: (MacroOrganizationMember & Record<OrganizationMetricId, MacroOrganizationReading>)[];
  source: string; sourceUrl: string; sourceUrls?: { gdp: string; population: string }; aggregationMethod: string; membershipAsOf: string; checkedAt: string; note: string;
}
export const fetchMacroOrganizations = async (signal?: AbortSignal) => (await apiClient.get<{ organizations: MacroOrganization[]; minYear: number; maxYear: number }>("/macro/organizations", { signal, timeout: 45000 })).data;
export const fetchMacroOrganization = async (id: string, year: string, signal?: AbortSignal) => (await apiClient.get<MacroOrganizationSnapshot>(`/macro/organizations/${encodeURIComponent(id)}`, { signal, timeout: 90000, params: { year } })).data;
