import { useCatalog, useCatalog as usePanelCatalog } from "../../i18n/catalog";
import { MACRO_COUNTRY_FILTERS_TEXT } from "../../i18n/catalogs/macroCountryFiltersUi";
import { P6B_POWER_MACRO_TEXT } from "../../i18n/catalogs/p6bPowerMacro";
import { useEffect, useMemo, useState } from "react";
import type { MacroCountry } from "../../api/macro";
import { fetchMacroOrganizations, type MacroOrganization } from "../../api/macroOrganizations";
import "./macroCountryFilters.css";

export interface CountryFilters { search: string; continent: string; income: string; regime: string; organization?: string }
export const EMPTY_COUNTRY_FILTERS: CountryFilters = { search: "", continent: "", income: "", regime: "", organization: "" };
const CONTINENT_LABELS: Record<string, string> = { Africa: "continentAfrica", Asia: "continentAsia", Europe: "continentEurope", "North America": "continentNorthAmerica", "South America": "continentSouthAmerica", Oceania: "continentOceania", Antarctica: "continentAntarctica" };
const INCOME_LABELS: Record<string, string> = { HIC: "incomeHigh", UMC: "incomeUpperMiddle", LMC: "incomeLowerMiddle", LIC: "incomeLow" };
const REGIMES: Record<string, string> = { "0": "regimeClosedAutocracy", "1": "regimeElectoralAutocracy", "2": "regimeElectoralDemocracy", "3": "regimeLiberalDemocracy" };
export function filterMacroCountries(countries: MacroCountry[], filters: CountryFilters, organizations: MacroOrganization[] = []): MacroCountry[] {
  const query = filters.search.trim().toLocaleLowerCase();
  return countries.filter(country => {
    if (country.code === "WLD" && (filters.continent || filters.income || filters.regime || filters.organization)) return false;
    if (filters.organization && !organizations.find(org => org.id === filters.organization)?.members.some(member => member.code === country.code)) return false;
    if (query && ![country.name, country.official_name, country.code, country.iso2].some(value => value?.toLocaleLowerCase().includes(query))) return false;
    if (filters.continent && (filters.continent === "unknown" ? !!country.continents?.length : !country.continents?.includes(filters.continent))) return false;
    if (filters.income && (filters.income === "unknown" ? !!INCOME_LABELS[country.income_level?.id ?? ""] : country.income_level?.id !== filters.income)) return false;
    if (filters.regime && (filters.regime === "unknown" ? !!country.political_regime : String(country.political_regime?.id) !== filters.regime)) return false;
    return true;
  });
}

export default function MacroCountryFilters({ countries, onChange, activeCountry }: { countries: MacroCountry[]; onChange: (codes: string[]) => void; activeCountry?: string }) {
  const tx = usePanelCatalog(MACRO_COUNTRY_FILTERS_TEXT, "macroCountryFiltersUi");
  const tp = useCatalog(P6B_POWER_MACRO_TEXT, "p6bPowerMacro");
  const [organizations, setOrganizations] = useState<MacroOrganization[]>([]);
  const [directoryRetry, setDirectoryRetry] = useState(0), [directoryError, setDirectoryError] = useState(false);
  useEffect(() => { const c = new AbortController(); setDirectoryError(false); fetchMacroOrganizations(c.signal).then(data => { if (!c.signal.aborted) setOrganizations(data.organizations); }).catch(() => { if (!c.signal.aborted) setDirectoryError(true); }); return () => c.abort(); }, [directoryRetry]);
  const [filters, setFilters] = useState<CountryFilters>(EMPTY_COUNTRY_FILTERS);
  const candidates = useMemo(() => filterMacroCountries(countries, filters, organizations), [countries, filters, organizations]);
  const codes = useMemo(() => candidates.map(country => country.code), [candidates]);
  useEffect(() => { onChange(codes); }, [codes, onChange]);
  const set = (key: keyof CountryFilters, value: string) => setFilters(current => ({ ...current, [key]: value }));
  const politicalYears = [...new Set(candidates.flatMap(country => country.political_regime ? [country.political_regime.year] : []))].sort((a, b) => a - b);
  const politicalVersions = [...new Set(candidates.flatMap(country => country.political_regime ? [`${country.political_regime.source} / ${country.political_regime.dataset_version}`] : []))];
  const politicalAvailable = countries.some(country => country.metadata_sources?.political_regime.status === "ok");
  const continentAvailable = countries.some(country => country.continents?.length);
  return <details className="macro-country-filters">
    <summary>{tp("countryFilterTitle")} <span>{tp("candidateCount", { shown: candidates.length, total: countries.length })}</span></summary>
    <div className="macro-country-filter-fields">
      <label>{tx("searchCountry")}<input aria-label={tx("searchCountry")} value={filters.search} onChange={event => set("search", event.target.value)} placeholder={tx("nameIsoCode")} /></label>
      <label>{tx("continent")}<select aria-label={tx("messageFilterByContinent")} value={filters.continent} onChange={event => set("continent", event.target.value)}><option value="">{tx("allContinents")}</option>{Object.entries(CONTINENT_LABELS).map(([id, label]) => <option key={id} value={id}>{tp(label)}</option>)}<option value="unknown">{tx("geographicClassificationMissing")}</option></select></label>
      <label>{tx("incomeGroupDevelopmentReference")}<select aria-label={tx("filterByIncomeGroup")} value={filters.income} onChange={event => set("income", event.target.value)}><option value="">{tx("allIncomeGroups")}</option>{Object.entries(INCOME_LABELS).map(([id, label]) => <option key={id} value={id}>{tp(label)}</option>)}<option value="unknown">{tx("incomeGroupMissing")}</option></select></label>
      <label>{tx("thirdPartyPoliticalRegimeClassification")}<select aria-label={tx("filterByPoliticalRegime")} value={filters.regime} onChange={event => set("regime", event.target.value)}><option value="">{tx("allRegimes")}</option>{Object.entries(REGIMES).map(([id, label]) => <option key={id} value={id}>{tp(label)}</option>)}<option value="unknown">{tx("researchDataMissing")}</option></select></label>
      <label>{tx("organizationCollaborationMechanism")}<select aria-label={tx("filterByOrganizationMember")} value={filters.organization ?? ""} disabled={!organizations.length} onChange={event => set("organization", event.target.value)}><option value="">{tx("allRegions")}</option>{organizations.map(org => <option value={org.id} key={org.id}>{org.name}</option>)}</select></label>
      <button type="button" onClick={() => setFilters({ ...EMPTY_COUNTRY_FILTERS })}>{tx("resetFilters")}</button>
    </div>
    <p>{tx("incomeGroupWorldBankClassification")}</p>
    {directoryError && <p>{tx("organizationDirectoryNotAvailable")}<button type="button" onClick={() => setDirectoryRetry(value => value + 1)}>{tx("retryOrganizationDirectory")}</button></p>}
    <p>{tx("continentBased") + " "} <a href="https://github.com/mledoze/countries" target="_blank" rel="noreferrer">{tp("mledozeClassification")}</a>{tp("crossContinentNote")}{!continentAvailable && tp("continentMetadataUnavailable")}</p>
    <p>{tp("politicalRegimeIntro")}<a href="https://ourworldindata.org/grapher/political-regime" target="_blank" rel="noreferrer">{tp("owidMethodSource")}</a>{tp("researchClassificationNote")}{filters.regime && tp("candidateYearInfo", { years: politicalYears.join("、") || tp("noObservations"), versions: politicalVersions.join("；") })}{!politicalAvailable && tp("regimeSourceUnavailable")}</p>
    {activeCountry && !codes.includes(activeCountry) && <p className="macro-country-filter-note" role="status">{tp("activeCountryOutside", { name: countries.find(country => country.code === activeCountry)?.name ?? activeCountry })}</p>}
    {candidates.length === 0 && <p role="status">{tx("noMatchingCountries")}</p>}
  </details>;
}
