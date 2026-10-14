import { useEffect, useMemo, useState } from "react";
import { Download, Factory, Gauge, Maximize2, RefreshCw, Sprout } from "lucide-react";
import { fetchProductionCatalog, fetchProductionCompare, fetchProductionSeries, fetchProductionSnapshot, type ProductionCatalog, type ProductionCompare, type ProductionFamily, type ProductionSeries, type ProductionSnapshot } from "../../api/production";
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
const families = [{id: "agriculture", label: "农业", Icon: Sprout}, {id: "industry", label: "工业", Icon: Factory}, {id: "productivity", label: "生产力", Icon: Gauge}] as const;
export const productionStatus = (status?: string) => status === "ok" ? "可用" : status === "failed" ? "获取失败" : status === "missing" ? "无报告值" : status === "loading" ? "加载中" : "状态未知";
/** Export raw payloads alongside individual observations: retain null, zero and all provider metadata. */
export function productionExportRows(snapshot: ProductionSnapshot | null, series: ProductionSeries | null, comparison: ProductionCompare | null): unknown[][] {
  const rows: unknown[][] = [["record_type", "country", "indicator", "period", "value", "status", "metadata_json"]];
  if (snapshot) Object.entries(snapshot.metrics).forEach(([id, m]) => rows.push(["snapshot", snapshot.country, id, m.period, m.value, m.status, JSON.stringify({...snapshot, metrics: {[id]: m}})]));
  if (series) { rows.push(["series_metadata", series.country, series.indicator, null, null, series.status, JSON.stringify(series)]); series.time.forEach((period, i) => rows.push(["history", series.country, series.indicator, period, series.values[i] ?? null, series.status === "failed" ? "failed" : series.values[i] == null ? "missing" : "ok", JSON.stringify(series)])); }
  if (comparison) { rows.push(["comparison_metadata", null, comparison.indicator, comparison.period, null, null, JSON.stringify(comparison)]); comparison.rows.forEach(row => rows.push(["common_year_comparison", row.code, comparison.indicator, row.period, row.value, row.status, JSON.stringify({...comparison, rows: [row]})])); }
  return rows;
}
export default function ProductionDashboard({onNavigate}: {onNavigate?: (destination: ProductionDestination) => void}) {
  const [catalog, setCatalog] = useState<ProductionCatalog | null>(null);
  const [country, setCountry] = useState("CHN"), [family, setFamily] = useState<ProductionFamily>("agriculture"), [year, setYear] = useState("latest");
  const [indicator, setIndicator] = useState(""), [snapshot, setSnapshot] = useState<ProductionSnapshot | null>(null), [series, setSeries] = useState<ProductionSeries | null>(null), [comparison, setComparison] = useState<ProductionCompare | null>(null);
  const [expanded, setExpanded] = useState(false), [range, setRange] = useState("10"), [revision, setRevision] = useState(0);
  const [industrialOpen, setIndustrialOpen] = useState(false);
  const [industrialSelection, setIndustrialSelection] = useState(DEFAULT_INDUSTRIAL_SELECTION);
  const [error, setError] = useState<Record<string, string>>({}), [busy, setBusy] = useState<Record<string, boolean>>({});
  const compareCountries = useThematicStore(s => s.production.comparison);
  const setCompareCountries = (value: string[] | ((previous: string[]) => string[])) => {
    const store = useThematicStore.getState();
    store.select('production', { comparison: typeof value === 'function' ? value(store.production.comparison) : value });
  };
  const currentYear = new Date().getFullYear();
  const fail = (key: string) => setError(e => ({...e, [key]: "请求失败，请重试；当前没有可展示的结果。"}));
  useEffect(() => { const controller = new AbortController(); setBusy(b => ({...b, catalog: true})); setError(e => ({...e, catalog: ""})); fetchProductionCatalog(controller.signal).then(data => {if (!controller.signal.aborted) setCatalog(data);}).catch(() => {if (!controller.signal.aborted) fail("catalog");}).finally(() => {if (!controller.signal.aborted) setBusy(b => ({...b, catalog: false}));}); return () => controller.abort(); }, [revision]);
  const indicators = useMemo(() => catalog?.indicators.filter(i => i.family === family) ?? [], [catalog, family]);
  const selected = indicators.find(i => i.id === indicator) ?? indicators[0];
  const metricId = selected?.id ?? "";
  useEffect(() => { const controller = new AbortController(); setSnapshot(null); setBusy(b => ({...b, snapshot: true})); setError(e => ({...e, snapshot: ""})); fetchProductionSnapshot(country, year, family, controller.signal).then(data => {if (!controller.signal.aborted) setSnapshot(data);}).catch(() => {if (!controller.signal.aborted) fail("snapshot");}).finally(() => {if (!controller.signal.aborted) setBusy(b => ({...b, snapshot: false}));}); return () => controller.abort(); }, [country, year, family, revision]);
  useEffect(() => { const controller = new AbortController(); setSeries(null); setError(e => ({...e, series: ""})); if (!metricId) return () => controller.abort(); setBusy(b => ({...b, series: true})); fetchProductionSeries(country, metricId, 1960, currentYear, controller.signal).then(data => {if (!controller.signal.aborted) setSeries(data);}).catch(() => {if (!controller.signal.aborted) fail("series");}).finally(() => {if (!controller.signal.aborted) setBusy(b => ({...b, series: false}));}); return () => controller.abort(); }, [country, metricId, currentYear, revision]);
  useEffect(() => { const controller = new AbortController(); setComparison(null); setBusy(b => ({...b, compare: false})); setError(e => ({...e, compare: ""})); if (!expanded || !metricId || compareCountries.length < 2) return () => controller.abort(); setBusy(b => ({...b, compare: true})); fetchProductionCompare(compareCountries, metricId, year, controller.signal).then(data => {if (!controller.signal.aborted) setComparison(data);}).catch(() => {if (!controller.signal.aborted) fail("compare");}).finally(() => {if (!controller.signal.aborted) setBusy(b => ({...b, compare: false}));}); return () => controller.abort(); }, [expanded, compareCountries, metricId, year, revision]);
  const chosenCountry = catalog?.countries.find(c => c.code === country);
  const chartTimes = useMemo(() => range === "all" ? series?.time ?? [] : (series?.time ?? []).slice(-Number(range)), [series, range]);
  const chartValues = useMemo(() => range === "all" ? series?.values ?? [] : (series?.values ?? []).slice(-Number(range)), [series, range]);
  const message = (key: string) => busy[key] ? <p role="status">正在获取年度数据…</p> : error[key] ? <p role="alert">{error[key]}</p> : null;
  const body = (large: boolean) => <div className={`production-dashboard cl-root ${large ? "is-expanded" : ""}`}>
    <style>{CLIMATE_THEME_CSS}</style>
    {(!expanded || large) && <ThematicControls domain="production" indicator={metricId} country={country} year={year} onCountry={setCountry} onYear={setYear} />}
    <nav className="production-tabs" aria-label="生产领域">{families.map(({id, label, Icon}) => <button key={id} aria-pressed={family === id} onClick={() => {setFamily(id); setIndicator("");}}><Icon size={15}/>{label}</button>)}</nav>
    <div className="production-filters"><label>国家 / 地区<select aria-label="生产国家地区" value={country} onChange={e => setCountry(e.target.value)}>{catalog?.countries.map(c => <option key={c.code} value={c.code}>{c.name} · {c.code}</option>) ?? <option value="CHN">中国 · CHN</option>}</select></label><label>报告年份<select aria-label="生产报告年份" value={year} onChange={e => setYear(e.target.value)}><option value="latest">各指标最新可用</option>{Array.from({length: currentYear - 1959}, (_, i) => String(currentYear - i)).map(y => <option key={y}>{y}</option>)}</select></label></div>
    <div className="production-context">{chosenCountry && <Flag country={chosenCountry}/>}<strong>{chosenCountry?.name ?? country}</strong><span>年度统计 · 非实时</span><button aria-label="刷新生产数据" onClick={() => setRevision(n => n + 1)}><RefreshCw size={13}/></button></div>
    {catalog?.country_catalog?.status !== "ok" && catalog?.country_catalog?.note && <p role="status">{catalog.country_catalog.note}</p>}{message("catalog")}{message("snapshot")}
    <div className="production-metrics">{indicators.map(i => { const m = snapshot?.metrics[i.id]; return <button key={i.id} className="production-metric" aria-pressed={metricId === i.id} onClick={() => setIndicator(i.id)} title={i.description}><span>{i.label}</span><strong>{formatMetric(m?.value, i.unit)}</strong><small>{i.unit} · {m?.period ?? "报告期未知"}</small><small>{productionStatus(m?.status ?? (busy.snapshot ? "loading" : undefined))}{m?.change_status === "ok" && i.unit === "%" && m.annual_change != null ? ` · 较上年 ${m.annual_change.toFixed(2)} 个百分点` : m?.annual_change_pct != null && m.change_status === "ok" ? ` · 同比 ${m.annual_change_pct.toFixed(2)}%` : ""}</small></button>; })}</div>
    <div className="production-analysis"><div className="production-toolbar"><strong>指标历史</strong><select aria-label="生产历史范围" value={range} onChange={e => setRange(e.target.value)}><option value="10">近 10 期</option><option value="30">近 30 期</option><option value="all">完整序列</option></select><button disabled={!snapshot && !series && !comparison} onClick={() => exportMacro(`production-${country}-${metricId}-${year}`, productionExportRows(snapshot, series, comparison))}><Download size={13}/>导出原始记录</button></div>
    {selected && <p className="production-description">{selected.description}</p>}{message("series")}
    {series && <MacroTrendChart times={chartTimes} values={chartValues} label={series.label} unit={series.unit} source={series.source} selectedPeriod={year === "latest" ? null : year} onSelectPeriod={setYear} large={large}/>}
    {large && <section className="production-comparison"><h3>同年跨国比较</h3><p>最新模式取所有所选地区的共同可用年份；无共同报告值时不进行异年排名。</p><div className="production-compare-selects">{compareCountries.map((code, index) => <label key={index}>地区 {index + 1}<select aria-label={`比较地区 ${index + 1}`} value={code} onChange={e => setCompareCountries(v => v.map((c, n) => n === index ? e.target.value : c))}>{catalog?.countries.filter(c => c.code === code || !compareCountries.includes(c.code)).map(c => <option key={c.code} value={c.code}>{c.name}</option>)}</select></label>)}<button disabled={compareCountries.length >= 5 || !catalog?.countries.some(c => !compareCountries.includes(c.code))} onClick={() => {const next = catalog?.countries.find(c => !compareCountries.includes(c.code)); if (next) setCompareCountries(c => [...c, next.code]);}}>添加地区</button><button disabled={compareCountries.length <= 2} onClick={() => setCompareCountries(c => c.slice(0, -1))}>移除末项</button></div>{message("compare")}{comparison && <><p>共同报告期：{comparison.period ?? "无共同年份"} · {comparison.note}</p><MacroCompareChart rows={comparison.rows} label={comparison.label} unit={comparison.unit} source={comparison.source} period={comparison.period}/></>}</section>}
    </div>
    {family === "industry" && <section><button aria-expanded={industrialOpen} onClick={() => setIndustrialOpen(v => !v)}>{industrialOpen ? "收起" : "打开"} UNIDO 工业统计监测</button>{industrialOpen && (!expanded || large) && <IndustrialMonitor country={country} selection={industrialSelection} onSelectionChange={setIndustrialSelection}/>}</section>}
    <details className="production-sources"><summary>地图生产要素目录</summary><p>现有地图提供 10 米土地覆盖、卫星植被 NDVI 及电厂分布。卫星植被状况不能直接解释为粮食产量，电厂点位也不代表即时发电量。</p>{onNavigate && <button onClick={() => onNavigate("layers")}>查看地图生产要素目录</button>}</details>
    <details className="production-sources"><summary>数据口径与来源</summary><p>当前接入世界银行 WDI 年度序列（数据库 2）。农业、工业等底层统计机构随指标而异，以官方指标说明为准；此组年度卡片不直接调用 FAOSTAT 或 UNIDO；UNIDO 数据在工业统计监测中独立展示。</p>{selected && <p><a href={selected.method_url} target="_blank" rel="noreferrer">{selected.label} · 官方指标说明</a><br/>{selected.source_code} · {selected.source}</p>}<p>源数据更新：{snapshot?.metrics[metricId]?.source_last_updated ?? "未知"}<br/>本次检查：{snapshot?.checked_at ?? "未知"}</p><a href="https://datahelpdesk.worldbank.org/knowledgebase/topics/125589" target="_blank" rel="noreferrer">世界银行 API 文档</a><p>最新快照可含不同年份，卡片逐项标示报告期。缺失值不填零；同比仅用于连续年度有效观测。</p></details>
    {onNavigate && <div className="production-links"><button onClick={() => onNavigate("power")}>电力系统</button><button onClick={() => onNavigate("economy")}>宏观经济</button><button onClick={() => onNavigate("analysis")}>分析工具</button></div>}
  </div>;
  return <><header className="production-heading"><Factory size={18}/><strong>生产要素与年度监测</strong><button aria-label="打开生产大屏分析" title="大屏分析" onClick={() => setExpanded(true)}><Maximize2 size={15}/></button></header>{body(false)}{expanded && <FloatingPanel title="生产要素与年度监测 · 大屏分析" ariaLabel="生产大屏分析" geom={geom} minW={360} onClose={() => setExpanded(false)}>{() => body(true)}</FloatingPanel>}</>;
}
