import { useCatalog as usePanelCatalog } from "../../i18n/catalog";
import { MACRO_RISKS_TEXT } from "../../i18n/catalogs/macroRisksUi";
import { MACRO_DATA_TEXT } from "../../i18n/catalogs/macroData";
import { useLanguage } from "../../i18n";
import { useEffect, useMemo, useState } from "react";
import { Download, ExternalLink, MapPin, RefreshCw, ShieldAlert } from "lucide-react";
import { fetchMacroRisks, type MacroRiskEvent, type MacroRiskSnapshot, type RiskCategory } from "../../api/macroRisks";
import type { MacroCountry } from "../../api/macro";
import { MacroTrendChart } from "./MacroCharts";
import { exportMacro } from "./macroUi";
import { downloadBlob } from "../../utils/download";
import "./macroRisks.css";

const labelKeys: Record<RiskCategory, string> = { war: "catWar", disease: "catDisease", natural: "catNatural" };
const kindKeys: Record<string, string> = { official: "kindOfficial", research: "kindResearch", news: "kindNews" };
const statusKeys: Record<string, string> = { ok: "statusOk", partial: "statusPartial", unavailable: "statusFailed", unconfigured: "statusUnconfigured" };
const safeUrl = (value: string | null) => { if (!value) return undefined; try { const url = new URL(value); return ["https:", "http:"].includes(url.protocol) ? url.href : undefined; } catch { return undefined; } };
const scoped = (data: MacroRiskSnapshot, event: MacroRiskEvent) => event.scope !== "global-context" && (data.country === "WLD" || event.scope === "country");
type Tx = (id: string, values?: Record<string, string | number>) => string;

/** 纯函数场景（CSV/测试）的默认取词：zh-CN 基准，渲染期外仍按基准文案导出。 */
const zhTx: Tx = (id, values) => {
  const row = MACRO_RISKS_TEXT[id];
  const template = row ? row["zh-CN"] : id;
  if (!values) return template;
  let out = template;
  for (const [k, v] of Object.entries(values)) out = out.split(`{{${k}}}`).join(String(v));
  return out;
};
export function riskExportRows(data: MacroRiskSnapshot): unknown[][] {
  const rows: unknown[][] = [["record_type", "country", "days", "window_start", "window_end", "scope", "source", "evidence", "status", "count", "event_id", "title", "category", "event_date", "severity_label", "severity_raw", "country_code", "confidence", "longitude", "latitude", "url", "period", "updated_at", "limitations", "context_count", "provider_cache_seconds", "latest_event_date"]];
  data.sources.forEach(s => rows.push(["source", data.country, data.days, data.window.start, data.window.end, s.scope, s.name, s.sourceKind, s.status, s.count, "", "", s.category, "", "", "", "", "", "", "", "", s.period, s.updatedAt, s.limitations.join("; "), s.contextCount ?? null, s.providerCacheSeconds ?? null, s.latestEventDate ?? null]));
  data.events.forEach(e => rows.push(["event", data.country, data.days, data.window.start, data.window.end, e.scope, e.source, e.sourceKind, "", "", e.id, e.title, e.category, e.eventDate, e.severityLabel, e.severityRaw == null ? null : JSON.stringify(e.severityRaw), e.countryCode, e.confidence, e.lon, e.lat, e.url, "", data.generatedAt, ""]));
  data.analysis.limitations.forEach(note => rows.push(["limitation", data.country, data.days, data.window.start, data.window.end, "", "", "", "", null, "", "", "", "", "", "", "", "", "", "", "", "", data.generatedAt, note]));
  return rows;
}
export function riskReport(data: MacroRiskSnapshot, t: Tx = zhTx): string {
  const countText = (value: number | null) => value == null ? t("countUnknown") : t("countRecordsV1", { v1: value });
  const kind = (id: string) => t(kindKeys[id] ?? id);
  const status = (id: string) => t(statusKeys[id] ?? id);
  return [
    t("reportTitle", { v1: data.country }),
    t("reportTimeWindow", { v1: data.window.start, v2: data.window.end, v3: data.days }),
    t("reportVerifiedAt", { v1: data.generatedAt }),
    t("reportCountNote"),
    ...data.categories.map(c => t("reportCategoryLine", { v1: c.label, v2: countText(c.count), v3: c.coverage, v4: c.officialCount ?? t("unknown"), v5: c.researchCount ?? t("unknown"), v6: c.newsCount ?? t("unknown") })),
    "", t("reportSourcesAndCoverage"),
    ...data.sources.map(s => `${s.name}：${status(s.status)} · ${s.scope} · ${s.period} · ${countText(s.count)}；${s.limitations.join("；")}`),
    "", t("reportScopedEvidence"),
    ...data.events.filter(e => scoped(data, e)).map(e => `${e.eventDate ?? t("dateUnknown")} · ${e.title} · ${kind(e.sourceKind)} / ${e.source} · ${e.severityLabel ?? t("reportSeverityUnknown")} · ${e.url ?? t("reportNoUrl")}`),
    "", t("reportGlobalContext"),
    ...data.events.filter(e => !scoped(data, e)).map(e => `${e.title} · ${e.source} · ${e.url ?? t("reportNoUrl")}`),
    "", t("reportInterpretationBoundary"),
    data.analysis.note, ...data.analysis.limitations,
  ].join("\n");
}
function exportReport(data: MacroRiskSnapshot, t: Tx) {
  downloadBlob(new Blob([riskReport(data, t)], { type: "text/markdown;charset=utf-8" }), `macro-risk-${data.country}-${data.days}d.md`);
}

export default function MacroRisks({ country, countries, refreshKey = 0, onLocate, onNavigate }: { country: string; countries?: MacroCountry[]; refreshKey?: number; onLocate?: (lon: number, lat: number) => void; onNavigate?: () => void }) {
  const tx = usePanelCatalog(MACRO_RISKS_TEXT, "macroRisksUi");
  const dataText = usePanelCatalog(MACRO_DATA_TEXT, "macroData");
  const language = useLanguage();
  const countText = (value: number | null) => value == null ? tx("countUnknown") : tx("countRecordsV1", { v1: value });
  const [days, setDays] = useState(7), [retry, setRetry] = useState(0);
  const [rawData, setData] = useState<MacroRiskSnapshot | null>(null), [error, setError] = useState(false);
  const data = useMemo(() => {
    if (!rawData || language === "zh-CN") return rawData;
    const loc = (id: string | null | undefined, value: string) => id && MACRO_DATA_TEXT[id] ? dataText(id) : value;
    return { ...rawData,
      categories: rawData.categories.map(c => ({ ...c, label: loc(c.label_id, c.label) })),
      sources: rawData.sources.map(s => ({ ...s, period: loc(s.period_id, s.period), limitations: s.limitations.map((v, i) => loc(s.limitations_ids?.[i], v)) })),
      analysis: { ...rawData.analysis, note: loc(rawData.analysis.note_id, rawData.analysis.note), limitations: rawData.analysis.limitations.map((v, i) => loc(rawData.analysis.limitations_ids?.[i], v)) },
    };
  }, [rawData, language, dataText]);
  const [category, setCategory] = useState<RiskCategory | "all">("all"), [query, setQuery] = useState("");
  const [severity, setSeverity] = useState("all"), [evidence, setEvidence] = useState("all"), [date, setDate] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController(); setData(null); setError(false); setDate(null);
    fetchMacroRisks(country, days, controller.signal).then(result => { if (!controller.signal.aborted) setData(result); }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [country, days, refreshKey, retry]);
  const name = countries?.find(c => c.code === country)?.name ?? country;
  const chartTimes = useMemo(() => data?.analysis.timeBins.map(b => b.date) ?? [], [data]);
  const chartValues = useMemo(() => data?.analysis.timeBins.map(b => category === "all" ? [b.war, b.disease, b.natural].every(v => v == null) ? null : (b.war ?? 0) + (b.disease ?? 0) + (b.natural ?? 0) : b[category]) ?? [], [data, category]);
  const local = data?.events.filter(e => scoped(data, e)) ?? [];
  const background = data?.events.filter(e => !scoped(data, e)) ?? [];
  const matches = (e: MacroRiskEvent) => (category === "all" || e.category === category) && (severity === "all" || (e.severityLabel ?? "unknown") === severity) && (evidence === "all" || e.sourceKind === evidence) && (!date || e.eventDate?.slice(0, 10) === date) && (!query.trim() || `${e.title} ${e.source} ${e.type}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const severities = [...new Set((data?.events ?? []).map(e => e.severityLabel).filter((v): v is string => !!v))];
  const eventsTable = (events: MacroRiskEvent[], context: boolean) => <div className="risk-table-scroll"><table className="risk-table"><caption>{context ? tx("globalContext") : tx("matchedRecords", { v1: String(name) })}</caption><thead><tr><th>{tx("dateType")}</th><th>{tx("eventsEvidence")}</th><th>{tx("sourceSeverity")}</th><th>{tx("spatialValidation")}</th></tr></thead><tbody>{events.filter(matches).map(e => <tr key={`${e.source}-${e.id}`}><td>{e.eventDate?.slice(0, 10) ?? tx("dateUnknown")}<small>{tx(labelKeys[e.category])} · {e.type}</small></td><td>{safeUrl(e.url) ? <a href={safeUrl(e.url)} target="_blank" rel="noopener noreferrer">{e.title}<ExternalLink size=".85em" /></a> : <strong>{e.title}</strong>}<small>{e.source} · {tx(kindKeys[e.sourceKind])}</small></td><td>{e.severityLabel ?? tx("unknown")}<small>{tx("sourceRating")}</small></td><td>{e.countryCode ?? tx("countryUnknown")}<small>{tx(({ "source-country": "confidenceSourceCountry", boundary: "confidenceBoundary", "country-title": "confidenceCountryTitle", unknown: "confidenceUnknown" })[e.confidence] ?? "confidenceUnknown")}</small>{onLocate && e.lon != null && e.lat != null && Number.isFinite(e.lon) && Number.isFinite(e.lat) && Math.abs(e.lon) <= 180 && Math.abs(e.lat) <= 90 && <button className="btn" aria-label={`${e.confidence === "country-title" ? tx("countryReference") : tx("mapLocation")} ${e.title}`} onClick={() => onLocate(e.lon!, e.lat!)}><MapPin size="1em" />{e.confidence === "country-title" ? tx("countryReference") : tx("mapLocation")}</button>}</td></tr>)}</tbody></table>{!events.filter(matches).length && <p className="macro-message">{tx("noMatch")}</p>}</div>;
  return <div className="macro-risks">
    <div className="context"><div><h2><ShieldAlert size="1.1em" />{tx("threatRiskAnalysis")}</h2><p>{name} {" " + tx("eventEvidenceAndCoverageBoundary")}</p></div><div className="risk-actions"><label>{tx("timeWindow")}<select aria-label={tx("riskTimeWindow")} value={days} onChange={e => setDays(Number(e.target.value))}>{[1, 7, 30].map(d => <option key={d} value={d}>{tx("messageNear") + " "} {d} {" " + tx("messageDays")}</option>)}</select></label><button className="btn" onClick={() => setRetry(v => v + 1)}><RefreshCw size="1em" />{tx("refresh")}</button></div></div>
    <p className="risk-boundary">{tx("sourceRecordCountMismatchRiskIndex")}</p>
    {error && <p role="alert">{tx("riskEvidenceLoadFailure")}</p>}{!data && !error && <p className="macro-message" role="status">{tx("verifyingRiskSources")}</p>}
    {data && <>
      <div className="risk-category-grid">{data.categories.map(c => <button className={`panel risk-category ${category === c.id ? "selected-metric" : ""}`} key={c.id} onClick={() => { setCategory(category === c.id ? "all" : c.id); setDate(null); }} aria-pressed={category === c.id}><span>{c.label}</span><strong>{countText(c.count)}</strong><small>{c.coverage === "complete" ? tx("sourceAvailable") : c.coverage === "partial" ? tx("coverageIncomplete") : tx("coverageUnknown")} {" " + tx("official") + " "} {c.officialCount ?? tx("unknown")} {" " + tx("research") + " "} {c.researchCount ?? tx("unknown")} {" " + tx("news") + " "} {c.newsCount ?? tx("unknown")}</small></button>)}</div>
      <div className="risk-research-grid"><section className="panel"><div className="panel-head"><div className="panel-title">{tx("timeDistributionSelectedRange")}</div></div><MacroTrendChart label={category === "all" ? tx("recordsReturned") : tx(labelKeys[category])} unit={tx("unitCount")} times={chartTimes} values={chartValues} source={tx("sourceAvailableNote")} onSelectPeriod={setDate} selectedPeriod={date} /></section>
      <section className="panel risk-interpretation"><div className="panel-head"><div className="panel-title">{tx("researchSummaryAndRiskFactors")}</div></div><p>{data.analysis.note}</p><p>{tx("rangeReturned") + " "} {local.length} {tx("evidenceCountV1")}；{tx("globalBackgroundCountV1", { v1: background.length })}。{tx("duplicateReportingNote")}</p><ul>{data.categories.map(c => <li key={c.id}>{c.label}：{countText(c.count)}{Object.keys(c.severities).length ? tx("originalGradingV1", { v1: Object.entries(c.severities).map(([label, n]) => `${label} ${n}`).join("、") }) : tx("severityNoComparable")}</li>)}</ul>{data.analysis.limitations.map((note, i) => <p className="hint" key={i}>{note}</p>)}{onNavigate && <button className="btn" onClick={onNavigate}>{tx("openAnalysisEntry")}</button>}</section></div>
      <section className="panel"><div className="panel-head"><div className="panel-title">{tx("sourceAvailabilityCoverage")}</div><span className="hint">{tx("windowLabel")}{data.window.start.slice(0, 10)} — {data.window.end.slice(0, 10)}</span></div><div className="risk-source-grid">{data.sources.map(s => <article key={s.id} className="risk-source"><div><strong>{s.name}</strong><span className={`risk-status risk-status-${s.status}`}>{tx(statusKeys[s.status] ?? s.status)}</span></div><small>{tx(kindKeys[s.sourceKind])} · {tx(labelKeys[s.category])} · {countText(s.count)}</small><p>{s.scope} · {s.period}</p>{s.limitations.map((note, i) => <small key={i}>{note}</small>)}{s.contextCount != null && <small>{tx("backgroundClues")}{s.contextCount} {" " + tx("unverifiedDate")}</small>}<small>{tx("sourceAssemblyTime")}{s.updatedAt ?? tx("unknown")}</small>{s.latestEventDate && <small>{tx("latestEventDate")}{s.latestEventDate.slice(0, 10)}</small>}</article>)}</div></section>
      <section className="panel risk-evidence"><div className="panel-head"><div className="panel-title">{tx("eventEvidenceDetails")}</div><div className="risk-actions"><button className="btn" onClick={() => exportReport(data, tx)}><Download size="1em" />{tx("exportReport")}</button><button className="btn" onClick={() => exportMacro(`macro-risk-${country}-${days}d`, riskExportRows(data))}><Download size="1em" />{tx("originalCsv")}</button></div></div>
      <div className="risk-filters"><label>{tx("category")}<select aria-label={tx("riskCategory")} value={category} onChange={e => setCategory(e.target.value as RiskCategory | "all")}><option value="all">{tx("allCategories")}</option>{Object.entries(labelKeys).map(([id, key]) => <option key={id} value={id}>{tx(key)}</option>)}</select></label><label>{tx("evidence")}<select value={evidence} onChange={e => setEvidence(e.target.value)}><option value="all">{tx("allEvidence")}</option>{Object.entries(kindKeys).map(([id, key]) => <option key={id} value={id}>{tx(key)}</option>)}</select></label><label>{tx("sourceSeverity")}<select value={severity} onChange={e => setSeverity(e.target.value)}><option value="all">{tx("allGrades")}</option><option value="unknown">{tx("unknown")}</option>{severities.map(s => <option key={s}>{s}</option>)}</select></label><input aria-label={tx("searchRiskEvents")} type="search" placeholder={tx("searchEventOrSource")} value={query} onChange={e => setQuery(e.target.value)} />{date && <button className="btn" onClick={() => setDate(null)}>{tx("clearDate") + " "} {date}</button>}</div>
      {eventsTable(local, false)}{background.length > 0 && <details className="risk-background" open><summary>{tx("globalBackgroundSummary", { v1: background.length })}</summary><p>{tx("exportDetails")}</p>{eventsTable(background, true)}</details>}
      <div className="panel-footer">{tx("validation")}{data.generatedAt} {" " + tx("insufficientDataPoints")}</div></section>
    </>}
  </div>;
}
