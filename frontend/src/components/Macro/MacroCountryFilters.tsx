import { useEffect, useMemo, useState } from "react";
import type { MacroCountry } from "../../api/macro";
import { fetchMacroOrganizations, type MacroOrganization } from "../../api/macroOrganizations";
import "./macroCountryFilters.css";

export interface CountryFilters { search: string; continent: string; income: string; regime: string; organization?: string }
export const EMPTY_COUNTRY_FILTERS: CountryFilters = { search: "", continent: "", income: "", regime: "", organization: "" };
const CONTINENT_LABELS: Record<string, string> = { Africa: "非洲", Asia: "亚洲", Europe: "欧洲", "North America": "北美洲", "South America": "南美洲", Oceania: "大洋洲", Antarctica: "南极洲" };
const INCOME_LABELS: Record<string, string> = { HIC: "高收入", UMC: "中高收入", LMC: "中低收入", LIC: "低收入" };
const REGIMES: Record<string, string> = { "0": "封闭型威权体制", "1": "选举型威权体制", "2": "选举民主", "3": "自由民主" };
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
    <summary>国家筛选 <span>{candidates.length} / {countries.length} 个候选</span></summary>
    <div className="macro-country-filter-fields">
      <label>搜索国家<input aria-label="搜索国家" value={filters.search} onChange={event => set("search", event.target.value)} placeholder="名称 / ISO 代码" /></label>
      <label>洲<select aria-label="按洲筛选" value={filters.continent} onChange={event => set("continent", event.target.value)}><option value="">全部洲</option>{Object.entries(CONTINENT_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}<option value="unknown">地理分类缺失</option></select></label>
      <label>收入组 / 发展参考<select aria-label="按收入组筛选" value={filters.income} onChange={event => set("income", event.target.value)}><option value="">全部收入组</option>{Object.entries(INCOME_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}<option value="unknown">收入组缺失</option></select></label>
      <label>第三方政治体制分类<select aria-label="按政治体制筛选" value={filters.regime} onChange={event => set("regime", event.target.value)}><option value="">全部体制</option>{Object.entries(REGIMES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}<option value="unknown">研究数据缺失</option></select></label>
      <label>组织 / 合作机制<select aria-label="按组织成员筛选" value={filters.organization ?? ""} disabled={!organizations.length} onChange={event => set("organization", event.target.value)}><option value="">全部地区</option>{organizations.map(org => <option value={org.id} key={org.id}>{org.name}</option>)}</select></label>
      <button type="button" onClick={() => setFilters({ ...EMPTY_COUNTRY_FILTERS })}>重置筛选</button>
    </div>
    <p>收入组采用世界银行目录的当前分类，仅供发展水平参考，不等同于发达 / 发展中国家。</p>
    {directoryError && <p>组织目录暂不可用。<button type="button" onClick={() => setDirectoryRetry(value => value + 1)}>重试组织目录</button></p>}
    <p>洲采用 <a href="https://github.com/mledoze/countries" target="_blank" rel="noreferrer">mledoze 地理分类</a>；跨洲国家依来源归类。{!continentAvailable && " 地理元数据暂不可用。"}</p>
    <p>政治体制采用 <a href="https://ourworldindata.org/grapher/political-regime" target="_blank" rel="noreferrer">V-Dem / Regimes of the World · OWID 方法与来源</a>，是研究分类。{filters.regime && ` 当前候选数据年份：${politicalYears.join("、") || "无可用观测"}。${politicalVersions.join("；")}`}{!politicalAvailable && " 来源暂不可用，缺失不会归为任何体制。"}</p>
    {activeCountry && !codes.includes(activeCountry) && <p className="macro-country-filter-note" role="status">当前国家 {countries.find(country => country.code === activeCountry)?.name ?? activeCountry} 不在筛选结果中；仍保留当前数据视图。</p>}
    {candidates.length === 0 && <p role="status">没有符合组合条件的候选国家，可重置筛选。</p>}
  </details>;
}
