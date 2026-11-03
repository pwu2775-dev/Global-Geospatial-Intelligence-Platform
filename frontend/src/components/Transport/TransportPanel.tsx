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

const DOMAIN: ThematicDomain = "transport";

// 陆运指标：id → 中文名（与后端 macro.INDICATORS 一一对应）
const METRICS: [string, string][] = [
  ["road_length", "公路总里程"],
  ["road_paved_pct", "铺装公路占比"],
  ["road_freight", "公路货运周转量"],
  ["road_density", "公路密度"],
  ["rail_length", "铁路线路长度"],
  ["rail_passengers", "铁路客运周转量"],
  ["rail_freight", "铁路货运周转量"],
];

const control: React.CSSProperties = {
  background: "var(--bg-2)", color: "var(--text-1)",
  border: "1px solid var(--border-2)", padding: "5px 7px", fontSize: 11,
};

type EuroMetric = { id: string; label: string; unit: string; dataset: string; status: string; rows: {geo: string; time: string; value: number}[] };
type EuroData = { source: string; note: string; metrics: EuroMetric[] };

type CompareRows = React.ComponentProps<typeof MacroCompareChart>["rows"];
function CompactComparison({ rows, ...props }: Omit<React.ComponentProps<typeof MacroCompareChart>, "rows"> & { rows: CompareRows }) {
  const [expanded, setExpanded] = useState(false);
  const sorted = [...rows].sort((a, b) => a.value == null ? (b.value == null ? 0 : 1) : b.value == null ? -1 : b.value - a.value);
  const visible = expanded ? sorted : sorted.slice(0, 5);
  return <div>
    <MacroCompareChart {...props} rows={visible} />
    {sorted.length > 5 && <button type="button" style={{...control, marginTop: 6, cursor: "pointer"}} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? "收起国家列表" : `展开全部 ${sorted.length} 个经济体`}</button>}
    {!expanded && sorted.length > 5 && <span style={{color:"var(--text-3)", marginLeft:8}}>仅显示前 {visible.length} 项</span>}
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
  return <div role="img" aria-label={`${label}趋势预览`} style={{marginTop: 6, overflow: "hidden"}}><MacroSparkline values={values} color={color} /></div>;
}

type View = "overview" | "transit" | "passengers" | "freight" | "infrastructure";
const VIEWS: readonly [View, string][] = [["overview", "概览"], ["transit", "公共交通"], ["passengers", "客运"], ["freight", "货运"], ["infrastructure", "路网"]];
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
  return <><SubTabs tabs={VIEWS} value={view} onChange={setView} />{view === "transit" ? <PublicTransitView /> : <TransportDashboard key={view} view={view} />}</>;
}
function TransportDashboard({view}: {view: Exclude<View, "transit">}) {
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
    return {code:c.code, name:c.name, flag:c.flag, value:row?.value ?? null, period:year, status:row ? "ok" : "missing"};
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
  const labels: Record<string,string> = {Asia:"亚洲", Europe:"欧洲", Africa:"非洲", "North America":"北美洲", "South America":"南美洲", Oceania:"大洋洲", Antarctica:"南极洲"};
  return <section className="cl-root" aria-label="陆路运输" style={{fontSize:11}}>
      <style>{`.cl-root{--ut-surface:#161616;--ut-tipbg:#0c0c0c;--ut-ink:#fff;--ut-ink2:#c3c2b7;--ut-muted:#898781;--ut-grid:#2c2c2a;--ut-axis:#4a4a47;--ut-night:#202020;--ut-s1:#3987e5;--ut-s2:#d95926;--ut-s3:#199e70;--ut-s4:#c98500;--ut-band:rgba(137,135,129,0.28);color-scheme:dark;} :root[data-theme="light"] .cl-root{--ut-surface:#fcfcfb;--ut-tipbg:#fff;--ut-ink:#0b0b0b;--ut-ink2:#52514e;--ut-muted:#6b6a66;--ut-grid:#e1e0d9;--ut-axis:#c3c2b7;--ut-night:#eeede8;--ut-s1:#2a78d6;--ut-s2:#eb6834;--ut-s3:#1baf7a;--ut-s4:#eda100;--ut-band:rgba(107,106,102,0.22);color-scheme:light;}`}</style>
    <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:8}}><Truck size={14}/><strong style={{fontSize:12}}>陆路运输 · 数据看板</strong></div>
    <p style={{color:"var(--text-3)",lineHeight:1.6}}>世界银行与 Eurostat 年度统计。公路基础设施来自非洲发展指标库（2013 年停更），非全球覆盖；缺失不补零。</p>
    <div style={{display:"flex",flexWrap:"wrap",gap:5,margin:"10px 0"}}>
      <select aria-label="按洲筛选" value={continent} style={control} onChange={e => {setContinent(e.target.value); setCountry("ALL");}}><option value="">全球 · 全部洲</option>{Object.entries(labels).map(([id,label]) => <option value={id} key={id}>{label}</option>)}</select>
      <select aria-label="陆运地区" value={country} style={control} onChange={e => setCountry(e.target.value)}><option value="ALL">{continent ? `${labels[continent]}概览` : "全球概览"}</option>{visibleCountries.map(c => <option value={c.code} key={c.code}>{c.name}</option>)}</select>
      {global && <select aria-label="报告年份" value={year} style={control} onChange={e => setYear(e.target.value)}>{years.map(y => <option key={y}>{y}</option>)}</select>}
      <button style={control} onClick={() => setRefresh(v => v+1)}>刷新</button>
    </div>
    {continent && !countries.some(c => c.continents?.length) && <p role="status">大洲分类暂不可用，请稍后刷新。</p>}
    <div style={{display:"flex",justifyContent:"space-between",color:"var(--text-2)",margin:"12px 0 6px"}}><strong>{global ? (continent ? labels[continent] : "全球") + " · 国家数据覆盖" : (countries.find(c => c.code === country)?.name ?? country) + " · 最新报告"}</strong><span>{global ? year + " 年" : "各指标报告期不同"}</span></div>
    <div className="production-dashboard" style={{padding:0}}><div className="production-metrics">{METRICS.filter(([id]) => WDI_GROUPS[view].includes(id)).map(([id,label]) => {
      const item = series[id], dist = distributions[id];
      const pending = global ? !(id in distributions) : !(id in series);
      const failed = global ? dist === null : item === null;
      const valid = item?.values.map((value,i) => ({value,time:item.time[i]})).filter(x => x.value != null && Number.isFinite(x.value)).sort((a,b) => a.time.localeCompare(b.time)) ?? [];
      const latest = valid[valid.length-1];
      const count = dist?.rows.filter(r => (!continent || countryCodes.has(r.code)) && r.value != null).length ?? 0;
      return <button key={id} type="button" className="production-metric" aria-pressed={indicator === id} onClick={() => setIndicator(id)}>
        <span>{label}</span>
        <strong>{pending ? "加载中…" : failed ? "信源不可用" : global ? `${count} 个经济体` : latest ? formatMetric(latest.value, item!.unit) : "暂无数据"}</strong>
        <small>{global ? `${year} 年 · 有数据` : latest ? `${latest.time} 年 · ${item!.unit}` : "年度统计"}</small>
        {!global && item && <TrendPreview values={item.values} label={label} color={TREND_COLORS[id]} />}
      </button>;
    })}</div></div>
    <div style={{marginTop:14,borderTop:"1px solid var(--border-2)",paddingTop:10}}><strong>{METRICS.find(([id]) => id === indicator)?.[1]} · {global ? "国家分布" : "历史趋势"}</strong>
      {loading && (global ? !(indicator in distributions) : !(indicator in series)) && <p role="status">正在加载数据…</p>}
      {global && distribution && <><p style={{color:"var(--text-3)"}}>同一报告年 · {rows.filter(r => r.value != null).length} / {rows.length} 个经济体有记录；不跨年补值。</p><CompactComparison key={`${country}-${continent}-${year}-${indicator}`} rows={rows} label={distribution.label} unit={distribution.unit} source={distribution.source} period={year} onSelectCountry={code => setCountry(code)}/></>}
      {!global && data && data.values.some(v => v != null) && <><MacroTrendChart times={data.time} values={data.values} label={data.label} unit={data.unit} source={data.source}/><p style={{color:"var(--text-3)"}}>{data.note}</p><button style={control} onClick={() => exportMacro(`GGIP-陆运-${country}-${indicator}`, [["报告期","原始值","单位","来源","口径"], ...data.time.map((t,i) => [t,data.values[i],data.unit,data.source,data.note])])}>导出年度序列 CSV</button></>}
      {(global ? distribution === null : data === null) && <p role="alert">该指标信源不可用，请刷新重试。</p>}
      {!global && data && !data.values.some(v => v != null) && <p>该地区暂无有效记录。</p>}
    </div>
    <section style={{borderTop:"1px solid var(--border-2)",paddingTop:12,marginTop:14}} aria-label="Eurostat 客货运输">
      <strong>{view === "infrastructure" ? "欧洲交通设施" : view === "passengers" ? "欧洲客运" : view === "freight" ? "欧洲货运" : "欧洲客运与货运"} · Eurostat</strong>
      <p style={{color:"var(--text-3)",lineHeight:1.5}}>欧洲及部分周边国家年度统计；客运量、客公里、货运量及吨公里口径独立；国内、国际与过境按来源定义，不代表全球总量。</p>
      {!euro && !euroFailed && <p role="status">正在加载欧洲运输数据…</p>}
      {euroFailed && <p role="alert">Eurostat 暂不可用，请刷新重试。</p>}
      {euro && <><div className="production-dashboard" style={{padding:0}}><div className="production-metrics">{euro.metrics.filter(m => EURO_GROUPS[view].includes(m.id)).map(m => {
        const samples = global ? m.rows.filter(r => r.time === year && visibleGeos.has(r.geo)) : m.rows.filter(r => r.geo === currentGeo).sort((a,b) => a.time.localeCompare(b.time));
        const last = samples[samples.length-1];
        return <button type="button" key={m.id} className="production-metric" aria-pressed={euroId === m.id} onClick={() => setEuroId(m.id)}><span>{m.label}</span><strong>{m.status === "failed" ? "信源不可用" : global ? `${samples.length} 个经济体` : last ? formatMetric(last.value,m.unit) : "暂无数据"}</strong><small>{global ? year + " 年 · 有数据" : last ? `${last.time} 年 · ${m.unit}` : "覆盖以欧洲为主"}</small><TrendPreview values={euroValues(m)} label={`${m.label}${global ? "有数据的经济体数量" : ""}`} color={TREND_COLORS[`euro_${m.id}`] ?? "#3987e5"} />{global && <small>覆盖数量变化</small>}</button>;
      })}</div></div>
      {euroMetric?.status === "failed" ? <p role="alert">该数据集暂不可用，请刷新重试。</p> : euroMetric && (global ? <CompactComparison key={`${country}-${continent}-${year}-${euroId}`} rows={euroRows} label={euroMetric.label} unit={euroMetric.unit} source={`Eurostat ${euroMetric.dataset}`} period={year} onSelectCountry={code => setCountry(code)}/> : euroSeries.length ? <MacroTrendChart times={euroYears} values={euroYears.map(y => euroSeries.find(r => r.time === y)?.value ?? null)} label={euroMetric.label} unit={euroMetric.unit} source={`Eurostat ${euroMetric.dataset}`}/> : <p>该国家暂无 Eurostat 记录，覆盖以欧洲为主。</p>)}
      <p style={{color:"var(--text-3)",lineHeight:1.5}}>{euro.note}</p></>}
    </section>
    <div style={{borderTop:"1px solid var(--border-2)",paddingTop:10,marginTop:12}}><strong>国家专题地图</strong><p style={{color:"var(--text-3)"}}>按所选指标与报告年全球着色，缺失显示灰色。</p><label style={{display:"flex",alignItems:"center",justifyContent:"space-between",cursor:"pointer",gap:10,padding:"6px 0"}}><span>在地图上显示（{mapYear}）</span><span className="toggle-switch"><input type="checkbox" aria-label="在地图上显示国家专题" checked={thematicActive} onChange={toggleThematic}/><span className="toggle-slider" /></span></label></div>
  </section>;
}

