import { useCatalog as usePanelCatalog } from "../../i18n/catalog";
import { useI18n } from "../../i18n";
import { currentLanguage } from "../../i18n/store";
import { MACRO_DATA_VIEWS_TEXT } from "../../i18n/catalogs/macroDataViewsUi";
import { localizeMacroCompare, localizeMacroSeries } from "../../i18n/catalogs/p7Macro";
import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, Bookmark, ChartSpline, Ship, Activity, X } from "lucide-react";
import { fetchMacroCompare, fetchMacroSeries, fetchMacroPorts, fetchMacroQuakes, localizedFallbackCountries, type MacroCountry, type MacroIndicator, type MacroCompare, type MacroSeries, type MacroPort, type MacroQuake } from "../../api/macro";
import { useMacroStore } from "../../store/macroStore";
import { Flag, formatMetric, exportMacro } from "./macroUi";
import { MacroCompareChart, MacroTrendChart } from "./MacroCharts";

export function useCompare(indicator: string, year: string, refresh: number, enabled: boolean, tx?: (id: string, values?: Record<string, string | number>) => string) {
  const codes = useMacroStore(s => s.compare).join(",");
  const { language } = useI18n();
  const [data, setData] = useState<MacroCompare | null>(null), [error, setError] = useState("");
  const fallbackTx = (id: string) => MACRO_DATA_VIEWS_TEXT[id]?.["zh-CN"] ?? id;
  const t = tx ?? fallbackTx;
  const localizedData = useMemo(() => data ? localizeMacroCompare(data, language) : null, [data, language]);
  const period = localizedData?.period ?? (year === "latest" ? localizedData ? t("noCommonPeriod") : t("parsingCommonPeriodShort") : year);
  useEffect(() => {
    if (!enabled) return;
    const c = new AbortController(); setData(null); setError("");
    fetchMacroCompare(codes.split(","), indicator, year, c.signal).then(d => { if (!c.signal.aborted) setData(d); }).catch(() => { if (!c.signal.aborted) setError(t("compareDataUnavailable")); });
    return () => c.abort();
  }, [codes, indicator, year, refresh, enabled]);
  return { data: localizedData, error, period };
}

export function CompareView({ countries, candidateCountries = countries, indicators, year, refresh }: { candidateCountries?: MacroCountry[]; countries: MacroCountry[]; indicators: MacroIndicator[]; year: string; refresh: number }) {
  const tx = usePanelCatalog(MACRO_DATA_VIEWS_TEXT, "macroDataViewsUi");
  const [indicator, setIndicator] = useState("gdp"), codes = useMacroStore(s => s.compare), toggle = useMacroStore(s => s.toggleCompare);
  const { data, error, period } = useCompare(indicator, year, refresh, true, tx);
  return <>
    <div className="context"><div><h2>{tx("regionComparison")}</h2><p>{tx("sameIndicatorCommonPeriod", { v1: period })}</p></div><button className="btn primary" disabled={!data} onClick={() => data && exportMacro(`${tx("ggipCompareExport")}-${indicator}-${period}`, [[tx("csvRegion"), tx("csvIndicator"), tx("csvRawValue"), tx("csvUnit"), tx("csvPeriod"), tx("csvSource"), tx("csvStatus"), tx("csvScope")], ...data.rows.map(r => [r.name, data.label, r.value, data.unit, r.period, data.source, r.status, data.note])])}><ArrowUpRight size="1em" />{tx("exportComparisonTable")}</button></div>
    <section className="panel"><div className="compare-controls">
      <select className="select" aria-label={tx("compareIndicators")} value={indicator} onChange={e => setIndicator(e.target.value)}>{indicators.map(i => <option key={i.id} value={i.id}>{i.label}</option>)}</select>
      {codes.map(code => countries.find(c => c.code === code) ?? { code, name: code, flag: null, lon: null, lat: null }).map(c => <button key={c.code} className="btn compare-chip active" aria-label={tx("removeCompareV1", { v1: String(c.name) })} disabled={codes.length <= 2} onClick={() => toggle(c.code)}><Flag country={c} />{c.name}<X size="1em" /></button>)}
      <select className="select" aria-label={tx("addCompareRegion")} value="" disabled={codes.length >= 5} onChange={e => { if (e.target.value) toggle(e.target.value); }}><option value="">{tx("addCountryOrRegion")}</option>{candidateCountries.filter(c => c.code !== "WLD" && !codes.includes(c.code)).map(c => <option value={c.code} key={c.code}>{c.name}</option>)}</select><span className="hint">{tx("chooseRegions2to5")}</span>
    </div>
    {error ? <div role="alert" className="macro-message">{error}</div> : !data ? <div className="macro-message">{tx("loadingCompareDataV1", { v1: period })}</div> : <>
      <MacroCompareChart rows={data.rows} label={indicators.find(i => i.id === data.indicator)?.label ?? data.label} unit={data.unit} source={data.source} period={data.period} onSelectCountry={code => { useMacroStore.getState().setCountry(code); useMacroStore.getState().setPage("region"); }} />
      <div className="panel-footer">{data.source} · {data.note} {" " + tx("selectableObjects")}</div>
    </>}
    </section>
  </>;
}

export function SeriesView({ country, indicators, refresh, compact = false, selectedPeriod, onSelectPeriod, selectedIndicator, onIndicatorChange, countries = localizedFallbackCountries(currentLanguage()), candidateCountries = countries, allowCompare = false }: { country: string; indicators: MacroIndicator[]; refresh: number; compact?: boolean; selectedPeriod?: string | null; onSelectPeriod?: (v: string) => void; selectedIndicator?: string; onIndicatorChange?: (v: string) => void; countries?: MacroCountry[]; candidateCountries?: MacroCountry[]; allowCompare?: boolean }) {
  const tx = usePanelCatalog(MACRO_DATA_VIEWS_TEXT, "macroDataViewsUi");
  const { language } = useI18n();
  const [localIndicator, setLocalIndicator] = useState("gdp"), [start, setStart] = useState("2015"), [index, setIndex] = useState(false);
  const [comparisonCodes, setComparisonCodes] = useState<string[]>([]), [otherData, setOtherData] = useState<{ code: string; data: MacroSeries | null; error: string }[]>([]), [othersLoading, setOthersLoading] = useState(false);
  const indicator = selectedIndicator ?? localIndicator;
  const setIndicator = (id: string) => { setLocalIndicator(id); onIndicatorChange?.(id); };
  const [data, setData] = useState<MacroSeries | null>(null), [error, setError] = useState(""), [primaryLoading, setPrimaryLoading] = useState(true);
  const codes = allowCompare ? comparisonCodes.filter(code => code !== country).join(",") : "";
  const name = (code: string) => countries.find(c => c.code === code)?.name ?? code;
  const viewData = useMemo(() => data ? localizeMacroSeries(data, language) : null, [data, language]);
  const viewOtherData = useMemo(() => otherData.map(row => {
    const localized = row.data ? localizeMacroSeries(row.data, language) : null;
    const error = row.error && localized?.status === "failed" ? localized.note || row.error : row.error;
    return { ...row, data: localized, error };
  }), [otherData, language]);
  useEffect(() => {
    const c = new AbortController(); setData(null); setError(""); setPrimaryLoading(true);
    fetchMacroSeries(country, indicator, Number(start), new Date().getUTCFullYear(), c.signal).then(d => { if (!c.signal.aborted) setData(d); }).catch(() => { if (!c.signal.aborted) setError(tx("currentRegionHistoryUnavailable")); }).finally(() => { if (!c.signal.aborted) setPrimaryLoading(false); });
    return () => c.abort();
  }, [country, indicator, start, refresh]);
  useEffect(() => {
    const c = new AbortController(); setOtherData([]);
    if (!codes) { setOthersLoading(false); return () => c.abort(); }
    setOthersLoading(true);
    Promise.all(codes.split(",").map(async code => {
      try { const d = await fetchMacroSeries(code, indicator, Number(start), new Date().getUTCFullYear(), c.signal); return { code, data: d, error: d.status === "failed" ? d.note || tx("sourceUnavailableBrief") : "" }; }
      catch { return { code, data: null, error: tx("seriesRequestFailed") }; }
    })).then(rows => { if (!c.signal.aborted) { setOtherData(rows); setOthersLoading(false); } });
    return () => c.abort();
  }, [codes, indicator, start, refresh]);
  const primaryFailed = !!error || viewData?.status === "failed";
  const available = useMemo(() => viewOtherData.filter(row => row.data && !row.error && (!viewData || row.data.unit === viewData.unit)), [viewOtherData, viewData]);
  const plotData = viewData ?? available[0]?.data ?? null;
  const unit = plotData?.unit ?? indicators.find(i => i.id === indicator)?.unit ?? "";
  const seriesLabel = indicators.find(i => i.id === indicator)?.label ?? plotData?.label ?? indicator;
  const times = useMemo(() => [...new Set([...(viewData?.time ?? []), ...available.flatMap(row => row.data?.time ?? [])])].sort((a, b) => Number(a) - Number(b)), [viewData, available]);
  const lines = useMemo(() => [{ code: country, data: primaryFailed ? null : viewData }, ...available.map(row => ({ code: row.code, data: row.data }))].map(row => { const lookup = new Map(row.data?.time.map((t, i) => [t, row.data!.values[i]]) ?? []); return { ...row, values: times.map(t => lookup.get(t) ?? null) }; }), [country, primaryFailed, viewData, available, times]);
  const usable = lines.filter(line => line.data && line.values.some(v => v != null));
  const baseIndex = times.findIndex((_, i) => usable.length > 0 && usable.every(line => line.values[i] != null && line.values[i]! > 0));
  const canIndex = unit !== "%" && unit !== "‰" && baseIndex >= 0;
  const indexed = index && canIndex && !primaryLoading && !othersLoading;
  const transformed = useMemo(() => lines.map(line => ({ ...line, values: indexed ? line.values.map(v => v == null ? null : v / line.values[baseIndex]! * 100) : line.values })), [lines, indexed, baseIndex]);
  const values = transformed[0].values;
  const additionalSeries = useMemo(() => transformed.slice(1).map((line, i) => ({ code: line.code, name: name(line.code), values: line.values, color: ["#d28a21", "#b660cc", "#13a0a0", "#dc6173"][i % 4] })), [transformed, countries]);
  let last = -1; lines[0].values.forEach((v, i) => { if (v != null) last = i; });
  const selectedIndex = selectedPeriod ? times.indexOf(selectedPeriod) : last;
  const exportSeries = () => exportMacro(`${tx("ggipTrendExport")}-${indicator}`, [[tx("csvRegion"), tx("csvCode"), tx("csvPeriod"), tx("csvIndicator"), tx("csvRawValue"), tx("csvUnit"), tx("csvSource"), tx("csvStatus"), tx("csvScope")], ...[{ code: country, data: viewData, error: error || (viewData?.status === "failed" ? viewData.note : "") }, ...viewOtherData].flatMap(row => times.map(t => { const pos = row.data?.time.indexOf(t) ?? -1; const v = pos >= 0 ? row.data?.values[pos] ?? null : null; return [name(row.code), row.code, t, seriesLabel, v, row.data?.unit ?? unit, row.data?.source ?? "World Bank WDI", row.error ? "failed" : v == null ? "missing" : "ok", row.error || row.data?.note || tx("missingNoZeroFill")]; }))]);
  return <section className="panel">
    <div className="panel-head"><div className="panel-title"><ChartSpline size="1.2em" />{compact ? tx("longTermTrend") : tx("historicalSeries")}</div><span className="hint">{plotData?.source ?? tx("worldBankWdi")} {" " + tx("annual")}</span></div>
    <div className="chart-wrap"><div style={{ display: "flex", gap: ".5em", flexWrap: "wrap", marginBottom: ".8em" }}>
      <select className="select" aria-label={compact ? tx("overviewTrendIndicators") : tx("trendIndicators")} value={indicator} onChange={e => { setIndex(false); setIndicator(e.target.value); }}>{indicators.map(i => <option key={i.id} value={i.id}>{i.label}</option>)}</select>
      {!compact && <><select className="select" aria-label={tx("trendStartYear")} value={start} onChange={e => setStart(e.target.value)}>{[1980, 1990, 2000, 2010, 2015, 2020].map(y => <option key={y}>{y}</option>)}</select><button className={`btn ${indexed ? "active" : ""}`} disabled={!canIndex || primaryLoading || othersLoading} title={tx("normalizePositivePeriod")} onClick={() => setIndex(!index)}>{tx("commonBase100")}</button><button className="btn" disabled={!plotData || primaryLoading || othersLoading} onClick={exportSeries}>{tx("exportAllRegions")}</button></>}
    </div>
    {allowCompare && <div className="compare-controls" aria-label={tx("trendRegionComparison")}>
      <span className="hint">{tx("current")}{name(country)} {" " + tx("maxRegions")}</span>
      <select className="select" aria-label={tx("addComparisonRegion")} value="" disabled={codes.split(",").filter(Boolean).length >= 4} onChange={e => { if (e.target.value) setComparisonCodes(previous => [...new Set([...previous.filter(code => code !== country), e.target.value])].slice(0, 4)); }}><option value="">{tx("addCountryOrRegion")}</option>{candidateCountries.filter(c => c.code !== country && !codes.split(",").includes(c.code)).map(c => <option value={c.code} key={c.code}>{c.name}</option>)}</select>
      {codes.split(",").filter(Boolean).map(code => <button className="btn" key={code} aria-label={tx("removeRegion", { v1: String(name(code)) })} onClick={() => setComparisonCodes(previous => previous.filter(item => item !== code))}><Flag country={countries.find(c => c.code === code) ?? { code, name: code, flag: null, lon: null, lat: null }} />{name(code)} <X size="1em" /></button>)}
      {!!codes && <button className="btn" onClick={() => setComparisonCodes([])}>{tx("clearComparison")}</button>}
    </div>}
    {primaryLoading && <div role="status" className="macro-message">{tx("loadingCurrentRegion")}</div>}
    {othersLoading && <div role="status" className="macro-message">{tx("loadingComparisonRegion")}</div>}
    {primaryFailed && <div role="alert">{name(country)}：{error || viewData?.note}</div>}
    {viewOtherData.filter(row => row.error || (row.data && row.data.unit !== unit)).map(row => <div key={row.code} role="alert">{name(row.code)}：{row.error || tx("unitMismatch")}</div>)}
    {!plotData ? <div className="macro-message">{primaryFailed ? tx("noHistoricalSeriesAvailable") : tx("loadingHistoricalSeries")}</div> : <>
      <div className="chart-value"><strong>{selectedIndex < 0 ? selectedPeriod ? tx("selectedPeriodOutOfRange") : tx("noDataAvailable") : formatMetric(lines[0].values[selectedIndex], unit)}</strong><span>{name(country)} · {selectedIndex >= 0 ? `${times[selectedIndex]} · ${unit}` : unit}</span></div>
      <MacroTrendChart key={`${country}-${indicator}-${start}-${indexed}-${codes}`} values={values} times={times} large={!compact} label={`${seriesLabel}${indexed ? tx("commonBaseIndexSuffix") : ""}`} primaryName={name(country)} additionalSeries={additionalSeries} unit={indexed ? tx("index") : unit} source={plotData.source} selectedPeriod={selectedPeriod} onSelectPeriod={onSelectPeriod} />
      <div className="panel-footer">{indexed ? tx("commonBasePeriod", { v1: String(times[baseIndex]) }) : tx("sameIndicatorAlignByReportYear")} · {plotData.note}</div>
    </>}
    </div>
  </section>;
}
export function useMacroContext(refresh: number, enabled = true) {
  const [ports, setPorts] = useState<MacroPort[] | null>(null), [quakes, setQuakes] = useState<MacroQuake[] | null>(null), [portError, setPortError] = useState(false), [quakeError, setQuakeError] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const c = new AbortController(); setPortError(false); setQuakeError(false);
    fetchMacroPorts(c.signal).then(d => { if (!c.signal.aborted) setPorts(d); }).catch(() => { if (!c.signal.aborted) setPortError(true); });
    fetchMacroQuakes(c.signal).then(d => { if (!c.signal.aborted) setQuakes(d); }).catch(() => { if (!c.signal.aborted) setQuakeError(true); });
    return () => c.abort();
  }, [refresh, enabled]);
  return { ports, quakes, portError, quakeError };
}

export function ContextCards({ context, onLocate }: { context: ReturnType<typeof useMacroContext>; onLocate: (lon: number, lat: number) => void }) {
  const tx = usePanelCatalog(MACRO_DATA_VIEWS_TEXT, "macroDataViewsUi");
  const { language } = useI18n();
  return <div className="lower" style={{ gridTemplateColumns: "1fr 1fr" }}>
    <section className="panel"><div className="panel-head"><div className="panel-title"><Ship size="1.2em" />{tx("globalPortNodes")}</div><span className="hint">{tx("portWatchReferenceDirectory")}</span></div>
      <div className="attention">{context.portError ? <p className="macro-error">{tx("portDirectoryNotAvailable")}</p> : !context.ports ? <p className="macro-message">{tx("loadingPortNodes")}</p> : context.ports.slice(0, 4).map(p => <button className="region" key={p.id} onClick={() => onLocate(p.lon, p.lat)}><Ship size="1.15em" /><span className="region-body">{p.name}<small style={{ display: "block", color: "var(--muted)" }}>{p.country}</small></span><span>{tx("location")}</span><ArrowUpRight size="1em" /></button>)}</div>
      <div className="panel-footer">{tx("directoryOriginalActivityFieldNotDeclaredStatisticalPeriod")}</div>
    </section>
    <section className="panel"><div className="panel-head"><div className="panel-title"><Activity size="1.2em" />{tx("globalEventBackground")}</div><span className="hint">{tx("usgsRecent24HoursM4Plus")}</span></div>
      <div className="attention">{context.quakeError ? <p className="macro-error">{tx("earthquakeEventsNotAvailable")}</p> : !context.quakes ? <p className="macro-message">{tx("loadingEarthquakeEvents")}</p> : context.quakes.length === 0 ? <p className="macro-message">{tx("noMatchingEventsForQuery")}</p> : context.quakes.slice(0, 4).map(q => <button className="region" key={q.id} onClick={() => onLocate(q.lon, q.lat)}><Activity size="1.1em" /><span className="region-body">{q.title}<small style={{ display: "block", color: "var(--muted)" }}>{q.time ? new Date(q.time).toLocaleString(language) : tx("timeNotProvided")}</small></span><ArrowUpRight size="1em" /></button>)}</div>
      <div className="panel-footer">{tx("globalBackgroundClickToLocate")}</div>
    </section>
  </div>;
}

export function WatchView({ countries, onLocate }: { countries: MacroCountry[]; onLocate: (lon: number, lat: number, zoom?: number) => void }) {
  const tx = usePanelCatalog(MACRO_DATA_VIEWS_TEXT, "macroDataViewsUi");
  const codes = useMacroStore(s => s.watch), current = useMacroStore(s => s.country), toggle = useMacroStore(s => s.toggleWatch);
  const open = (c: MacroCountry) => { useMacroStore.getState().setCountry(c.code); useMacroStore.getState().setPage("region"); };
  return <><div className="context"><div><h2>{tx("myFavorites")}</h2><p>{tx("favoritesListSavedLocally")}</p></div><button className="btn primary" onClick={() => toggle(current)}><Bookmark size="1em" />{codes.includes(current) ? tx("unfavoriteCurrent") : tx("favoriteCurrentRegion")}</button></div>
    {!codes.length && <div className="macro-message">{tx("noFavoriteRegionsAddedYet")}</div>}
    <div className="macro-watch">{codes.map(code => { const c = countries.find(c => c.code === code); if (!c) return null; return <section key={code} className="panel watch-card"><h3><Flag country={c} />{c.name}<button className="btn icon-only" style={{ marginLeft: "auto" }} aria-label={tx("unfavoriteV1", { v1: String(c.name) })} onClick={() => toggle(code)}><X size="1em" /></button></h3><p>{tx("economicTransportEnergyIndicatorsIndependentReportPeriod")}</p><button className="btn" onClick={() => open(c)}>{tx("openProfile") + " "} <ArrowUpRight size="1em" /></button><button className="btn" style={{ marginLeft: ".5em" }} disabled={c.lon == null || c.lat == null} title={c.lon == null || c.lat == null ? tx("sourceDoesNotProvideCoordinates") : tx("locateToSourceProvidedCapitalReferenceCoordinates")} onClick={() => { if (c.lon != null && c.lat != null) onLocate(c.lon, c.lat, code === "WLD" ? 1 : 4); }}>{tx("locateMap")}</button></section>; })}</div>
  </>;
}
