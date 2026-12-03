import apiClient from "./client";
import { currentLanguage } from "../i18n/store";
import { countryName } from "../i18n/catalogs/countryNames";
import { MACRO_DATA_TEXT } from "../i18n/catalogs/macroData";
import { textOf } from "../i18n/catalog";

/** 国际组织简称的三语译名（后端 name 只给中文，fullName 给英文全称）。 */
const ORG_NAME: Record<string, { en: string; ja: string }> = {
  nato: { en: "NATO", ja: "NATO（北大西洋条約機構）" },
  eu: { en: "European Union", ja: "欧州連合（EU）" },
  apec: { en: "APEC", ja: "APEC（アジア太平洋経済協力）" },
  brics: { en: "BRICS", ja: "BRICS" },
  asean: { en: "ASEAN", ja: "ASEAN（東南アジア諸国連合）" },
  sco: { en: "Shanghai Cooperation Organisation", ja: "上海協力機構（SCO）" },
  g7: { en: "G7", ja: "G7（先進 7 か国）" },
  gcc: { en: "Gulf Cooperation Council", ja: "湾岸協力会議（GCC）" },
};
export function localizeOrg<T extends { id: string; name: string }>(o: T): T {
  const lang = currentLanguage();
  if (lang === "zh-CN") return o;
  const row = ORG_NAME[o.id];
  const withName = row ? { ...o, name: lang === "ja" ? row.ja : row.en } : o;
  const members = (withName as { members?: { code: string; name: string }[] }).members;
  const participants = (withName as { participants?: { id: string; name: string }[] }).participants;
  const loc = (list?: { code: string; name: string }[]) => list?.map((m) => ({ ...m, name: countryName(m.code, lang) ?? m.name }));
  const membershipNote = (withName as { membershipNote?: string }).membershipNote;
  const noteId = (withName as { membershipNote_id?: string }).membershipNote_id;
  return { ...withName, ...(membershipNote && noteId && MACRO_DATA_TEXT[noteId] ? { membershipNote: textOf(lang, MACRO_DATA_TEXT[noteId], "macroData", noteId) } : {}), ...(members ? { members: loc(members) } : {}), ...(participants ? { participants: participants.map((p) => ({ ...p, name: p.id in ORG_NAME ? (lang === "ja" ? ORG_NAME[p.id].ja : ORG_NAME[p.id].en) : p.name })) } : {}) } as T;
}

export interface MacroOrganizationMember { code: string; name: string; officialName: string; flag: string | null }
export interface MacroOrganization {
  id: string; name: string; fullName: string; memberCount: number; membershipAsOf: string;
  membershipSourceUrl: string; websiteUrl: string; members: MacroOrganizationMember[];
  membershipNote?: string;
  membershipNote_id?: string;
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
export const fetchMacroOrganizations = async (signal?: AbortSignal) => {
  const d = (await apiClient.get<{ organizations: MacroOrganization[]; minYear: number; maxYear: number }>("/macro/organizations", { signal, timeout: 45000 })).data;
  return { ...d, organizations: d.organizations.map(localizeOrg) };
};
export const fetchMacroOrganization = async (id: string, year: string, signal?: AbortSignal) => {
  const d = (await apiClient.get<MacroOrganizationSnapshot>(`/macro/organizations/${encodeURIComponent(id)}`, { signal, timeout: 90000, params: { year } })).data;
  const lang = currentLanguage();
  if (lang === "zh-CN") return d;
  const loc = <T extends { code: string; name: string }>(m: T): T => ({ ...m, name: countryName(m.code, lang) ?? m.name });
  const k = lang === "ja" ? "ja" : "en";
  const METRIC: Record<string, { en: [string, string]; ja: [string, string] }> = {
    gdp: { en: ["GDP", "USD"], ja: ["GDP", "米ドル"] },
    population: { en: ["Population", "people"], ja: ["人口", "人"] },
    gdp_per_capita: { en: ["GDP per capita (derived)", "USD/person"], ja: ["一人当たり GDP（推計）", "米ドル/人"] },
  };
  const metrics = Object.fromEntries(Object.entries(d.metrics).map(([id, m]) => {
    const t = METRIC[id]?.[k];
    return [id, t ? { ...m, label: t[0], unit: t[1] } : m];
  })) as typeof d.metrics;
  const m = /^按 (\d{4}-\d{2}-\d{2}) 成员名单汇总/.exec(d.note ?? "");
  const note = m
    ? (k === "ja"
      ? `${m[1]} 時点の加盟国リストで同年の世界銀行データを集計した推計値で、機関の公式総量ではありません。過去の年も現在の加盟国を使います。欠測の加盟国は 0 として補完せず、カバー小計は GDP と人口の両方に同年データがある加盟国のみを含みます。一人当たり GDP はカバー GDP ÷ カバー人口です。${d.note.includes("中华台北") ? "世界銀行は中華台北のデータを提供しませんが、21 経済体には含まれ、小計は APEC 全体の値ではありません。" : ""}`
      : `Aggregated from World Bank data for the same year using the membership list as of ${m[1]} (an estimate, not an official organization total); past years also use current members. Missing members are not filled with zero; the covered subtotal includes only members with both GDP and population for that year. GDP per capita is covered GDP divided by covered population.${d.note.includes("中华台北") ? " The World Bank has no data for Chinese Taipei; it still counts among the 21 economies, and the subtotal is not an APEC total." : ""}`)
    : d.note;
  return { ...d, note, metrics, members: d.members.map(loc), missingMembers: d.missingMembers.map(loc), organization: localizeOrg(d.organization) };
};
