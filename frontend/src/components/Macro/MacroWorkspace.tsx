import { useCatalog as usePanelCatalog } from "../../i18n/catalog";
import { MACRO_WORKSPACE_TEXT } from "../../i18n/catalogs/macroWorkspaceUi";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLanguage } from "../../i18n";
import { countryName as countryNameById } from "../../i18n/catalogs/countryNames";
import { regionName } from "../../i18n/regionNames";
import { MACRO_EXTRA_TEXT, MACRO_INDICATOR_TEXT } from "../../i18n/catalogs/macroIndicators";
import { localizeMacroSnapshot, macroDescription } from "../../i18n/catalogs/p7Macro";
import { Activity, ArrowUpRight, Bookmark, ChartSpline, Cpu, GraduationCap, Download, Globe2, LayoutGrid, MapPinned, Maximize2, Minimize2, Moon, Plane, RefreshCw, Scale, Settings2, Ship, Stethoscope, Sun, TrendingUp, Zap } from "lucide-react";
import FloatingPanel, { type PanelGeom } from "../Layout/FloatingPanel";
import { FALLBACK_COUNTRIES, fetchMacroCatalog, fetchMacroSnapshot, type MacroCountry, type MacroIndicator, type MacroSnapshot, type MacroPort } from "../../api/macro";
import { useMacroStore, type MacroPage } from "../../store/macroStore";
import { useAppearanceStore } from "../../store/appearanceStore";
import { useMapStore } from "../../store/mapStore";
import { Flag, formatMetric, exportMacro } from "./macroUi";
import MacroCountryFilters from "./MacroCountryFilters";
import MacroRisks from "./MacroRisks";
import MacroLiveSection from "./MacroLiveSection";
import MacroDomainSection from "./MacroDomainSection";
import MacroOrganizations from "./MacroOrganizations";
import LivelihoodWorkspace from "./LivelihoodWorkspace";
import HdiCard from "./HdiCard";
import { CompareView, SeriesView, WatchView, useCompare, useMacroContext, ContextCards } from "./MacroDataViews";
import "./macro.css";
import { MacroCompareChart } from "./MacroCharts";
import { CLIMATE_THEME_CSS } from "../Climate/charts/common";
import { viewportW, viewportH } from "../../utils/pageZoom";

export type MacroDestination = "economy" | "aircraft" | "ships" | "power" | "weather" | "analysis";
const pages: [MacroPage, typeof Globe2][] = [["overview", LayoutGrid], ["region", MapPinned], ["live", Activity], ["compare", Scale], ["trend", ChartSpline], ["watch", Bookmark], ["organizations", Globe2], ["risks", Activity], ["livelihood", Globe2], ["health", Stethoscope], ["tech", Cpu], ["education", GraduationCap]];
const fallbackIndicators: MacroIndicator[] = Object.entries(MACRO_INDICATOR_TEXT).map(([id, row]) => ({ id, label: row.label["zh-CN"], unit: row.unit["zh-CN"], description: row.description["zh-CN"] }));
const metricIcons: Record<string, typeof Globe2> = { gdp: TrendingUp, growth: Activity, population: Globe2, air_passengers: Plane, container_teu: Ship, renewables: Zap };
let savedGeom: PanelGeom | null = null;

function WorldMap({ countries, country, ports, onSelect, onLocate }: { countries: MacroCountry[]; country: string; ports: MacroPort[] | null; onSelect: (code: string) => void; onLocate: (lon: number, lat: number) => void }) {
  const tx = usePanelCatalog(MACRO_WORKSPACE_TEXT, "macroWorkspaceUi");
  const [paths, setPaths] = useState<{ code: string; name: string; d: string }[]>([]), [error, setError] = useState(false);
  useEffect(() => { const c = new AbortController(); fetch("/media/macro/world.json", { signal: c.signal }).then(r => { if (!r.ok) throw Error(); return r.json(); }).then(d => setPaths(d)).catch(() => { if (!c.signal.aborted) setError(true); }); return () => c.abort(); }, []);
  const active = countries.find(c => c.code === country);
  const visiblePorts = (ports ?? []).slice(0, 8);
  return <section className="panel"><div className="panel-head"><div className="panel-title"><Globe2 size="1.2em" />{tx("countryProfileOrPort")}</div><span className="hint">{tx("countryBoundariesAndPorts")}</span></div>
    <div className="map-shell"><span className="map-tip">{tx("globalScope")}</span><span className="map-chip">{active?.name ?? tx("globalScopeLabel")}</span>
      {error && <p className="macro-message">{tx("mapOutlineNotAvailable")}</p>}
      <svg className="world" viewBox="0 20 1080 440" role="group" aria-label={tx("macroCountryAndPortMap")}>
        {Array.from({ length: 13 }, (_, i) => <path key={`v${i}`} className="graticule" d={`M${i * 90},20V460`} />)}
        {Array.from({ length: 7 }, (_, i) => <path key={`h${i}`} className="graticule" d={`M0,${i * 70 + 20}H1080`} />)}
        {paths.map(p => { const c = countries.find(c => c.flag?.toUpperCase() === p.code); return <path key={`${p.code}-${p.name}`} d={p.d} className={`country ${active?.flag?.toUpperCase() === p.code ? "selected" : ""}`} role={c ? "button" : undefined} aria-label={c ? tx("viewImage", { v1: String(c.name) }) : undefined} tabIndex={c ? 0 : undefined} onClick={() => c && onSelect(c.code)} onKeyDown={e => { if (c && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onSelect(c.code); } }}><title>{c?.name ?? p.name}{c ? tx("viewProfile") : ""}</title></path>; })}
        {visiblePorts.map(p => { const x = (p.lon + 180) * 3, y = (90 - p.lat) * 3; return <g key={p.id} role="button" tabIndex={0} aria-label={tx("locatePortV1", { v1: String(p.name) })} onClick={() => onLocate(p.lon, p.lat)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onLocate(p.lon, p.lat); } }} style={{ cursor: "pointer" }}><title>{tx("portWatchTitle", { v1: String(p.name) })}</title><circle cx={x} cy={y} r={7} fill="var(--blue)" opacity={.25} /><circle cx={x} cy={y} r={2.7} fill="var(--blue)" /></g>; })}
      </svg>
      <div className="map-legend"><span><i className="legend-key" />{tx("portWatchPorts")}</span></div>
    </div><div className="map-foot"><span>{tx("naturalEarthFoot")}</span><span>{tx("countryRangeSeeRegion")}</span></div>
  </section>;
}

export default function MacroWorkspace({ onNavigate }: { onNavigate: (tab: MacroDestination) => void }) {
  const tx = usePanelCatalog(MACRO_WORKSPACE_TEXT, "macroWorkspaceUi");
  const page = useMacroStore(s => s.page), country = useMacroStore(s => s.country), pinned = useMacroStore(s => s.pinned), watch = useMacroStore(s => s.watch);
  const theme = useAppearanceStore(s => s.theme), setTheme = useAppearanceStore(s => s.setTheme);
  const language = useLanguage();
  const [rawCountries, setCountries] = useState(FALLBACK_COUNTRIES);
  const [rawIndicators, setIndicators] = useState(fallbackIndicators);
  const countries = useMemo(() => language === "zh-CN" ? rawCountries : rawCountries.map(c => ({
    ...c, name: c.code === "WLD" ? tx("global")
      : countryNameById(c.code, language) ?? regionName(c.iso2 ?? c.flag, language, c.name),
  })), [rawCountries, language, tx]);
  const indicators = useMemo(() => rawIndicators.map(i => {
    const text = MACRO_INDICATOR_TEXT[i.id];
    const extra = MACRO_EXTRA_TEXT[i.id];
    return {
      ...i,
      label: language === "zh-CN" ? i.label : text?.label[language] ?? extra?.label[language] ?? i.label,
      unit: language === "zh-CN" ? i.unit : text?.unit[language] ?? extra?.unit[language] ?? i.unit,
      description: macroDescription(language, (i as { description_id?: string }).description_id ?? i.id, text?.description[language] ?? i.description),
    };
  }), [rawIndicators, language]);
  const livelihoodCompare = useMacroStore(s => s.compare);
  const [candidateCodes, setCandidateCodes] = useState<string[] | null>(null);
  const candidateCountries = candidateCodes ? countries.filter(c => candidateCodes.includes(c.code)) : countries;
  const [catalogError, setCatalogError] = useState(false), [year, setYear] = useState("latest"), [refresh, setRefresh] = useState(0);
  const [trendIndicator, setTrendIndicator] = useState("gdp");
  const [snapshot, setSnapshot] = useState<MacroSnapshot | null>(null), [error, setError] = useState(false), [config, setConfig] = useState(false);
  const viewSnapshot = useMemo(() => snapshot ? localizeMacroSnapshot(snapshot, language) : null, [snapshot, language]);
  const [large, setLarge] = useState(false), [, force] = useState(0), root = useRef<HTMLDivElement>(null);
  const [isFull, setIsFull] = useState(false);
  // 实时页懒挂载后常驻：切走只隐藏，避免每次切回都重新拉数、丢缓冲
  const [liveMounted, setLiveMounted] = useState(page === "live");
  useEffect(() => { if (page === "live") setLiveMounted(true); }, [page]);
  const beforeFull = useRef<PanelGeom | null>(null);
  const normalGeom = (): PanelGeom => {
    const w = Math.min(1120, Math.max(320, viewportW() - 80));
    const h = Math.min(740, Math.max(360, viewportH() - 110));
    return { x: Math.max(0, (viewportW() - w) / 2), y: Math.max(32, (viewportH() - h) / 2), w, h };
  };
  const geom = useRef<PanelGeom>(savedGeom && savedGeom.w <= 1280 && savedGeom.h <= 850 ? { ...savedGeom } : normalGeom());
  const modeRef = useRef(false);
  const context = useMacroContext(refresh, page === "overview");
  const comparison = useCompare(trendIndicator, year, refresh, page === "overview");
  const active = countries.find(c => c.code === country) ?? { code: country, name: country, flag: null, lon: null, lat: null };

  useEffect(() => { const c = new AbortController(); fetchMacroCatalog(c.signal).then(d => { if (d.countries?.length) setCountries(d.countries); if (d.indicators?.length) setIndicators(d.indicators); setCatalogError(d.country_catalog?.status === "fallback"); }).catch(() => { if (!c.signal.aborted) setCatalogError(true); }); return () => c.abort(); }, [refresh]);
  useEffect(() => {
    if (page !== "overview" && page !== "region" && page !== "health" && page !== "tech" && page !== "education") return;
    const c = new AbortController(); setSnapshot(null); setError(false);
    fetchMacroSnapshot(country, year, c.signal).then(d => { if (!c.signal.aborted) setSnapshot(d); }).catch(() => { if (!c.signal.aborted) setError(true); });
    return () => c.abort();
  }, [country, year, refresh, page]);
  useEffect(() => {
    // 默认打开普通窗口；大屏/全屏仅在用户主动选择时开启。
    const initial = savedGeom && savedGeom.w <= 1280 && savedGeom.h <= 850 ? { ...savedGeom } : normalGeom();
    Object.assign(geom.current, initial); setLarge(false); force(n => n + 1);
    return () => { if (!modeRef.current) savedGeom = { ...geom.current }; };
  }, []);
  useEffect(() => { modeRef.current = large || isFull; }, [large, isFull]);
  useEffect(() => { const update = () => { if (isFull || large) { Object.assign(geom.current, isFull ? { x: 0, y: 0, w: viewportW(), h: viewportH() } : { x: 16, y: 32, w: viewportW() - 32, h: viewportH() - 54 }); force(n => n + 1); } }; window.addEventListener("resize", update); return () => window.removeEventListener("resize", update); }, [large, isFull]);
  const leaveFull = () => { if (beforeFull.current) Object.assign(geom.current, beforeFull.current); setIsFull(false); force(n => n + 1); };
  useEffect(() => { const change = () => { if (isFull && !document.fullscreenElement) leaveFull(); }; document.addEventListener("fullscreenchange", change); return () => document.removeEventListener("fullscreenchange", change); }, [isFull]);
  const resize = (maximize: boolean) => { setLarge(maximize); Object.assign(geom.current, maximize ? { x: 16, y: 32, w: viewportW() - 32, h: viewportH() - 54 } : normalGeom()); force(n => n + 1); };
  const fullscreen = async () => {
    if (document.fullscreenElement) { await document.exitFullscreen(); leaveFull(); return; }
    if (isFull) { leaveFull(); return; }
    beforeFull.current = { ...geom.current }; setIsFull(true);
    Object.assign(geom.current, { x: 0, y: 0, w: viewportW(), h: viewportH() }); force(n => n + 1);
    try { await root.current?.closest<HTMLElement>('[role="dialog"]')?.requestFullscreen(); } catch { /* 内置浏览器不支持原生全屏时，仍以整个应用视口显示。 */ }
  };
  const close = () => { if (document.fullscreenElement || isFull) { void fullscreen(); return; } useMacroStore.getState().setOpen(false); };
  const setPage = (p: MacroPage) => useMacroStore.getState().setPage(p);
  const select = (code: string) => { useMacroStore.getState().setCountry(code); setPage("region"); };
  const locate = (lon: number, lat: number, zoom = 7) => { useMapStore.getState().flyTo(lat, lon, zoom); useMacroStore.getState().setOpen(false); };
  const selectedMetrics = pinned.map(id => indicators.find(i => i.id === id)).filter((i): i is MacroIndicator => !!i);
  const exportSnapshot = () => viewSnapshot && exportMacro(`${tx("ggipMacroExport")}-${country}`, [[tx("csvRegion"), tx("csvIndicator"), tx("csvRawValue"), tx("csvUnit"), tx("csvPeriod"), tx("csvSource"), tx("csvStatus"), tx("csvScope")], ...Object.entries(viewSnapshot.metrics).map(([key, m]) => [viewSnapshot.label, indicators.find(i => i.id === key)?.label ?? key, m.value, m.unit, m.period, m.source, m.status, m.note])]);

  return <FloatingPanel title={tx("workspaceTitle")} ariaLabel={tx("workspace")} geom={geom.current} minW={Math.min(480, viewportW())} minH={Math.min(400, viewportH())} zIndex={850} onClose={close}>
    {size => <div ref={root} className="macro-workspace cl-root" data-theme={theme} data-window-mode={isFull ? "fullscreen" : large ? "large" : "window"} style={{ height: Math.max(300, (size?.h ?? geom.current.h - 50) - 22), fontSize: `${Math.min(16, Math.max(11.5, 13 * Math.pow((size?.w ?? geom.current.w) / 1440, .25)))}px` }}>
      <style>{CLIMATE_THEME_CSS}</style>
      <div className="titlebar"><div className="brand"><div className="brand-mark"><Globe2 size="1.3em" /></div><div><h1>{tx("ggipMacroBrand")}</h1><p>{tx("ggipMacroTagline")}</p></div></div><div className="tools"><button className="btn icon-only" aria-label={tx("switchMacroTheme")} title={tx("switchTheme")} onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme === "dark" ? <Sun size="1.2em" /> : <Moon size="1.2em" />}</button><button className="btn" disabled={isFull} onClick={() => resize(!large)}>{large ? <Minimize2 size="1em" /> : <Maximize2 size="1em" />}{large ? tx("windowMode") : tx("largeMode")}</button><button className="btn icon-only" aria-label={isFull ? tx("exitMacroFullscreen") : tx("enterMacroFullscreen")} title={isFull ? tx("exitFullscreen") : tx("enterFullscreen")} onClick={() => void fullscreen()}>{isFull ? <Minimize2 size="1.1em" /> : <Maximize2 size="1.1em" />}</button></div></div>
      <div className="toolbar"><nav className="tabs" aria-label={tx("tabList")}>{pages.map(([id, Icon]) => <button className={`tab ${page === id ? "active" : ""}`} key={id} aria-current={page === id ? "page" : undefined} onClick={() => setPage(id)}><Icon size="1.2em" />{tx("page." + id)}</button>)}</nav><div className="filters"><button className={`btn ${country === "WLD" ? "active" : ""}`} aria-pressed={country === "WLD"} onClick={() => { useMacroStore.getState().setCountry("WLD"); setPage("overview"); }}><Globe2 size="1em" />{tx("globalOverview")}</button><select className="select" aria-label={tx("regionSelector")} value={country} onChange={e => useMacroStore.getState().setCountry(e.target.value)}>{!candidateCountries.some(c => c.code === country) && <option value={country}>{tx("currentSelection", { name: active.name })}</option>}{candidateCountries.map(c => <option value={c.code} key={c.code}>{c.code === "WLD" ? tx("allCountries") : c.name}</option>)}</select><select className="select" aria-label={tx("macroReportPeriod")} disabled={page === "risks"} title={page === "risks" ? tx("riskPageUsesRecentTimeWindow") : tx("macroAnnualStatisticalReportPeriod")} value={year} onChange={e => setYear(e.target.value)}><option value="latest">{tx("latestAvailablePeriod")}</option>{Array.from({ length: 12 }, (_, i) => new Date().getUTCFullYear() - i).concat(year !== "latest" && Number(year) < new Date().getUTCFullYear() - 11 ? [Number(year)] : []).map(y => <option value={y} key={y}>{y} {" " + tx("year")}</option>)}</select><button className="btn icon-only" aria-label={tx("refreshMacroData")} onClick={() => setRefresh(n => n + 1)}><RefreshCw size="1.1em" /></button></div></div>
      <div className="scroll">
        <MacroCountryFilters countries={countries} onChange={setCandidateCodes} activeCountry={country} />
        {catalogError && <div role="alert" className="macro-message">{tx("fullRegionCatalogNotAvailableRetry")}</div>}
        {(page === "overview" || page === "region") && <>
          <div className="context"><div><h2><Flag country={active} />{active.name} · {page === "region" ? tx("regionPortrait") : tx("situationOverview")}</h2><p>{country === "WLD" ? tx("globalSummarySourceRelease") : tx("economyTransportEnergyIndicators")}</p></div><div className="small-actions"><button className={`btn ${config ? "active" : ""}`} onClick={() => setConfig(!config)}><Settings2 size="1em" />{tx("configureDashboard")}</button><button className="btn primary" disabled={!snapshot} onClick={exportSnapshot}><Download size="1em" />{tx("exportBriefing")}</button></div></div>
          {config && <section className="panel compare-controls" aria-label={tx("configureMacroIndicators")}>{indicators.map(i => <button className={`btn ${pinned.includes(i.id) ? "active" : ""}`} aria-pressed={pinned.includes(i.id)} key={i.id} onClick={() => useMacroStore.getState().togglePinned(i.id)}>{i.label}</button>)}<span className="hint">{tx("retainItems1To6AutoSave")}</span></section>}
          {error && <div role="alert" className="macro-message">{tx("macroStatisticsNotAvailableRetry")}</div>}
          <div className="metrics" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))" }}>{selectedMetrics.map(i => { const m = viewSnapshot?.metrics[i.id]; const Icon = metricIcons[i.id] ?? TrendingUp; return <article className={`metric ${trendIndicator === i.id ? "selected-metric" : ""}`} role="button" tabIndex={0} aria-label={tx("viewTrendOfV1", { v1: String(i.label) })} onClick={() => { setTrendIndicator(i.id); if (page === "region") setPage("trend"); }} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setTrendIndicator(i.id); if (page === "region") setPage("trend"); } }} key={i.id} title={`${i.description} ${m?.note ?? ""}`}><div className="metric-label"><Icon size="1.2em" />{i.label}</div><div className="metric-value">{formatMetric(m?.value, i.unit, language)}<small>{["%", "‰"].includes(i.unit) ? "" : i.unit}</small></div><div className="metric-bottom"><span>{m ? `${m.period ?? tx("noPeriod")} · ${m.source}` : error ? tx("requestFailed") : tx("loading")}</span><span className={m?.status === "failed" ? "change warn" : "change"}>{m?.status === "failed" ? tx("sourceUnavailable") : m?.status === "missing" ? tx("missing") : tx("annualStatistics")}</span></div></article>; })}</div>
        </>}
        {page === "overview" && <>
          <div className="macro-domain-grid">
            {([["domainEconomy", ["gdp", "gdp_per_capita", "growth"]], ["domainTransport", ["air_passengers", "air_departures", "air_freight", "container_teu", "rail_freight", "rail_passengers", "rail_length"]]] as const).map(([titleKey, ids]) => { const title = tx(titleKey); return <details className="panel" key={titleKey} open={titleKey === "domainEconomy" ? true : undefined}><summary className="panel-head">{title}<span className="hint">{tx("expandCollapseViewTrend")}</span></summary><table className="data-table"><thead><tr><th>{tx("indicator")}</th><th>{tx("valueUnit")}</th><th>{tx("reportPeriod")}</th></tr></thead><tbody>{ids.map(id => { const i = indicators.find(item => item.id === id) ?? fallbackIndicators.find(item => item.id === id)!; const m = viewSnapshot?.metrics[id]; return <tr key={id} title={m?.note ?? i.description}><td><button className={`btn ${trendIndicator === id ? "active" : ""}`} onClick={() => setTrendIndicator(id)}>{i.label}</button></td><td>{formatMetric(m?.value, i.unit, language)}{["%", "‰"].includes(i.unit) ? "" : ` ${i.unit}`}</td><td>{m?.period ?? "—"}</td></tr>; })}</tbody></table><div className="panel-footer">{titleKey === "domainEconomy" ? tx("currentPriceUSD") : tx("indicatorsRetainReportPeriodRailway")}</div></details>; })}
          </div>
          <section className="panel macro-livelihood" aria-label={tx("socialWelfareGovernance")}>
            <details>
              <summary className="panel-head">{tx("socialWelfareGovernance")}<span className="hint">{tx("expandCollapseViewTrend")}</span></summary>
              <div className="macro-domain-grid">
                {([["domainLiving", ["life_expectancy", "water_basic", "sanitation_basic"]], ["domainInequality", ["poverty_3usd", "gini", "primary_completion"]]] as const).map(([titleKey, ids]) => { const title = tx(titleKey); return <details className="panel" key={titleKey} open><summary className="panel-head">{title}</summary><table className="data-table"><thead><tr><th>{tx("indicator")}</th><th>{tx("valueUnit")}</th><th>{tx("reportPeriod")}</th></tr></thead><tbody>{ids.map(id => { const i = indicators.find(item => item.id === id) ?? fallbackIndicators.find(item => item.id === id)!; const m = viewSnapshot?.metrics[id]; return <tr key={id} title={m?.note ?? i.description}><td><button className={`btn ${trendIndicator === id ? "active" : ""}`} onClick={() => setTrendIndicator(id)}>{i.label}</button></td><td>{formatMetric(m?.value, i.unit, language)}{["%", "‰"].includes(i.unit) ? "" : ` ${i.unit}`}</td><td>{m?.period ?? "—"} {m?.status === "failed" ? tx("sourceUnavailable") : m?.status === "missing" ? tx("missing") : ""}</td></tr>; })}</tbody></table><div className="panel-footer">{titleKey === "domainLiving" ? tx("lifeExpectancyWaterSanitation") : tx("povertyLine2021Ppp")}</div></details>; })}
                <HdiCard country={country} year={year} refreshKey={refresh} />
                <details className="panel" open><summary className="panel-head">{tx("rightsAndJustice")}</summary><p className="macro-message">{tx("governanceRightsIndicators")}</p></details>
              </div>
            </details>
          </section>
          <section className="panel" aria-label={tx("populationChange")}>
            <div className="panel-head"><div className="panel-title"><Globe2 size="1.2em" />{tx("populationChange")}</div><span className="hint">{tx("crudeRatePerThousand")}</span></div>
            <table className="data-table"><thead><tr><th>{tx("indicatorViewTrend")}</th><th>{tx("value")}</th><th>{tx("reportPeriod")}</th></tr></thead><tbody>
              {["birth_rate", "death_rate", "births", "deaths"].map(id => { const i = indicators.find(item => item.id === id) ?? fallbackIndicators.find(item => item.id === id)!; const m = viewSnapshot?.metrics[id]; return <tr key={id} title={m?.note ?? i.description}><td><button className={`btn ${trendIndicator === id ? "active" : ""}`} onClick={() => setTrendIndicator(id)}>{i.label}</button></td><td>{formatMetric(m?.value, i.unit, language)}{i.unit === tx("personUnit") ? tx("person") : ""}</td><td>{m?.period ?? "—"} {m?.status === "failed" ? tx("sourceUnavailable") : m?.status === "missing" ? tx("missing") : ""}</td></tr>; })}
            </tbody></table>
            <div className="panel-footer">{tx("populationFooter")}</div>
          </section>
          <div className="macro-analysis-grid">
            <SeriesView country={country} countries={countries} indicators={indicators} refresh={refresh} selectedIndicator={trendIndicator} onIndicatorChange={setTrendIndicator} selectedPeriod={year === "latest" ? null : year} onSelectPeriod={setYear} />
            <section className="panel"><div className="panel-head"><div className="panel-title"><Scale size="1.2em" />{tx("economyComparison")}</div><button className="btn" onClick={() => setPage("compare")}>{tx("selectIndicatorAndObject") + " "} <ArrowUpRight size="1em" /></button></div>
              {comparison.error ? <p role="alert" className="macro-message">{comparison.error}</p> : !comparison.data ? <p className="macro-message">{tx("parsingCommonReportPeriod")}</p> : <><MacroCompareChart rows={comparison.data.rows} label={indicators.find(i => i.id === comparison.data?.indicator)?.label ?? comparison.data.label} unit={indicators.find(i => i.id === comparison.data?.indicator)?.unit ?? comparison.data.unit} source={comparison.data.source} period={comparison.data.period} onSelectCountry={select} /><div className="panel-footer">{comparison.data.note}</div></>}
            </section>
          </div>
          <div className="macro-spatial-grid"><WorldMap countries={countries} country={country} ports={context.ports} onSelect={select} onLocate={locate} /><ContextCards context={context} onLocate={locate} /></div>
        </>}
        {page === "region" && <div className="profile-grid"><section className="panel"><table className="data-table"><thead><tr><th>{tx("indicator")}</th><th>{tx("valueUnit")}</th><th>{tx("reportPeriod")}</th></tr></thead><tbody>{indicators.map(i => { const m = viewSnapshot?.metrics[i.id]; return <tr key={i.id} title={m?.note ?? i.description}><td>{i.label}</td><td>{formatMetric(m?.value, i.unit, language)} {["%", "‰"].includes(i.unit) ? "" : i.unit}</td><td>{m?.period ?? (snapshot ? "—" : tx("loading"))}</td></tr>; })}</tbody></table><div className="panel-footer">{viewSnapshot ? Object.values(viewSnapshot.metrics).map(m => m.note).filter((v, i, arr) => arr.indexOf(v) === i).join(" ") : tx("loadingRegionPortrait")}</div></section><section className="panel"><div className="panel-head"><div className="panel-title"><MapPinned size="1.2em" />{tx("mapAndProfessionalEntry")}</div></div><div className="chart-wrap"><div className="detail-hero"><Flag country={active} /><div><h3>{active.name}</h3><p>{active.code} {" " + tx("countryEconomy")}</p></div></div><div className="compare-controls"><button className="btn primary" disabled={active.lon == null || active.lat == null} title={active.lon == null || active.lat == null ? tx("sourceDoesNotProvideCoordinates") : tx("locateToSourceProvidedCapitalReferenceCoordinates")} onClick={() => { if (active.lon != null && active.lat != null) locate(active.lon, active.lat, country === "WLD" ? 1 : 4); }}>{tx("locateMap")}</button><button className={`btn ${watch.includes(country) ? "active" : ""}`} onClick={() => useMacroStore.getState().toggleWatch(country)}><Bookmark size="1em" />{watch.includes(country) ? tx("unfollow") : tx("follow")}</button>{([["economy", "navEconomy", TrendingUp], ["aircraft", "navAviation", Plane], ["ships", "navMaritime", Ship], ["power", "navEnergy", Zap], ["analysis", "navAnalysis", Activity]] as const).map(([tab, nameKey, Icon]) => <button key={tab} className="btn" onClick={() => onNavigate(tab)}><Icon size="1em" />{tx(nameKey)}{tx("details")}</button>)}</div><p className="macro-message">{tx("sourceWorldBankWDI")}</p></div></section></div>}
        {page === "compare" && <CompareView countries={countries} candidateCountries={candidateCountries} indicators={indicators} year={year} refresh={refresh} />}
        {page === "trend" && <><div className="context"><div><h2>{active.name} {" " + tx("trendObservation")}</h2><p>{tx("annualOriginalSeries")}</p></div></div><SeriesView country={country} countries={countries} candidateCountries={candidateCountries} allowCompare indicators={indicators} refresh={refresh} selectedIndicator={trendIndicator} onIndicatorChange={setTrendIndicator} selectedPeriod={year === "latest" ? null : year} onSelectPeriod={setYear} /></>}
        {/* 实时页首次进入后常驻（隐藏而非卸载）：切走再切回不重载、不丢缓冲区与情报流 */}
        {liveMounted && <div data-testid="macro-live-host" style={{ display: page === "live" ? undefined : "none" }}><MacroLiveSection active={page === "live"} /></div>}
        {(page === "health" || page === "tech" || page === "education") && <MacroDomainSection domain={page} snapshot={snapshot} indicators={indicators} error={error} onTrend={(id) => { setTrendIndicator(id); setPage("trend"); }} />}
        {page === "livelihood" && <LivelihoodWorkspace country={country} countries={livelihoodCompare} candidateCountries={candidateCountries} year={year} refreshKey={refresh} onSelectCountry={select} />}
        {page === "risks" && <MacroRisks country={country} countries={countries} refreshKey={refresh} onLocate={locate} onNavigate={() => onNavigate("analysis")} />}
        {page === "organizations" && <MacroOrganizations year={year} refreshKey={refresh} supportedCountryCodes={countries.map(c => c.code)} onSelectCountry={select} />}
        {page === "watch" && <WatchView countries={countries} onLocate={locate} />}
      </div>
      <footer className="footer"><span><span className="dot" />{tx("realPublicStatistics")}</span><span>{Math.round(size?.w ?? geom.current.w)} × {Math.round(size?.h ?? geom.current.h)} {" " + tx("fontAdaptive")}</span><span>{tx("flagIconsLucideNaturalEarth")}</span></footer>
    </div>}
  </FloatingPanel>;
}
