import { useEffect, useState } from "react";
import { Download, ExternalLink, Globe2, RefreshCw } from "lucide-react";
import { fetchMacroOrganization, fetchMacroOrganizations, type MacroOrganization, type MacroOrganizationSnapshot, type OrganizationMetricId } from "../../api/macroOrganizations";
import { exportMacro, formatMetric } from "./macroUi";
import "./macroOrganizations.css";

const metricIds: OrganizationMetricId[] = ["gdp", "population", "gdp_per_capita"];
const images: Record<string, string> = { eu: "eu.svg", nato: "nato.svg", apec: "apec.jpg", brics: "brics-2026.png", asean: "asean.png", sco: "sco.svg", g7: "g7-2026.svg", gcc: "gcc.png" };
const badgeNote = (id: string) => id === "brics" || id === "g7" ? "2026 主席国/峰会标识" : "官方标识";
function Badge({ organization }: { organization: MacroOrganization }) {
  const [failed, setFailed] = useState(false);
  return images[organization.id] && !failed ? <img className="organization-badge" src={`/media/macro/organizations/${images[organization.id]}`} alt={`${organization.name}${badgeNote(organization.id)}`} onError={() => setFailed(true)} /> : <span className="hint">标识不可用</span>;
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
  const [filter, setFilter] = useState("");
  const [catalog, setCatalog] = useState<MacroOrganization[]>([]), [selected, setSelected] = useState("eu");
  const [range, setRange] = useState({ min: 2015, max: new Date().getFullYear() });
  const [data, setData] = useState<MacroOrganizationSnapshot | null>(null);
  const [catalogError, setCatalogError] = useState(false), [error, setError] = useState(false), [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController(); setCatalogError(false);
    fetchMacroOrganizations(controller.signal).then(result => { if (controller.signal.aborted) return; setCatalog(result.organizations); setRange({ min: result.minYear, max: result.maxYear }); setSelected(current => result.organizations.some(o => o.id === current) ? current : result.organizations[0]?.id ?? "eu"); }).catch(() => { if (!controller.signal.aborted) setCatalogError(true); });
    return () => controller.abort();
  }, [refreshKey, retry]);
  const organization = catalog.find(o => o.id === selected);
  const validYear = year === "latest" || (/^\d{4}$/.test(year) && Number(year) >= range.min && Number(year) <= range.max);
  useEffect(() => {
    if (!organization || !validYear) { setData(null); setError(false); return; }
    const controller = new AbortController(); setData(null); setError(false);
    fetchMacroOrganization(organization.id, year, controller.signal).then(result => { if (!controller.signal.aborted) setData(result); }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [organization?.id, year, refreshKey, retry, validYear]);
  const query = filter.trim().toLocaleLowerCase();
  const visibleOrganizations = catalog.filter(org => !query || `${org.name} ${org.fullName} ${org.id}`.toLocaleLowerCase().includes(query));
  const members = data?.members ?? organization?.members ?? [];
  const supportsPortrait = (code: string) => supportedCountryCodes ? supportedCountryCodes.includes(code) : code !== "TWN";
  return <div className="macro-organizations">
    <div className="context"><div><h2><Globe2 size="1.1em" />国际组织与合作机制</h2><p>当前成员的同年经济与人口画像 · APEC 使用“成员经济体”口径</p></div><button className="btn" onClick={() => setRetry(v => v + 1)}><RefreshCw size="1em" />重试 / 刷新</button></div>
    {catalogError && <p role="alert">组织目录加载失败，请重试。</p>}
    {!catalog.length && !catalogError && <p className="macro-message" role="status">正在加载组织成员目录…</p>}
    {catalog.length > 0 && <div className="organization-filter"><label htmlFor="organization-filter">查找组织</label><input id="organization-filter" type="search" value={filter} onChange={event => setFilter(event.target.value)} placeholder="名称或缩写，如 BRICS / 东盟" /><span>{visibleOrganizations.length} / {catalog.length}{organization && ` · 当前：${organization.name}`}</span></div>}
    {catalog.length > 0 && visibleOrganizations.length === 0 && <p className="macro-message" role="status">没有匹配的组织，当前统计仍保留。</p>}
    <div className="organization-selectors" aria-label="选择国际组织">{visibleOrganizations.map(org => <button key={org.id} className={`organization-selector panel ${selected === org.id ? "selected-metric" : ""}`} aria-pressed={selected === org.id} onClick={() => setSelected(org.id)}><Badge organization={org} /><span><strong>{org.name}</strong><small>{org.fullName}</small><small>{org.memberCount} {org.id === "apec" ? "个成员经济体" : "个成员国家"}{org.participants?.length ? ` · ${org.participants.map(p => p.name).join("、")}参与` : ""}</small></span></button>)}</div>
    {organization && <>
      <section className="panel organization-summary"><div className="panel-head"><div className="panel-title">{organization.fullName}</div><div className="small-actions"><a className="btn" href={organization.websiteUrl} target="_blank" rel="noopener noreferrer">组织官网<ExternalLink size="1em" /></a><a className="btn" href={organization.membershipSourceUrl} target="_blank" rel="noopener noreferrer">官方成员名单<ExternalLink size="1em" /></a></div></div>
        <div className="organization-notes"><span>成员快照：{organization.membershipAsOf}</span><span>当前成员口径，不还原历史年份的成员资格。</span>{organization.membershipNote && <span>{organization.membershipNote}</span>}{(organization.id === "brics" || organization.id === "g7") && <span>所示图案为 {badgeNote(organization.id)}。</span>}{data && <><span>共同统计年：{data.period ?? "无可用共同年份"}</span><span>同年 GDP 与人口覆盖 {data.coveredCount} / {data.memberCount} 个成员</span></>}</div>
      {organization.participants?.length ? <div className="organization-participants"><span>参与方（不计入成员国家合计）：</span>{organization.participants.map(participant => <a key={participant.id} href={participant.websiteUrl} target="_blank" rel="noopener noreferrer">{participant.flag && <img className="flag" src={participant.flag === "eu" ? "/media/macro/organizations/eu.svg" : `/media/macro/flag-${participant.flag}.svg`} alt={`${participant.name}旗帜`} />}<span>{participant.name}<small>{participant.fullName}</small></span><ExternalLink size="1em" /></a>)}<small>统计仅汇总成员国家，避免与参与方区域人口及 GDP 重复计算。</small></div> : null}
      </section>
      {error && <p role="alert">组织统计加载失败，成员名单仍可查看。请重试。</p>}
      {!validYear && <p className="macro-message">组织统计支持 {range.min}–{range.max} 年，请选择范围内年份或最新共同期。</p>}
      {!data && !error && validYear && <p className="macro-message" role="status">正在加载 {organization.name} 同年统计…</p>}
      {data && <><div className="metrics organization-metrics">{metricIds.map(id => { const m = data.metrics[id]; const full = raw(m.value); return <div className="metric" key={id}><div className="metric-label">{m.label}</div><div className="metric-value">{formatMetric(full, m.unit)}</div><div className="metric-bottom">{m.unit} · {m.period ?? "无统计年"}</div>{full == null && <><p className="organization-coverage">完整合计缺失</p><p className="hint">{id === "gdp_per_capita" ? "已覆盖成员 GDP / 人口" : "已覆盖成员小计"}：{formatMetric(raw(m.coveredValue), m.unit)} {m.unit}</p></>}<p className="hint">{m.source}</p></div>; })}</div>
        <p className="organization-notes">{data.note}{data.missingMembers.length > 0 && ` · 缺失成员：${data.missingMembers.map(m => m.name).join("、")}`}</p></>}
      <section className="panel"><div className="panel-head"><div className="panel-title">成员{organization.id === "apec" ? "经济体" : "国家"}与统计</div><button className="btn" disabled={!data} onClick={() => data && exportMacro(`${organization.id}-${data.period ?? year}`, organizationExportRows(data))}><Download size="1em" />导出原始 CSV</button></div>
        <div className="organization-table-scroll"><table className="organization-table"><caption>{organization.name} 成员 · GDP 现价美元 · 人口（人）· 人均 GDP（美元/人，GDP ÷ 人口）</caption><thead><tr><th scope="col">成员</th><th scope="col">GDP（美元）</th><th scope="col">人口（人）</th><th scope="col">人均 GDP（美元/人）</th><th scope="col">画像</th></tr></thead><tbody>{members.map(member => <tr key={member.code}><td><div className="organization-member">{member.flag && <img className="flag" src={`/media/macro/flag-${member.flag}.svg`} alt={`${member.name}旗帜`} />}<span>{member.name}<small>{member.officialName} · {member.code}</small></span></div></td>{metricIds.map(id => { const reading = data?.members.find(m => m.code === member.code)?.[id]; return <td key={id} title={reading?.value == null ? "缺失数据" : String(reading.value)}>{reading ? <>{reading.value == null ? "缺失" : formatMetric(reading.value, data?.metrics[id].unit ?? "")}<small>{reading.period ?? "—"}</small></> : "待加载"}</td>; })}<td>{onSelectCountry && <span><button className="btn" disabled={!supportsPortrait(member.code)} aria-label={`查看${member.name}画像`} onClick={() => onSelectCountry(member.code)}>查看画像</button>{!supportsPortrait(member.code) && <small>世界银行国家目录未提供画像</small>}</span>}</td></tr>)}</tbody></table></div>
        {data && <div className="panel-footer organization-notes"><a href={data.sourceUrl} target="_blank" rel="noopener noreferrer">{data.source} ↗</a><a href={data.sourceUrls?.population ?? "https://data.worldbank.org/indicator/SP.POP.TOTL"} target="_blank" rel="noopener noreferrer">人口原始指标 ↗</a><span>核验：{data.checkedAt}</span><span>聚合：同年成员 GDP / 人口；缺失值保留为空。</span></div>}
      </section>
    </>}
  </div>;
}
