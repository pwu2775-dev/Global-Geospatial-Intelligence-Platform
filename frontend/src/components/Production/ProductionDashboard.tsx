import { textOf, useCatalog } from "../../i18n/catalog";
import { formatDateTime, formatNumber, useI18n, type Language } from "../../i18n";
import { countryName as countryNameById } from "../../i18n/catalogs/countryNames";
import { regionName } from "../../i18n/regionNames";
import { PRODUCTION_INDICATOR_TEXT } from "../../i18n/catalogs/productionIndicators";
import { PRODUCTION_DASHBOARD_TEXT } from "../../i18n/catalogs/productionDashboardUi";
import { useEffect, useMemo, useState } from "react";
import { Download, Factory, Gauge, Maximize2, RefreshCw, Sprout } from "lucide-react";
import { fetchProductionCatalog, fetchProductionCompare, fetchProductionSeries, fetchProductionSnapshot, type ProductionCatalog, type ProductionCompare, type ProductionFamily, type ProductionIndicator, type ProductionSeries, type ProductionSnapshot } from "../../api/production";
import FloatingPanel, { makePanelGeom } from "../Layout/FloatingPanel";
import { MacroCompareChart, MacroTrendChart } from "../Macro/MacroCharts";
import { exportMacro, Flag, formatMetric } from "../Macro/macroUi";
import { CLIMATE_THEME_CSS } from "../Climate/charts/common";
import type { ProductionDestination } from "./ProductionPanel";
import IndustrialMonitor, { DEFAULT_INDUSTRIAL_SELECTION } from "./IndustrialMonitor";
import "./production.css";
import ThematicControls from "../Economy/ThematicControls";
import { useThematicStore } from "../../store/thematicStore";
const geom = makePanelGeom(1120, 800, 45);
const families = [{id: "agriculture", Icon: Sprout}, {id: "industry", Icon: Factory}, {id: "productivity", Icon: Gauge}] as const;
const statusKeys: Record<string, string> = { ok: "statusOk", failed: "statusFailed", missing: "statusMissing", loading: "statusLoading" };
export function productionStatus(status?: string, language: Language = "zh-CN") {
  const key = statusKeys[status ?? ""] ?? "statusUnknown";
  return textOf(language, PRODUCTION_DASHBOARD_TEXT[key], "productionDashboardUi", key);
}
/** Export raw payloads alongside individual observations: retain null, zero and all provider metadata. */
export function productionExportRows(snapshot: ProductionSnapshot | null, series: ProductionSeries | null, comparison: ProductionCompare | null): unknown[][] {
  const rows: unknown[][] = [["record_type", "country", "indicator", "period", "value", "status", "metadata_json"]];
  if (snapshot) Object.entries(snapshot.metrics).forEach(([id, m]) => rows.push(["snapshot", snapshot.country, id, m.period, m.value, m.status, JSON.stringify({...snapshot, metrics: {[id]: m}})]));
  if (series) { rows.push(["series_metadata", series.country, series.indicator, null, null, series.status, JSON.stringify(series)]); series.time.forEach((period, i) => rows.push(["history", series.country, series.indicator, period, series.values[i] ?? null, series.status === "failed" ? "failed" : series.values[i] == null ? "missing" : "ok", JSON.stringify(series)])); }
  if (comparison) { rows.push(["comparison_metadata", null, comparison.indicator, comparison.period, null, null, JSON.stringify(comparison)]); comparison.rows.forEach(row => rows.push(["common_year_comparison", row.code, comparison.indicator, row.period, row.value, row.status, JSON.stringify({...comparison, rows: [row]})])); }
  return rows;
}
export default function ProductionDashboard({onNavigate}: {onNavigate?: (destination: ProductionDestination) => void}) {
  const tx = useCatalog(PRODUCTION_DASHBOARD_TEXT, "productionDashboardUi");
  const { language } = useI18n();
  const countryName = (entry: { code: string; name: string; flag?: string | null; iso2?: string }) =>
    entry.code === "WLD" ? tx("worldwide")
      : countryNameById(entry.code, language) ?? regionName(entry.iso2 ?? entry.flag, language, entry.name);
  const number = (value: number) => formatNumber(value, language);
  const decimal = new Intl.NumberFormat(language, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const date = (value: string | null | undefined) => value ? formatDateTime(value, language) : tx("unknown");
  const indicatorText = (metric: ProductionIndicator, key: "label" | "unit" | "description") =>
    language === "zh-CN" ? metric[key] : textOf(language, PRODUCTION_INDICATOR_TEXT[metric.id]?.[key], "productionIndicator", `${metric.id}.${key}`, metric[key]);
  const [catalog, setCatalog] = useState<ProductionCatalog | null>(null);
  const [country, setCountry] = useState("CHN"), [family, setFamily] = useState<ProductionFamily>("agriculture"), [year, setYear] = useState("latest");
  const [indicator, setIndicator] = useState(""), [snapshot, setSnapshot] = useState<ProductionSnapshot | null>(null), [series, setSeries] = useState<ProductionSeries | null>(null), [comparison, setComparison] = useState<ProductionCompare | null>(null);
  const [expanded, setExpanded] = useState(false), [range, setRange] = useState("10"), [revision, setRevision] = useState(0);
  const [industrialOpen, setIndustrialOpen] = useState(false);
  const [industrialSelection, setIndustrialSelection] = useState(DEFAULT_INDUSTRIAL_SELECTION);
  const [error, setError] = useState<Record<string, boolean>>({}), [busy, setBusy] = useState<Record<string, boolean>>({});
  const compareCountries = useThematicStore(s => s.production.comparison);
  const setCompareCountries = (value: string[] | ((previous: string[]) => string[])) => {
    const store = useThematicStore.getState();
    store.select('production', { comparison: typeof value === 'function' ? value(store.production.comparison) : value });
  };
  const currentYear = new Date().getFullYear();
  const fail = (key: string) => setError(e => ({...e, [key]: true}));
  useEffect(() => { const controller = new AbortController(); setBusy(b => ({...b, catalog: true})); setError(e => ({...e, catalog: false})); fetchProductionCatalog(controller.signal).then(data => {if (!controller.signal.aborted) setCatalog(data);}).catch(() => {if (!controller.signal.aborted) fail("catalog");}).finally(() => {if (!controller.signal.aborted) setBusy(b => ({...b, catalog: false}));}); return () => controller.abort(); }, [revision]);
  const indicators = useMemo(() => catalog?.indicators.filter(i => i.family === family) ?? [], [catalog, family]);
  const selected = indicators.find(i => i.id === indicator) ?? indicators[0];
  const metricId = selected?.id ?? "";
  useEffect(() => { const controller = new AbortController(); setSnapshot(null); setBusy(b => ({...b, snapshot: true})); setError(e => ({...e, snapshot: false})); fetchProductionSnapshot(country, year, family, controller.signal).then(data => {if (!controller.signal.aborted) setSnapshot(data);}).catch(() => {if (!controller.signal.aborted) fail("snapshot");}).finally(() => {if (!controller.signal.aborted) setBusy(b => ({...b, snapshot: false}));}); return () => controller.abort(); }, [country, year, family, revision]);
  useEffect(() => { const controller = new AbortController(); setSeries(null); setError(e => ({...e, series: false})); if (!metricId) return () => controller.abort(); setBusy(b => ({...b, series: true})); fetchProductionSeries(country, metricId, 1960, currentYear, controller.signal).then(data => {if (!controller.signal.aborted) setSeries(data);}).catch(() => {if (!controller.signal.aborted) fail("series");}).finally(() => {if (!controller.signal.aborted) setBusy(b => ({...b, series: false}));}); return () => controller.abort(); }, [country, metricId, currentYear, revision]);
  useEffect(() => { const controller = new AbortController(); setComparison(null); setBusy(b => ({...b, compare: false})); setError(e => ({...e, compare: false})); if (!expanded || !metricId || compareCountries.length < 2) return () => controller.abort(); setBusy(b => ({...b, compare: true})); fetchProductionCompare(compareCountries, metricId, year, controller.signal).then(data => {if (!controller.signal.aborted) setComparison(data);}).catch(() => {if (!controller.signal.aborted) fail("compare");}).finally(() => {if (!controller.signal.aborted) setBusy(b => ({...b, compare: false}));}); return () => controller.abort(); }, [expanded, compareCountries, metricId, year, revision]);
  const chosenCountry = catalog?.countries.find(c => c.code === country);
  const chartTimes = useMemo(() => range === "all" ? series?.time ?? [] : (series?.time ?? []).slice(-Number(range)), [series, range]);
  const chartValues = useMemo(() => range === "all" ? series?.values ?? [] : (series?.values ?? []).slice(-Number(range)), [series, range]);
  const message = (key: string) => busy[key] ? <p role="status">{tx("fetchingAnnualData")}</p> : error[key] ? <p role="alert">{tx("requestFailed")}</p> : null;
  const body = (large: boolean) => <div className={`production-dashboard cl-root ${large ? "is-expanded" : ""}`}>
    <style>{CLIMATE_THEME_CSS}</style>
    {(!expanded || large) && <ThematicControls domain="production" indicator={metricId} country={country} year={year} onCountry={setCountry} onYear={setYear} />}
    <nav className="production-tabs" aria-label={tx("productionSector")}>{families.map(({id, Icon}) => <button key={id} title={tx(id)} aria-pressed={family === id} onClick={() => {setFamily(id); setIndicator("");}}><Icon size={15}/><span>{tx(id)}</span></button>)}</nav>
    <div className="production-filters"><label>{tx("countryRegion")}<select aria-label={tx("productionCountryRegion")} value={country} onChange={e => setCountry(e.target.value)}>{catalog?.countries.map(c => <option key={c.code} value={c.code}>{countryName(c)} · {c.code}</option>) ?? <option value="CHN">{tx("chinaChn")}</option>}</select></label><label>{tx("reportYear")}<select aria-label={tx("productionReportYear")} value={year} onChange={e => setYear(e.target.value)}><option value="latest">{tx("latestAvailable")}</option>{Array.from({length: currentYear - 1959}, (_, i) => String(currentYear - i)).map(y => <option key={y}>{y}</option>)}</select></label></div>
    <div className="production-context">{chosenCountry && <Flag country={chosenCountry} alt={tx("flag", { name: countryName(chosenCountry) })}/>}<strong>{chosenCountry ? countryName(chosenCountry) : country}</strong><span>{tx("annualStatistics")}</span><button aria-label={tx("refreshProductionData")} onClick={() => setRevision(n => n + 1)}><RefreshCw size={13}/></button></div>
    {catalog?.country_catalog?.status !== "ok" && catalog?.country_catalog?.note && <p role="status">{language === "zh-CN" ? catalog.country_catalog.note : tx("fallbackCountries")}</p>}{message("catalog")}{message("snapshot")}
    <div className="production-metrics">{indicators.map(i => { const m = snapshot?.metrics[i.id]; return <button key={i.id} className="production-metric" aria-pressed={metricId === i.id} onClick={() => setIndicator(i.id)} title={indicatorText(i, "description")}><span>{indicatorText(i, "label")}</span><strong>{formatMetric(m?.value, i.unit, language)}</strong><small>{indicatorText(i, "unit")} · {m?.period ?? tx("reportPeriodUnknown")}</small><small>{productionStatus(m?.status ?? (busy.snapshot ? "loading" : undefined), language)}{m?.change_status === "ok" && i.unit === "%" && m.annual_change != null ? tx("yearOverYearChange", { v1: decimal.format(m.annual_change) }) : m?.annual_change_pct != null && m.change_status === "ok" ? tx("yearOverYearPercentage", { v1: decimal.format(m.annual_change_pct) }) : ""}</small></button>; })}</div>
    <div className="production-analysis"><div className="production-toolbar"><strong>{tx("indicatorHistory")}</strong><select aria-label={tx("productionHistoryRange")} value={range} onChange={e => setRange(e.target.value)}><option value="10">{tx("lastTenPeriods")}</option><option value="30">{tx("lastThirtyPeriods")}</option><option value="all">{tx("fullSequence")}</option></select><button disabled={!snapshot && !series && !comparison} onClick={() => exportMacro(`production-${country}-${metricId}-${year}`, productionExportRows(snapshot, series, comparison))}><Download size={13}/>{tx("exportRawRecords")}</button></div>
    {selected && <p className="production-description">{indicatorText(selected, "description")}</p>}{message("series")}
    {series && <MacroTrendChart times={chartTimes} values={chartValues} label={selected ? indicatorText(selected, "label") : series.label} unit={selected ? indicatorText(selected, "unit") : series.unit} source={series.source} selectedPeriod={year === "latest" ? null : year} onSelectPeriod={setYear} large={large}/>}
    {large && <section className="production-comparison"><h3>{tx("sameYearCrossCountryComparison")}</h3><p>{tx("latestPatternCommonYears")}</p><div className="production-compare-selects">{compareCountries.map((code, index) => <label key={index}>{tx("region") + " "} {number(index + 1)}<select aria-label={tx("compareRegion", { v1: number(index + 1) })} value={code} onChange={e => setCompareCountries(v => v.map((c, n) => n === index ? e.target.value : c))}>{catalog?.countries.filter(c => c.code === code || !compareCountries.includes(c.code)).map(c => <option key={c.code} value={c.code}>{countryName(c)}</option>)}</select></label>)}<button disabled={compareCountries.length >= 5 || !catalog?.countries.some(c => !compareCountries.includes(c.code))} onClick={() => {const next = catalog?.countries.find(c => !compareCountries.includes(c.code)); if (next) setCompareCountries(c => [...c, next.code]);}}>{tx("addRegion")}</button><button disabled={compareCountries.length <= 2} onClick={() => setCompareCountries(c => c.slice(0, -1))}>{tx("removeLastItem")}</button></div>{message("compare")}{comparison && <><p>{tx("commonReportPeriod")}{comparison.period ?? tx("noCommonYears")} · {language === "zh-CN" ? comparison.note : tx("comparisonNote")}</p><MacroCompareChart rows={comparison.rows.map(row => ({ ...row, name: countryName(row) }))} label={selected ? indicatorText(selected, "label") : comparison.label} unit={selected ? indicatorText(selected, "unit") : comparison.unit} source={comparison.source} period={comparison.period}/></>}</section>}
    </div>
    {family === "industry" && <section><button aria-expanded={industrialOpen} onClick={() => setIndustrialOpen(v => !v)}>{industrialOpen ? tx("collapse") : tx("open")} {" " + tx("unidoIndustrialStatisticsMonitoring")}</button>{industrialOpen && (!expanded || large) && <IndustrialMonitor country={country} selection={industrialSelection} onSelectionChange={setIndustrialSelection}/>}</section>}
    <details className="production-sources"><summary>{tx("mapProductionElementsCatalog")}</summary><p>{tx("currentMapDetails")}</p>{onNavigate && <button onClick={() => onNavigate("layers")}>{tx("viewMapProductionElementsCatalog")}</button>}</details>
    <details className="production-sources"><summary>{tx("dataScopeAndSources")}</summary><p>{tx("currentDataAccess")}</p>{selected && <p><a href={selected.method_url} target="_blank" rel="noreferrer">{indicatorText(selected, "label")} · {tx("officialIndicator")}</a><br/>{selected.source_code} · {selected.source}</p>}<p>{tx("sourceDataUpdate")}{date(snapshot?.metrics[metricId]?.source_last_updated)}<br/>{tx("currentCheck")}{date(snapshot?.checked_at)}</p><a href="https://datahelpdesk.worldbank.org/knowledgebase/topics/125589" target="_blank" rel="noreferrer">{tx("worldBankApiDocumentation")}</a><p>{tx("latestSnapshot")}</p></details>
    {onNavigate && <div className="production-links"><button onClick={() => onNavigate("power")}>{tx("powerSystem")}</button><button onClick={() => onNavigate("economy")}>{tx("macroEconomy")}</button><button onClick={() => onNavigate("analysis")}>{tx("analysisTools")}</button></div>}
  </div>;
  return <><header className="production-heading"><Factory size={18}/><strong>{tx("productionFactorsAnnualMonitoring")}</strong><button aria-label={tx("openProductionDashboard")} title={tx("dashboardAnalysis")} onClick={() => setExpanded(true)}><Maximize2 size={15}/></button></header>{body(false)}{expanded && <FloatingPanel title={tx("productionFactorsAnnualMonitoringDashboardAnalysis")} ariaLabel={tx("dashboardAria")} geom={geom} minW={360} onClose={() => setExpanded(false)}>{() => body(true)}</FloatingPanel>}</>;
}
