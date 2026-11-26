/**
 * 陆路运输面板（侧栏「陆运」标签）—— 公路/铁路年度统计 + 专题地图联动。
 *
 * 数据源：World Bank WDI（免密钥，年度序列，仅国家口径）。指标：
 *   · 公路：总里程、铺装占比、货运周转量、路网密度
 *   · 铁路：线路长度、客运周转量、货运周转量
 * 复用项目既有 macro 管道（fetchMacroCatalog / fetchMacroSeries）与图表
 * （MacroTrendChart），专题地图复用 thematic 管线（ThematicLayer 全局挂载）。
 *
 * 诚实口径：
 *   · 客/货运是「周转量」（人数×距离 / 重量×距离），不是人次或吨数；
 *   · 公路客运量 WDI 无对应指标，如实不提供；
 *   · 各国统计口径与时点不一，缺失显示「—」不写 0；非实时，为年度参考。
 *
 * 多语言：文案走 TRANSPORT_PANEL_TEXT 三语目录（useCatalog 渲染期取词，
 * 模块顶层绝不调用）；指标名按 id 用 TRANSPORT_METRIC_TEXT 映射，大洲名按
 * 后端英文 id 用 CONTINENT_TEXT 映射；后端原始字符串（label/unit/source/note、
 * 国家名、Eurostat 指标名）保留为数据。
 */

import { useEffect, useState } from "react";
import { Truck } from "lucide-react";
import SubTabs from "../common/SubTabs";
import PublicTransitView from "./PublicTransitView";
import { FALLBACK_COUNTRIES, fetchMacroCatalog, fetchMacroSeries, type MacroCountry, type MacroSeries } from "../../api/macro";
import { formatMetric, exportMacro } from "../Macro/macroUi";
import { MacroTrendChart, MacroCompareChart } from "../Macro/MacroCharts";
import MacroSparkline from "../Macro/MacroSparkline";
import "../Production/production.css";
import apiClient from "../../api/client";
import type { ThematicData } from "../../store/thematicStore";
import { useThematicStore, type ThematicDomain } from "../../store/thematicStore";
import { textOf, useCatalog, type Trio } from "../../i18n/catalog";
import { useLanguage } from "../../i18n";
import {
  TRANSPORT_PANEL_TEXT, TRANSPORT_METRIC_TEXT, CONTINENT_TEXT,
} from "../../i18n/catalogs/transportPanelUi";
import { P6C_MISC } from "../../i18n/catalogs/p6cMisc";
import { countryName } from "../../i18n/catalogs/countryNames";

const DOMAIN: ThematicDomain = "transport";

type Tx = (id: string, values?: Record<string, string | number>) => string;

// 陆运指标：[id, 中文回退名]（与后端 macro.INDICATORS 一一对应）。
// 界面显示按 id 走 TRANSPORT_METRIC_TEXT，查不到回退中文名。
const METRICS: [string, string][] = [
  ["road_length", "transportMetricRoadLength"],
  ["road_paved_pct", "transportMetricRoadPavedPct"],
  ["road_freight", "transportMetricRoadFreight"],
  ["road_density", "transportMetricRoadDensity"],
  ["rail_length", "transportMetricRailLength"],
  ["rail_passengers", "transportMetricRailPassengers"],
  ["rail_freight", "transportMetricRailFreight"],
];

const control: React.CSSProperties = {
  background: "var(--bg-2)", color: "var(--text-1)",
  border: "1px solid var(--border-2)", padding: "5px 7px", fontSize: 11,
};

type EuroMetric = { id: string; label: string; unit: string; dataset: string; status: string; rows: {geo: string; time: string; value: number}[] };
type EuroData = { source: string; note: string; metrics: EuroMetric[] };

/** 指标 id → 当前语言名；查不到目录回退中文字符串。 */
function metricLabel(language: "zh-CN" | "en" | "ja", id: string, fallbackKey: string): string {
  const row = TRANSPORT_METRIC_TEXT[id] as Trio | undefined;
  if (row) return row[language] || row["zh-CN"];
  return textOf(language, P6C_MISC[fallbackKey], "p6cMisc", fallbackKey);
}

/** 后端大洲英文 id → 当前语言名；未知大洲回退原 id。 */
function continentLabel(language: "zh-CN" | "en" | "ja", id: string): string {
  const row = CONTINENT_TEXT[id] as Trio | undefined;
  if (!row) return id;
  return row[language] || row["zh-CN"];
}

type CompareRows = React.ComponentProps<typeof MacroCompareChart>["rows"];
function CompactComparison({ rows, tx, language, ...props }: Omit<React.ComponentProps<typeof MacroCompareChart>, "rows"> & { rows: CompareRows; tx: Tx; language: "zh-CN" | "en" | "ja" }) {
  const [expanded, setExpanded] = useState(false);
  const sorted = [...rows].sort((a, b) => a.value == null ? (b.value == null ? 0 : 1) : b.value == null ? -1 : b.value - a.value);
  const visible = expanded ? sorted : sorted.slice(0, 5);
  return <div>
    <MacroCompareChart {...props} rows={visible} />
    {sorted.length > 5 && <button type="button" style={{...control, marginTop: 6, cursor: "pointer"}} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? tx("collapseCountryList") : tx("expandAllEconomies", { n: language === "zh-CN" ? sorted.length : sorted.length })}</button>}
    {!expanded && sorted.length > 5 && <span style={{color:"var(--text-3)", marginLeft:8}}>{tx("showingFirstN", { n: visible.length })}</span>}
  </div>;
}

const TREND_COLORS: Record<string, string> = {
  road_length: "#3987e5", road_paved_pct: "#18a887", road_freight: "#db8b38", road_density: "#ad72d6",
  rail_length: "#e06269", rail_passengers: "#4d9fbf", rail_freight: "#c59a37",
  euro_rail_passengers: "#ed7866", euro_rail_passenger_km: "#c98bcb",
  euro_rail_goods: "#d9a549", euro_rail_goods_km: "#b87f4c", euro_road_goods: "#3f9ed2",
  euro_road_goods_km: "#5d86d7", euro_bus_share: "#3dab83", euro_car_share: "#95aa4b",
  euro_rail_domestic_passengers: "#dc6a64", euro_rail_international_passengers: "#b66b99",
  euro_rail_domestic_pkm: "#e09955", euro_rail_international_pkm: "#b779c7", euro_train_share: "#528ad4",
  euro_rail_domestic_freight: "#dc9145", euro_rail_international_freight: "#a672b8", euro_rail_transit_freight: "#d17376",
  euro_road_domestic_freight: "#468fc8", euro_road_international_freight: "#43a6a2", euro_road_freight_share: "#88a755", euro_rail_freight_share: "#c69d48",
  euro_motorway_length: "#3987e5", euro_euro_rail_length: "#e06269", euro_electrified_rail_length: "#18a887", euro_multitrack_rail_length: "#b77abf",
};
function TrendPreview({ values, label, color }: { values: (number | null)[]; label: string; color: string }) {
  if (values.filter(v => v != null && Number.isFinite(v)).length < 2) return null;
  return <div role="img" aria-label={label} style={{marginTop: 6, overflow: "hidden"}}><MacroSparkline values={values} color={color} /></div>;
}

type View = "overview" | "transit" | "passengers" | "freight" | "infrastructure";
const VIEW_IDS: readonly View[] = ["overview", "transit", "passengers", "freight", "infrastructure"];
const WDI_GROUPS: Record<Exclude<View, "transit">, string[]> = {
  overview: METRICS.map(([id]) => id),
  passengers: ["rail_passengers"], freight: ["road_freight", "rail_freight"],
  infrastructure: ["road_length", "road_paved_pct", "road_density", "rail_length"],
};
const EURO_GROUPS: Record<Exclude<View, "transit">, string[]> = {
  overview: ["rail_passengers", "rail_passenger_km", "rail_goods", "rail_goods_km", "road_goods", "road_goods_km", "bus_share", "car_share"],
  passengers: ["rail_passengers", "rail_passenger_km", "rail_domestic_passengers", "rail_international_passengers", "rail_domestic_pkm", "rail_international_pkm", "bus_share", "car_share", "train_share"],
  freight: ["rail_goods", "rail_goods_km", "road_goods", "road_goods_km", "rail_domestic_freight", "rail_international_freight", "rail_transit_freight", "road_domestic_freight", "road_international_freight", "road_freight_share", "rail_freight_share"],
  infrastructure: ["motorway_length", "euro_rail_length", "electrified_rail_length", "multitrack_rail_length"],
};

export default function TransportPanel() {
  const [view, setView] = useState<View>("overview");
  const tx = useCatalog(TRANSPORT_PANEL_TEXT, "transportPanel");
  // 分段标签用 catalog id：view → tab 键
  const viewTabKey: Record<View, string> = {
    overview: "tabOverview", transit: "tabTransit", passengers: "tabPassengers", freight: "tabFreight", infrastructure: "tabInfrastructure",
  };
  return <><SubTabs tabs={VIEW_IDS.map(id => [id, tx(viewTabKey[id])] as [View, string])} value={view} onChange={setView} />{view === "transit" ? <PublicTransitView /> : <TransportDashboard key={view} view={view} />}</>;
}

function TransportDashboard({view}: {view: Exclude<View, "transit">}) {
  const tx = useCatalog(TRANSPORT_PANEL_TEXT, "transportPanel");
  const miscTx = useCatalog(P6C_MISC, "p6cMisc");
  const language = useLanguage();
  const [countries, setCountries] = useState<MacroCountry[]>(FALLBACK_COUNTRIES);
  const [continent, setContinent] = useState("");
  const [country, setCountry] = useState("ALL");
  const [indicator, setIndicator] = useState(view === "passengers" ? "rail_passengers" : view === "freight" ? "rail_freight" : "rail_length");
  const [year, setYear] = useState("2022");
  const [series, setSeries] = useState<Record<string, MacroSeries | null>>({});
  const [distributions, setDistributions] = useState<Record<string, ThematicData | null>>({});
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [euro, setEuro] = useState<EuroData | null>(null);
  const [euroFailed, setEuroFailed] = useState(false);
  const [euroId, setEuroId] = useState(EURO_GROUPS[view][0]);
  const thematic = useThematicStore();
  const global = country === "ALL";
  const visibleCountries = countries.filter(c => c.code !== "WLD" && (!continent || c.continents?.includes(continent)));
  const countryCodes = new Set(visibleCountries.map(c => c.code));
  useEffect(() => {
    const c = new AbortController();
    fetchMacroCatalog(c.signal).then(d => { if (!c.signal.aborted && d.countries.length) setCountries(d.countries); }).catch(() => {});
    return () => c.abort();
  }, []);
  useEffect(() => {
    const c = new AbortController();
    setLoading(true); setSeries({}); setDistributions({});
    const tasks = METRICS.map(async ([id]) => {
      try {
        if (global) {
          const response = await apiClient.get<ThematicData>("/economy/thematic", {params: {domain: DOMAIN, indicator: id, year}, signal: c.signal, timeout: 60000});
          if (!c.signal.aborted) setDistributions(prev => ({...prev, [id]: response.data}));
        } else {
          const data = await fetchMacroSeries(country, id, 2000, new Date().getUTCFullYear(), c.signal);
          if (!c.signal.aborted) setSeries(prev => ({...prev, [id]: data.status === "failed" ? null : data}));
        }
      } catch { if (!c.signal.aborted) { if (global) setDistributions(prev => ({...prev, [id]: null})); else setSeries(prev => ({...prev, [id]: null})); } }
    });
    void Promise.all(tasks).then(() => { if (!c.signal.aborted) setLoading(false); });
    return () => c.abort();
  }, [country, year, global, refresh]);
  useEffect(() => {
    const c = new AbortController();
    setEuro(null); setEuroFailed(false);
    apiClient.get<EuroData>("/economy/transport/eurostat", {signal:c.signal, timeout:120000})
      .then(r => { if (!c.signal.aborted) setEuro(r.data); })
      .catch(() => { if (!c.signal.aborted) setEuroFailed(true); });
    return () => c.abort();
  }, [refresh]);
  const euroMetric = euro?.metrics.find(m => m.id === euroId);
  const isoFor = (c: MacroCountry) => c.iso2 === "GR" ? "EL" : c.iso2 === "GB" ? "UK" : c.iso2;
  const visibleGeos = new Set(visibleCountries.map(isoFor).filter((id): id is string => Boolean(id)));
  const currentGeo = isoFor(countries.find(c => c.code === country) ?? {code: "", name: "", flag: null, lon: null, lat: null});
  const euroSeries = euroMetric?.rows.filter(r => r.geo === currentGeo).sort((a,b) => a.time.localeCompare(b.time)) ?? [];
  const euroYears = euroSeries.length ? Array.from({length: Number(euroSeries[euroSeries.length - 1].time) - Number(euroSeries[0].time) + 1}, (_, i) => String(Number(euroSeries[0].time) + i)) : [];
  const euroValues = (m: EuroMetric): (number | null)[] => {
    if (m.status !== "ok") return [];
    if (global) {
      if (!m.rows.some(r => visibleGeos.has(r.geo))) return [];
      const end = Number(year);
      return Array.from({length: Math.min(15, Math.max(0, end - 1999))}, (_, i) => {
        const y = String(end - Math.min(15, end - 1999) + 1 + i);
        return new Set(m.rows.filter(r => r.time === y && visibleGeos.has(r.geo)).map(r => r.geo)).size;
      });
    }
    const points = m.rows.filter(r => r.geo === currentGeo).sort((a,b) => a.time.localeCompare(b.time));
    if (!points.length) return [];
    const start = Number(points[0].time), end = Number(points[points.length - 1].time);
    return Array.from({length: end - start + 1}, (_, i) => points.find(r => r.time === String(start + i))?.value ?? null);
  };
  const euroRows = visibleCountries.map(c => {
    const row = euroMetric?.rows.find(r => r.geo === isoFor(c) && r.time === year);
    return {code:c.code, name:countryName(c.code, language) ?? c.name, flag:c.flag, value:row?.value ?? null, period:year, status:row ? "ok" : "missing"};
  });
  const data = series[indicator];
  const distribution = distributions[indicator];
  const rows = (distribution?.rows ?? []).filter(row => !continent || countryCodes.has(row.code)).sort((a,b) => (b.value ?? -Infinity) - (a.value ?? -Infinity));
  const thematicActive = thematic.active === DOMAIN;
  const mapYear = global ? year : (() => { const i = data ? data.values.reduce<number>((last, v, i) => v != null && Number.isFinite(v) ? i : last, -1) : -1; return i >= 0 ? data!.time[i] : year; })();
  const toggleThematic = () => {
    if (thematicActive) useThematicStore.setState({active: null, data: null, error: ""});
    else { thematic.select(DOMAIN, {indicator, country: global ? "CHN" : country, year: mapYear}); useThematicStore.setState({active: DOMAIN, data: null, error: ""}); }
  };
  const years = Array.from({length: new Date().getFullYear() - 1959}, (_, i) => String(new Date().getFullYear() - i));
  const metricRow = METRICS.find(([id]) => id === indicator);
  const indicatorLabel = metricRow ? metricLabel(language, metricRow[0], metricRow[1]) : (metricRow?.[1] ?? "");
  return <section className="cl-root" aria-label={tx("ariaLandTransport")} style={{fontSize:11}}>
      <style>{`.cl-root{--ut-surface:#161616;--ut-tipbg:#0c0c0c;--ut-ink:#fff;--ut-ink2:#c3c2b7;--ut-muted:#898781;--ut-grid:#2c2c2a;--ut-axis:#4a4a47;--ut-night:#202020;--ut-s1:#3987e5;--ut-s2:#d95926;--ut-s3:#199e70;--ut-s4:#c98500;--ut-band:rgba(137,135,129,0.28);color-scheme:dark;} :root[data-theme="light"] .cl-root{--ut-surface:#fcfcfb;--ut-tipbg:#fff;--ut-ink:#0b0b0b;--ut-ink2:#52514e;--ut-muted:#6b6a66;--ut-grid:#e1e0d9;--ut-axis:#c3c2b7;--ut-night:#eeede8;--ut-s1:#2a78d6;--ut-s2:#eb6834;--ut-s3:#1baf7a;--ut-s4:#eda100;--ut-band:rgba(107,106,102,0.22);color-scheme:light;}`}</style>
    <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:8}}><Truck size={14}/><strong style={{fontSize:12}}>{tx("title")}</strong></div>
    <p style={{color:"var(--text-3)",lineHeight:1.6}}>{tx("intro")}</p>
    <div style={{display:"flex",flexWrap:"wrap",gap:5,margin:"10px 0"}}>
      <select aria-label={tx("filterByContinent")} value={continent} style={control} onChange={e => {setContinent(e.target.value); setCountry("ALL");}}><option value="">{tx("globalAllContinents")}</option>{Object.keys(CONTINENT_TEXT).map(id => <option value={id} key={id}>{continentLabel(language, id)}</option>)}</select>
      <select aria-label={tx("landTransportRegion")} value={country} style={control} onChange={e => setCountry(e.target.value)}><option value="ALL">{continent ? tx("continentOverview", {continent: continentLabel(language, continent)}) : tx("globalOverview")}</option>{visibleCountries.map(c => <option value={c.code} key={c.code}>{countryName(c.code, language) ?? c.name}</option>)}</select>
      {global && <select aria-label={tx("reportYear")} value={year} style={control} onChange={e => setYear(e.target.value)}>{years.map(y => <option key={y}>{y}</option>)}</select>}
      <button style={control} onClick={() => setRefresh(v => v+1)}>{tx("refresh")}</button>
    </div>
    {continent && !countries.some(c => c.continents?.length) && <p role="status">{tx("continentUnavailable")}</p>}
    <div style={{display:"flex",justifyContent:"space-between",color:"var(--text-2)",margin:"12px 0 6px"}}><strong>{global ? tx("coverageHeading", {name: continent ? continentLabel(language, continent) : tx("globalOverview")}) : (countries.find(c => c.code === country) ? (countryName(country, language) ?? country) : country) + ` · ${tx("latestReport")}`}</strong><span>{global ? tx("yearSuffix", {y: year}) : tx("reportPeriodsDiffer")}</span></div>
    <div className="production-dashboard" style={{padding:0}}><div className="production-metrics">{METRICS.filter(([id]) => WDI_GROUPS[view].includes(id)).map(([id, zhLabel]) => {
      const item = series[id], dist = distributions[id];
      const pending = global ? !(id in distributions) : !(id in series);
      const failed = global ? dist === null : item === null;
      const valid = item?.values.map((value,i) => ({value,time:item.time[i]})).filter(x => x.value != null && Number.isFinite(x.value)).sort((a,b) => a.time.localeCompare(b.time)) ?? [];
      const latest = valid[valid.length-1];
      const count = dist?.rows.filter(r => (!continent || countryCodes.has(r.code)) && r.value != null).length ?? 0;
      const label = metricLabel(language, id, zhLabel);
      return <button key={id} type="button" className="production-metric" aria-pressed={indicator === id} onClick={() => setIndicator(id)}>
        <span>{label}</span>
        <strong>{pending ? tx("loading") : failed ? tx("sourceUnavailable") : global ? tx("economiesCount", {n: count}) : latest ? formatMetric(latest.value, item!.unit, language) : tx("noData")}</strong>
        <small>{global ? tx("yearWithData", {y: year}) : latest ? tx("yearWithUnit", {y: latest.time, unit: item!.unit}) : tx("annualStatistics")}</small>
        {!global && item && <TrendPreview values={item.values} label={tx("trendPreviewAria", {label})} color={TREND_COLORS[id]} />}
      </button>;
    })}</div></div>
    <div style={{marginTop:14,borderTop:"1px solid var(--border-2)",paddingTop:10}}><strong>{indicatorLabel} · {global ? tx("nationalDistribution") : tx("historicalTrend")}</strong>
      {loading && (global ? !(indicator in distributions) : !(indicator in series)) && <p role="status">{tx("loadingData")}</p>}
      {global && distribution && <><p style={{color:"var(--text-3)"}}>{tx("sameReportYear")} · {tx("economiesWithRecords", {ok: rows.filter(r => r.value != null).length, total: rows.length})}</p><CompactComparison key={`${country}-${continent}-${year}-${indicator}`} rows={rows} label={distribution.label} unit={distribution.unit} source={distribution.source} period={year} onSelectCountry={code => setCountry(code)} tx={tx} language={language}/></>}
      {!global && data && data.values.some(v => v != null) && <><MacroTrendChart times={data.time} values={data.values} label={data.label} unit={data.unit} source={data.source}/><p style={{color:"var(--text-3)"}}>{data.note}</p><button style={control} onClick={() => exportMacro(miscTx("transportCsvFilename", { country, indicator }), [[tx("csvHeaderPeriod"), tx("csvHeaderRawValue"), tx("csvHeaderUnit"), tx("csvHeaderSource"), tx("csvHeaderScope")], ...data.time.map((t,i) => [t,data.values[i],data.unit,data.source,data.note])])}>{tx("exportYearlyCsv")}</button></>}
      {(global ? distribution === null : data === null) && <p role="alert">{tx("indicatorSourceUnavailable")}</p>}
      {!global && data && !data.values.some(v => v != null) && <p>{tx("noValidRecords")}</p>}
    </div>
    <section style={{borderTop:"1px solid var(--border-2)",paddingTop:12,marginTop:14}} aria-label={tx("ariaEurostat")}>
      <strong>{view === "infrastructure" ? tx("euroInfrastructure") : view === "passengers" ? tx("euroPassengers") : view === "freight" ? tx("euroFreight") : tx("euroOverview")} · Eurostat</strong>
      <p style={{color:"var(--text-3)",lineHeight:1.5}}>{tx("euroIntro")}</p>
      {!euro && !euroFailed && <p role="status">{tx("loadingEuro")}</p>}
      {euroFailed && <p role="alert">{tx("euroUnavailable")}</p>}
      {euro && <><div className="production-dashboard" style={{padding:0}}><div className="production-metrics">{euro.metrics.filter(m => EURO_GROUPS[view].includes(m.id)).map(m => {
        const samples = global ? m.rows.filter(r => r.time === year && visibleGeos.has(r.geo)) : m.rows.filter(r => r.geo === currentGeo).sort((a,b) => a.time.localeCompare(b.time));
        const last = samples[samples.length-1];
        return <button type="button" key={m.id} className="production-metric" aria-pressed={euroId === m.id} onClick={() => setEuroId(m.id)}><span>{m.label}</span><strong>{m.status === "failed" ? tx("sourceUnavailable") : global ? tx("economiesCount", {n: samples.length}) : last ? formatMetric(last.value,m.unit,language) : tx("noData")}</strong><small>{global ? tx("yearWithData", {y: year}) : last ? tx("yearWithUnit", {y: last.time, unit: m.unit}) : tx("europeMainCoverage")}</small><TrendPreview values={euroValues(m)} label={global ? tx("trendPreviewAria", {label: `${m.label} ${tx("economiesWithDataCount")}`}) : tx("trendPreviewAria", {label: m.label})} color={TREND_COLORS[`euro_${m.id}`] ?? "#3987e5"} />{global && <small>{tx("coverageCountChange")}</small>}</button>;
      })}</div></div>
      {euroMetric?.status === "failed" ? <p role="alert">{tx("datasetUnavailable")}</p> : euroMetric && (global ? <CompactComparison key={`${country}-${continent}-${year}-${euroId}`} rows={euroRows} label={euroMetric.label} unit={euroMetric.unit} source={`Eurostat ${euroMetric.dataset}`} period={year} onSelectCountry={code => setCountry(code)} tx={tx} language={language}/> : euroSeries.length ? <MacroTrendChart times={euroYears} values={euroYears.map(y => euroSeries.find(r => r.time === y)?.value ?? null)} label={euroMetric.label} unit={euroMetric.unit} source={`Eurostat ${euroMetric.dataset}`}/> : <p>{tx("noEurostatRecords")}</p>)}
      <p style={{color:"var(--text-3)",lineHeight:1.5}}>{euro.note}</p></>}
    </section>
    <div style={{borderTop:"1px solid var(--border-2)",paddingTop:10,marginTop:12}}><strong>{tx("thematicMapTitle")}</strong><p style={{color:"var(--text-3)"}}>{tx("thematicMapNote")}</p><label style={{display:"flex",alignItems:"center",justifyContent:"space-between",cursor:"pointer",gap:10,padding:"6px 0"}}><span>{tx("showOnMap", {y: mapYear})}</span><span className="toggle-switch"><input type="checkbox" aria-label={tx("showThematicOnMap")} checked={thematicActive} onChange={toggleThematic}/><span className="toggle-slider" /></span></label></div>
  </section>;
}
