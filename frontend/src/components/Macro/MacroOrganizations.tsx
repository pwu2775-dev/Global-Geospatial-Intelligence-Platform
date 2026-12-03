import { useCatalog, useCatalog as usePanelCatalog } from "../../i18n/catalog";
import { MACRO_ORGANIZATIONS_TEXT } from "../../i18n/catalogs/macroOrganizationsUi";
import { P6B_POWER_MACRO_TEXT } from "../../i18n/catalogs/p6bPowerMacro";
import { useLanguage } from "../../i18n";
import { useEffect, useState } from "react";
import { Download, ExternalLink, Globe2, RefreshCw } from "lucide-react";
import { fetchMacroOrganization, fetchMacroOrganizations, type MacroOrganization, type MacroOrganizationSnapshot, type OrganizationMetricId } from "../../api/macroOrganizations";
import { exportMacro, formatMetric } from "./macroUi";
import "./macroOrganizations.css";

const metricIds: OrganizationMetricId[] = ["gdp", "population", "gdp_per_capita"];
const images: Record<string, string> = { eu: "eu.svg", nato: "nato.svg", apec: "apec.jpg", brics: "brics-2026.png", asean: "asean.png", sco: "sco.svg", g7: "g7-2026.svg", gcc: "gcc.png" };
const badgeNote = (id: string) => id === "brics" || id === "g7" ? "badgeChairNote" : "badgeOfficialNote";
function Badge({ organization }: { organization: MacroOrganization }) {
  const tx = usePanelCatalog(MACRO_ORGANIZATIONS_TEXT, "macroOrganizationsUi");
  const tp = useCatalog(P6B_POWER_MACRO_TEXT, "p6bPowerMacro");
  const [failed, setFailed] = useState(false);
  return images[organization.id] && !failed ? <img className="organization-badge" src={`/media/macro/organizations/${images[organization.id]}`} alt={`${organization.name}${tp(badgeNote(organization.id))}`} onError={() => setFailed(true)} /> : <span className="hint">{tx("markerUnavailable")}</span>;
}
const raw = (v: number | null) => v == null || !Number.isFinite(v) ? null : v;
export function organizationExportRows(data: MacroOrganizationSnapshot): unknown[][] {
  const rows: unknown[][] = [["record_type", "organization", "code", "name", "indicator", "value", "covered_value", "unit", "period", "status", "coverage", "member_count", "membership_as_of", "source", "checked_at", "aggregation_method"]];
  const source = (id: OrganizationMetricId) => !data.sourceUrls ? data.sourceUrl : id === "gdp_per_capita" ? `${data.sourceUrls.gdp}; ${data.sourceUrls.population}` : data.sourceUrls[id];
  metricIds.forEach(id => { const m = data.metrics[id]; rows.push(["aggregate", data.organization.id, "", data.organization.name, id, raw(m.value), raw(m.coveredValue), m.unit, m.period, m.status, data.coveredCount, data.memberCount, data.membershipAsOf, source(id), data.checkedAt, data.aggregationMethod]); });
  data.members.forEach(member => metricIds.forEach(id => { const m = member[id]; rows.push(["member", data.organization.id, member.code, member.name, id, raw(m.value), null, data.metrics[id].unit, m.period, m.status, "", "", data.membershipAsOf, source(id), data.checkedAt, data.aggregationMethod]); }));
  return rows;
}

export default function MacroOrganizations({ year, refreshKey = 0, onSelectCountry, supportedCountryCodes }: { year: string; refreshKey?: number; onSelectCountry?: (code: string) => void; supportedCountryCodes?: string[] }) {
  const language = useLanguage();
  const tx = usePanelCatalog(MACRO_ORGANIZATIONS_TEXT, "macroOrganizationsUi");
  const tp = useCatalog(P6B_POWER_MACRO_TEXT, "p6bPowerMacro");
  const [filter, setFilter] = useState("");
  const [catalog, setCatalog] = useState<MacroOrganization[]>([]), [selected, setSelected] = useState("eu");
  const [range, setRange] = useState({ min: 2015, max: new Date().getFullYear() });
  const [data, setData] = useState<MacroOrganizationSnapshot | null>(null);
  const [catalogError, setCatalogError] = useState(false), [error, setError] = useState(false), [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController(); setCatalogError(false);
    fetchMacroOrganizations(controller.signal).then(result => { if (controller.signal.aborted) return; setCatalog(result.organizations); setRange({ min: result.minYear, max: result.maxYear }); setSelected(current => result.organizations.some(o => o.id === current) ? current : result.organizations[0]?.id ?? "eu"); }).catch(() => { if (!controller.signal.aborted) setCatalogError(true); });
    return () => controller.abort();
  }, [refreshKey, retry, language]);
  const organization = catalog.find(o => o.id === selected);
  const validYear = year === "latest" || (/^\d{4}$/.test(year) && Number(year) >= range.min && Number(year) <= range.max);
  useEffect(() => {
    if (!organization || !validYear) { setData(null); setError(false); return; }
    const controller = new AbortController(); setData(null); setError(false);
    fetchMacroOrganization(organization.id, year, controller.signal).then(result => { if (!controller.signal.aborted) setData(result); }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [organization?.id, year, refreshKey, retry, validYear, language]);
  const query = filter.trim().toLocaleLowerCase();
  const visibleOrganizations = catalog.filter(org => !query || `${org.name} ${org.fullName} ${org.id}`.toLocaleLowerCase().includes(query));
  const members = data?.members ?? organization?.members ?? [];
  const supportsPortrait = (code: string) => supportedCountryCodes ? supportedCountryCodes.includes(code) : code !== "TWN";
  return <div className="macro-organizations">
    <div className="context"><div><h2><Globe2 size="1.1em" />{tx("internationalOrganizationsAndMechanisms")}</h2><p>{tx("currentMembersEconomicAndDemographicProfile")}</p></div><button className="btn" onClick={() => setRetry(v => v + 1)}><RefreshCw size="1em" />{tx("retryOrRefresh")}</button></div>
    {catalogError && <p role="alert">{tx("organizationDirectoryLoadFailure")}</p>}
    {!catalog.length && !catalogError && <p className="macro-message" role="status">{tx("loadingOrganizationDirectory")}</p>}
    {catalog.length > 0 && <div className="organization-filter"><label htmlFor="organization-filter">{tx("searchOrganization")}</label><input id="organization-filter" type="search" value={filter} onChange={event => setFilter(event.target.value)} placeholder={tx("organizationNameOrAbbreviation")} /><span>{visibleOrganizations.length} / {catalog.length}{organization && tx("currentSelection", { v1: String(organization.name) })}</span></div>}
    {catalog.length > 0 && visibleOrganizations.length === 0 && <p className="macro-message" role="status">{tx("noMatchingOrganizations")}</p>}
    <div className="organization-selectors" aria-label={tx("selectInternationalOrganization")}>{visibleOrganizations.map(org => <button key={org.id} className={`organization-selector panel ${selected === org.id ? "selected-metric" : ""}`} aria-pressed={selected === org.id} onClick={() => setSelected(org.id)}><Badge organization={org} /><span><strong>{org.name}</strong><small>{org.fullName}</small><small>{org.memberCount} {org.id === "apec" ? tx("memberEconomies") : tx("memberCountries")}{org.participants?.length ? tx("participation", { v1: String(org.participants.map(p => p.name).join("、")) }) : ""}</small></span></button>)}</div>
    {organization && <>
      <section className="panel organization-summary"><div className="panel-head"><div className="panel-title">{organization.fullName}</div><div className="small-actions"><a className="btn" href={organization.websiteUrl} target="_blank" rel="noopener noreferrer">{tx("organizationWebsite")}<ExternalLink size="1em" /></a><a className="btn" href={organization.membershipSourceUrl} target="_blank" rel="noopener noreferrer">{tx("officialMemberList")}<ExternalLink size="1em" /></a></div></div>
        <div className="organization-notes"><span>{tx("memberSnapshot")}{organization.membershipAsOf}</span><span>{tx("currentMemberCriteria")}</span>{organization.membershipNote && <span>{organization.membershipNote}</span>}{(organization.id === "brics" || organization.id === "g7") && <span>{tx("illustrationShown") + " "} {tp(badgeNote(organization.id))}。</span>}{data && <><span>{tx("commonStatisticsYear")}{data.period ?? tx("noCommonYearsAvailable")}</span><span>{tx("sameYearGdpAndPopulationCoverage") + " "} {data.coveredCount} / {data.memberCount} {tp("memberCountUnit")}</span></>}</div>
      {organization.participants?.length ? <div className="organization-participants"><span>{tx("partiesNotIncludedInMemberTotal")}</span>{organization.participants.map(participant => <a key={participant.id} href={participant.websiteUrl} target="_blank" rel="noopener noreferrer">{participant.flag && <img className="flag" src={participant.flag === "eu" ? "/media/macro/organizations/eu.svg" : `/media/macro/flag-${participant.flag}.svg`} alt={tx("flagOf", { v1: String(participant.name) })} />}<span>{participant.name}<small>{participant.fullName}</small></span><ExternalLink size="1em" /></a>)}<small>{tx("statisticsSummarizeMemberCountries")}</small></div> : null}
      </section>
      {error && <p role="alert">{tx("organizationStatisticsLoadFailed")}</p>}
      {!validYear && <p className="macro-message">{tx("organizationStatisticsSupport") + " "} {tp("supportedYearSuffix", { min: range.min, max: range.max })}</p>}
      {!data && !error && validYear && <p className="macro-message" role="status">{tp("loadingPrefix")} {organization.name} {" " + tx("sameYearStatistics")}</p>}
      {data && <><div className="metrics organization-metrics">{metricIds.map(id => { const m = data.metrics[id]; const full = raw(m.value); return <div className="metric" key={id}><div className="metric-label">{m.label}</div><div className="metric-value">{formatMetric(full, m.unit)}</div><div className="metric-bottom">{m.unit} · {m.period ?? tx("noStatisticsYear")}</div>{full == null && <><p className="organization-coverage">{tx("completeTotalMissing")}</p><p className="hint">{id === "gdp_per_capita" ? tx("coveredMemberGdpPopulation") : tx("coveredMemberSubtotal")}：{formatMetric(raw(m.coveredValue), m.unit)} {m.unit}</p></>}<p className="hint">{m.source}</p></div>; })}</div>
        <p className="organization-notes">{data.note}{data.missingMembers.length > 0 && tx("missingMember", { v1: String(data.missingMembers.map(m => m.name).join("、")) })}</p></>}
      <section className="panel"><div className="panel-head"><div className="panel-title">{tx("member")}{organization.id === "apec" ? tx("economy") : tp("countriesLabel")}{tx("withStatistics")}</div><button className="btn" disabled={!data} onClick={() => data && exportMacro(`${organization.id}-${data.period ?? year}`, organizationExportRows(data))}><Download size="1em" />{tx("exportOriginalCsv")}</button></div>
        <div className="organization-table-scroll"><table className="organization-table"><caption>{organization.name} {" " + tx("memberGdpPopulationPerCapita")}</caption><thead><tr><th scope="col">{tx("member")}</th><th scope="col">{tx("gdpInDollars")}</th><th scope="col">{tx("population")}</th><th scope="col">{tx("perCapitaGdp")}</th><th scope="col">{tx("image")}</th></tr></thead><tbody>{members.map(member => <tr key={member.code}><td><div className="organization-member">{member.flag && <img className="flag" src={`/media/macro/flag-${member.flag}.svg`} alt={tx("flagOf", { v1: String(member.name) })} />}<span>{member.name}<small>{member.officialName} · {member.code}</small></span></div></td>{metricIds.map(id => { const reading = data?.members.find(m => m.code === member.code)?.[id]; return <td key={id} title={reading?.value == null ? tx("missingData") : String(reading.value)}>{reading ? <>{reading.value == null ? tx("missing") : formatMetric(reading.value, data?.metrics[id].unit ?? "")}<small>{reading.period ?? "—"}</small></> : tp("pendingLoad")}</td>; })}<td>{onSelectCountry && <span><button className="btn" disabled={!supportsPortrait(member.code)} aria-label={tx("viewImage", { v1: String(member.name) })} onClick={() => onSelectCountry(member.code)}>{tx("viewProfile")}</button>{!supportsPortrait(member.code) && <small>{tx("noProfile")}</small>}</span>}</td></tr>)}</tbody></table></div>
        {data && <div className="panel-footer organization-notes"><a href={data.sourceUrl} target="_blank" rel="noopener noreferrer">{data.source} ↗</a><a href={data.sourceUrls?.population ?? "https://data.worldbank.org/indicator/SP.POP.TOTL"} target="_blank" rel="noopener noreferrer">{tx("populationSource")}</a><span>{tx("validation")}{data.checkedAt}</span><span>{tx("aggregation")}</span></div>}
      </section>
    </>}
  </div>;
}
