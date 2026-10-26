import { useEffect, useRef, useState } from "react";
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

export type MacroDestination = "economy" | "aircraft" | "ships" | "power" | "weather" | "analysis";
const pages: [MacroPage, string, typeof Globe2][] = [["overview", "总览", LayoutGrid], ["region", "地区", MapPinned], ["live", "实时", Activity], ["compare", "对比", Scale], ["trend", "趋势", ChartSpline], ["watch", "关注", Bookmark], ["organizations", "组织", Globe2], ["risks", "风险", Activity], ["livelihood", "民生", Globe2], ["health", "医疗", Stethoscope], ["tech", "科技", Cpu], ["education", "教育", GraduationCap]];
const fallbackIndicators: MacroIndicator[] = [
  { id: "gdp", label: "经济规模 · GDP", unit: "美元", description: "现价美元，年度统计" },
  { id: "gdp_per_capita", label: "人均 GDP", unit: "USD/人", description: "现价美元，世界银行直接发布" },
  { id: "growth", label: "GDP 增速", unit: "%", description: "年度实际增长率" },
  { id: "population", label: "人口规模", unit: "人", description: "年度人口统计" },
  { id: "birth_rate", label: "粗出生率", unit: "‰", description: "每年每千名人口的活产数" },
  { id: "death_rate", label: "粗死亡率", unit: "‰", description: "每年每千名人口的死亡数" },
  { id: "births", label: "年度出生人数（估算）", unit: "人", description: "同年粗出生率 × 年中人口 ÷ 1000" },
  { id: "deaths", label: "年度死亡人数（估算）", unit: "人", description: "同年粗死亡率 × 年中人口 ÷ 1000" },
  { id: "air_passengers", label: "航空载客量", unit: "人次", description: "按注册承运人归属" },
  { id: "air_departures", label: "航空起飞次数", unit: "架次", description: "按注册承运人归属" },
  { id: "air_freight", label: "航空货运周转量", unit: "百万吨公里", description: "货物重量乘运输距离" },
  { id: "rail_freight", label: "铁路货运周转量", unit: "百万吨公里", description: "国家年度统计；全球总量暂不提供" },
  { id: "rail_passengers", label: "铁路客运周转量", unit: "百万人公里", description: "客运周转量，不是人数；需选择国家" },
  { id: "rail_length", label: "铁路线路长度", unit: "公里", description: "运营线路长度；需选择国家" },
  { id: "container_teu", label: "集装箱港口运输量", unit: "TEU", description: "箱量，不是货物重量" },
  { id: "renewables", label: "可再生电力占比", unit: "%", description: "包括水电，非全部低碳电力" },
  { id: "life_expectancy", label: "出生时预期寿命", unit: "岁", description: "官方直接序列" },
  { id: "water_basic", label: "至少基本饮用水服务人口占比", unit: "%", description: "官方直接序列" },
  { id: "sanitation_basic", label: "至少基本环境卫生服务人口占比", unit: "%", description: "官方直接序列" },
  { id: "poverty_3usd", label: "贫困发生率（日均 $3.00，2021 PPP）", unit: "%", description: "2021 PPP、每天 3.00 美元；基于住户调查，年份不连续" },
  { id: "gini", label: "基尼系数", unit: "指数(0–100)", description: "基于住户调查；异年最新值不当同年排名" },
  { id: "primary_completion", label: "初等教育完成率", unit: "%", description: "官方直接序列，不是在校率" },
];
const metricIcons: Record<string, typeof Globe2> = { gdp: TrendingUp, growth: Activity, population: Globe2, air_passengers: Plane, container_teu: Ship, renewables: Zap };
let savedGeom: PanelGeom | null = null;

function WorldMap({ countries, country, ports, onSelect, onLocate }: { countries: MacroCountry[]; country: string; ports: MacroPort[] | null; onSelect: (code: string) => void; onLocate: (lon: number, lat: number) => void }) {
  const [paths, setPaths] = useState<{ code: string; name: string; d: string }[]>([]), [error, setError] = useState(false);
  useEffect(() => { const c = new AbortController(); fetch("/media/macro/world.json", { signal: c.signal }).then(r => { if (!r.ok) throw Error(); return r.json(); }).then(d => setPaths(d)).catch(() => { if (!c.signal.aborted) setError(true); }); return () => c.abort(); }, []);
  const active = countries.find(c => c.code === country);
  const visiblePorts = (ports ?? []).slice(0, 8);
  return <section className="panel"><div className="panel-head"><div className="panel-title"><Globe2 size="1.2em" />空间态势</div><span className="hint">点击国家画像或港口定位</span></div>
    <div className="map-shell"><span className="map-tip">国家边界与监测港口</span><span className="map-chip">{active?.name ?? "全球范围"}</span>
      {error && <p className="macro-message">地图轮廓暂不可用，地区选择仍可使用。</p>}
      <svg className="world" viewBox="0 20 1080 440" role="group" aria-label="宏观国家与港口地图">
        {Array.from({ length: 13 }, (_, i) => <path key={`v${i}`} className="graticule" d={`M${i * 90},20V460`} />)}
        {Array.from({ length: 7 }, (_, i) => <path key={`h${i}`} className="graticule" d={`M0,${i * 70 + 20}H1080`} />)}
        {paths.map(p => { const c = countries.find(c => c.flag?.toUpperCase() === p.code); return <path key={`${p.code}-${p.name}`} d={p.d} className={`country ${active?.flag?.toUpperCase() === p.code ? "selected" : ""}`} role={c ? "button" : undefined} aria-label={c ? `查看${c.name}画像` : undefined} tabIndex={c ? 0 : undefined} onClick={() => c && onSelect(c.code)} onKeyDown={e => { if (c && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onSelect(c.code); } }}><title>{c?.name ?? p.name}{c ? " · 查看画像" : ""}</title></path>; })}
        {visiblePorts.map(p => { const x = (p.lon + 180) * 3, y = (90 - p.lat) * 3; return <g key={p.id} role="button" tabIndex={0} aria-label={`定位港口${p.name}`} onClick={() => onLocate(p.lon, p.lat)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onLocate(p.lon, p.lat); } }} style={{ cursor: "pointer" }}><title>{p.name} · PortWatch 港口目录</title><circle cx={x} cy={y} r={7} fill="var(--blue)" opacity={.25} /><circle cx={x} cy={y} r={2.7} fill="var(--blue)" /></g>; })}
      </svg>
      <div className="map-legend"><span><i className="legend-key" />PortWatch 监测港口</span></div>
    </div><div className="map-foot"><span>Natural Earth · 港口位置来自实际信源</span><span>国家可用范围见地区选择</span></div>
  </section>;
}

export default function MacroWorkspace({ onNavigate }: { onNavigate: (tab: MacroDestination) => void }) {
  const page = useMacroStore(s => s.page), country = useMacroStore(s => s.country), pinned = useMacroStore(s => s.pinned), watch = useMacroStore(s => s.watch);
  const theme = useAppearanceStore(s => s.theme), setTheme = useAppearanceStore(s => s.setTheme);
  const [countries, setCountries] = useState(FALLBACK_COUNTRIES), [indicators, setIndicators] = useState(fallbackIndicators);
  const livelihoodCompare = useMacroStore(s => s.compare);
  const [candidateCodes, setCandidateCodes] = useState<string[] | null>(null);
  const candidateCountries = candidateCodes ? countries.filter(c => candidateCodes.includes(c.code)) : countries;
  const [catalogError, setCatalogError] = useState(false), [year, setYear] = useState("latest"), [refresh, setRefresh] = useState(0);
  const [trendIndicator, setTrendIndicator] = useState("gdp");
  const [snapshot, setSnapshot] = useState<MacroSnapshot | null>(null), [error, setError] = useState(false), [config, setConfig] = useState(false);
  const [large, setLarge] = useState(false), [, force] = useState(0), root = useRef<HTMLDivElement>(null);
  const [isFull, setIsFull] = useState(false);
  // 实时页懒挂载后常驻：切走只隐藏，避免每次切回都重新拉数、丢缓冲
  const [liveMounted, setLiveMounted] = useState(page === "live");
  useEffect(() => { if (page === "live") setLiveMounted(true); }, [page]);
  const beforeFull = useRef<PanelGeom | null>(null);
  const normalGeom = (): PanelGeom => {
    const w = Math.min(1120, Math.max(320, window.innerWidth - 80));
    const h = Math.min(740, Math.max(360, window.innerHeight - 110));
    return { x: Math.max(0, (window.innerWidth - w) / 2), y: Math.max(32, (window.innerHeight - h) / 2), w, h };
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
  useEffect(() => { const update = () => { if (isFull || large) { Object.assign(geom.current, isFull ? { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight } : { x: 16, y: 32, w: window.innerWidth - 32, h: window.innerHeight - 54 }); force(n => n + 1); } }; window.addEventListener("resize", update); return () => window.removeEventListener("resize", update); }, [large, isFull]);
  const leaveFull = () => { if (beforeFull.current) Object.assign(geom.current, beforeFull.current); setIsFull(false); force(n => n + 1); };
  useEffect(() => { const change = () => { if (isFull && !document.fullscreenElement) leaveFull(); }; document.addEventListener("fullscreenchange", change); return () => document.removeEventListener("fullscreenchange", change); }, [isFull]);
  const resize = (maximize: boolean) => { setLarge(maximize); Object.assign(geom.current, maximize ? { x: 16, y: 32, w: window.innerWidth - 32, h: window.innerHeight - 54 } : normalGeom()); force(n => n + 1); };
  const fullscreen = async () => {
    if (document.fullscreenElement) { await document.exitFullscreen(); leaveFull(); return; }
    if (isFull) { leaveFull(); return; }
    beforeFull.current = { ...geom.current }; setIsFull(true);
    Object.assign(geom.current, { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight }); force(n => n + 1);
    try { await root.current?.closest<HTMLElement>('[role="dialog"]')?.requestFullscreen(); } catch { /* 内置浏览器不支持原生全屏时，仍以整个应用视口显示。 */ }
  };
  const close = () => { if (document.fullscreenElement || isFull) { void fullscreen(); return; } useMacroStore.getState().setOpen(false); };
  const setPage = (p: MacroPage) => useMacroStore.getState().setPage(p);
  const select = (code: string) => { useMacroStore.getState().setCountry(code); setPage("region"); };
  const locate = (lon: number, lat: number, zoom = 7) => { useMapStore.getState().flyTo(lat, lon, zoom); useMacroStore.getState().setOpen(false); };
  const selectedMetrics = pinned.map(id => indicators.find(i => i.id === id)).filter((i): i is MacroIndicator => !!i);
  const exportSnapshot = () => snapshot && exportMacro(`GGIP-宏观-${country}`, [["地区", "指标", "原始值", "单位", "报告期", "来源", "状态", "口径"], ...Object.entries(snapshot.metrics).map(([key, m]) => [snapshot.label, indicators.find(i => i.id === key)?.label ?? key, m.value, m.unit, m.period, m.source, m.status, m.note])]);

  return <FloatingPanel title="GGIP · 宏观工作台" ariaLabel="宏观工作台" geom={geom.current} minW={Math.min(480, window.innerWidth)} minH={Math.min(400, window.innerHeight)} zIndex={850} onClose={close}>
    {size => <div ref={root} className="macro-workspace cl-root" data-theme={theme} data-window-mode={isFull ? "fullscreen" : large ? "large" : "window"} style={{ height: Math.max(300, (size?.h ?? geom.current.h - 50) - 22), fontSize: `${Math.min(16, Math.max(11.5, 13 * Math.pow((size?.w ?? geom.current.w) / 1440, .25)))}px` }}>
      <style>{CLIMATE_THEME_CSS}</style>
      <div className="titlebar"><div className="brand"><div className="brand-mark"><Globe2 size="1.3em" /></div><div><h1>GGIP / 宏观</h1><p>跨领域态势与地区比较</p></div></div><div className="tools"><button className="btn icon-only" aria-label="切换宏观主题" title="切换主题" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme === "dark" ? <Sun size="1.2em" /> : <Moon size="1.2em" />}</button><button className="btn" disabled={isFull} onClick={() => resize(!large)}>{large ? <Minimize2 size="1em" /> : <Maximize2 size="1em" />}{large ? "窗口" : "大屏"}</button><button className="btn icon-only" aria-label={isFull ? "退出宏观全屏" : "全屏宏观工作台"} title={isFull ? "退出全屏" : "全屏"} onClick={() => void fullscreen()}>{isFull ? <Minimize2 size="1.1em" /> : <Maximize2 size="1.1em" />}</button></div></div>
      <div className="toolbar"><nav className="tabs" aria-label="宏观子页">{pages.map(([id, label, Icon]) => <button className={`tab ${page === id ? "active" : ""}`} key={id} aria-current={page === id ? "page" : undefined} onClick={() => setPage(id)}><Icon size="1.2em" />{label}</button>)}</nav><div className="filters"><button className={`btn ${country === "WLD" ? "active" : ""}`} aria-pressed={country === "WLD"} onClick={() => { useMacroStore.getState().setCountry("WLD"); setPage("overview"); }}><Globe2 size="1em" />全球概况</button><select className="select" aria-label="宏观地区" value={country} onChange={e => useMacroStore.getState().setCountry(e.target.value)}>{!candidateCountries.some(c => c.code === country) && <option value={country}>{active.name}（当前选择）</option>}{candidateCountries.map(c => <option value={c.code} key={c.code}>{c.code === "WLD" ? "不选国家（全球）" : c.name}</option>)}</select><select className="select" aria-label="宏观报告期" disabled={page === "risks"} title={page === "risks" ? "风险页使用页面中的近期时间窗口" : "宏观年度统计报告期"} value={year} onChange={e => setYear(e.target.value)}><option value="latest">最新可用期</option>{Array.from({ length: 12 }, (_, i) => new Date().getUTCFullYear() - i).concat(year !== "latest" && Number(year) < new Date().getUTCFullYear() - 11 ? [Number(year)] : []).map(y => <option value={y} key={y}>{y} 年度</option>)}</select><button className="btn icon-only" aria-label="刷新宏观数据" onClick={() => setRefresh(n => n + 1)}><RefreshCw size="1.1em" /></button></div></div>
      <div className="scroll">
        <MacroCountryFilters countries={countries} onChange={setCandidateCodes} activeCountry={country} />
        {catalogError && <div role="alert" className="macro-message">完整地区目录暂不可用，可重试；当前保留常用地区。</div>}
        {(page === "overview" || page === "region") && <>
          <div className="context"><div><h2><Flag country={active} />{active.name} · {page === "region" ? "地区画像" : "态势概览"}</h2><p>{country === "WLD" ? "信源发布的全球汇总，覆盖全部经济体；不是右侧几个国家的加总。" : "经济、运输与能源 · 各指标保留实际报告期"}</p></div><div className="small-actions"><button className={`btn ${config ? "active" : ""}`} onClick={() => setConfig(!config)}><Settings2 size="1em" />配置看板</button><button className="btn primary" disabled={!snapshot} onClick={exportSnapshot}><Download size="1em" />导出简报</button></div></div>
          {config && <section className="panel compare-controls" aria-label="配置宏观指标">{indicators.map(i => <button className={`btn ${pinned.includes(i.id) ? "active" : ""}`} aria-pressed={pinned.includes(i.id)} key={i.id} onClick={() => useMacroStore.getState().togglePinned(i.id)}>{i.label}</button>)}<span className="hint">保留 1–6 项，设置自动保存</span></section>}
          {error && <div role="alert" className="macro-message">宏观统计暂不可用，可点击刷新重试。</div>}
          <div className="metrics" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))" }}>{selectedMetrics.map(i => { const m = snapshot?.metrics[i.id]; const Icon = metricIcons[i.id] ?? TrendingUp; return <article className={`metric ${trendIndicator === i.id ? "selected-metric" : ""}`} role="button" tabIndex={0} aria-label={`查看${i.label}趋势`} onClick={() => { setTrendIndicator(i.id); if (page === "region") setPage("trend"); }} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setTrendIndicator(i.id); if (page === "region") setPage("trend"); } }} key={i.id} title={`${i.description} ${m?.note ?? ""}`}><div className="metric-label"><Icon size="1.2em" />{i.label}</div><div className="metric-value">{formatMetric(m?.value, m?.unit ?? i.unit)}<small>{["%", "‰"].includes(m?.unit ?? i.unit) ? "" : m?.unit ?? i.unit}</small></div><div className="metric-bottom"><span>{m ? `${m.period ?? "无可用期"} · ${m.source}` : error ? "请求失败" : "加载中…"}</span><span className={m?.status === "failed" ? "change warn" : "change"}>{m?.status === "failed" ? "源不可用" : m?.status === "missing" ? "缺失" : "年度统计"}</span></div></article>; })}</div>
        </>}
        {page === "overview" && <>
          <div className="macro-domain-grid">
            {([["经济规模", ["gdp", "gdp_per_capita", "growth"]], ["运输年度统计", ["air_passengers", "air_departures", "air_freight", "container_teu", "rail_freight", "rail_passengers", "rail_length"]]] as const).map(([title, ids]) => <details className="panel" key={title} open={title === "经济规模" ? true : undefined}><summary className="panel-head">{title}<span className="hint">展开 / 收起 · 点击指标查看趋势</span></summary><table className="data-table"><thead><tr><th>指标</th><th>数值 / 单位</th><th>报告期</th></tr></thead><tbody>{ids.map(id => { const i = indicators.find(item => item.id === id) ?? fallbackIndicators.find(item => item.id === id)!; const m = snapshot?.metrics[id]; return <tr key={id} title={m?.note ?? i.description}><td><button className={`btn ${trendIndicator === id ? "active" : ""}`} onClick={() => setTrendIndicator(id)}>{i.label}</button></td><td>{formatMetric(m?.value, i.unit)}{["%", "‰"].includes(i.unit) ? "" : ` ${i.unit}`}</td><td>{m?.period ?? "—"}</td></tr>; })}</tbody></table><div className="panel-footer">{title === "经济规模" ? "现价美元；人均 GDP 不代表工资或个人收入。" : "各项保留报告期；铁路需选择国家。周转量不是人数或吨数。"}</div></details>)}
          </div>
          <section className="panel macro-livelihood" aria-label="民生与治理">
            <details>
              <summary className="panel-head">民生与治理<span className="hint">展开 / 收起 · 点击指标查看趋势</span></summary>
              <div className="macro-domain-grid">
                {([["生活条件", ["life_expectancy", "water_basic", "sanitation_basic"]], ["发展与不平等", ["poverty_3usd", "gini", "primary_completion"]]] as const).map(([title, ids]) => <details className="panel" key={title} open><summary className="panel-head">{title}</summary><table className="data-table"><thead><tr><th>指标</th><th>数值 / 单位</th><th>报告期</th></tr></thead><tbody>{ids.map(id => { const i = indicators.find(item => item.id === id) ?? fallbackIndicators.find(item => item.id === id)!; const m = snapshot?.metrics[id]; return <tr key={id} title={m?.note ?? i.description}><td><button className={`btn ${trendIndicator === id ? "active" : ""}`} onClick={() => setTrendIndicator(id)}>{i.label}</button></td><td>{formatMetric(m?.value, i.unit)}{["%", "‰"].includes(i.unit) ? "" : ` ${i.unit}`}</td><td>{m?.period ?? "—"} {m?.status === "failed" ? "源不可用" : m?.status === "missing" ? "缺失" : ""}</td></tr>; })}</tbody></table><div className="panel-footer">{title === "生活条件" ? "预期寿命、饮水与卫生为官方直接年度序列；缺失显示 —，不代表零。" : "贫困线为 2021 PPP、每天 3.00 美元；基尼基于住户调查，异年最新值不可当同年排名。"}</div></details>)}
                <HdiCard country={country} year={year} refreshKey={refresh} />
                <details className="panel" open><summary className="panel-head">权利与司法</summary><p className="macro-message">治理/权利指标（WGI/WJP/OHCHR）按调研待后续接入，暂不提供数值，缺失不代表零。</p></details>
              </div>
            </details>
          </section>
          <section className="panel" aria-label="人口变化">
            <div className="panel-head"><div className="panel-title"><Globe2 size="1.2em" />人口变化</div><span className="hint">粗率按每千人计 · 人数为同年数据估算</span></div>
            <table className="data-table"><thead><tr><th>指标 / 查看趋势</th><th>数值</th><th>报告期</th></tr></thead><tbody>
              {["birth_rate", "death_rate", "births", "deaths"].map(id => { const i = indicators.find(item => item.id === id) ?? fallbackIndicators.find(item => item.id === id)!; const m = snapshot?.metrics[id]; return <tr key={id} title={m?.note ?? i.description}><td><button className={`btn ${trendIndicator === id ? "active" : ""}`} onClick={() => setTrendIndicator(id)}>{i.label}</button></td><td>{formatMetric(m?.value, i.unit)}{i.unit === "人" ? " 人" : ""}</td><td>{m?.period ?? "—"} {m?.status === "failed" ? "源不可用" : m?.status === "missing" ? "缺失" : ""}</td></tr>; })}
            </tbody></table>
            <div className="panel-footer">人数 = 同年粗率 × 年中人口 ÷ 1000；保留估算口径，不跨年份补齐。点击指标联动下方趋势和比较。</div>
          </section>
          <div className="macro-analysis-grid">
            <SeriesView country={country} countries={countries} indicators={indicators} refresh={refresh} selectedIndicator={trendIndicator} onIndicatorChange={setTrendIndicator} selectedPeriod={year === "latest" ? null : year} onSelectPeriod={setYear} />
            <section className="panel"><div className="panel-head"><div className="panel-title"><Scale size="1.2em" />经济体比较</div><button className="btn" onClick={() => setPage("compare")}>选择指标与对象 <ArrowUpRight size="1em" /></button></div>
              {comparison.error ? <p role="alert" className="macro-message">{comparison.error}</p> : !comparison.data ? <p className="macro-message">正在解析共同报告期…</p> : <><MacroCompareChart rows={comparison.data.rows} label={comparison.data.label} unit={comparison.data.unit} source={comparison.data.source} period={comparison.data.period} onSelectCountry={select} /><div className="panel-footer">{comparison.data.note}</div></>}
            </section>
          </div>
          <div className="macro-spatial-grid"><WorldMap countries={countries} country={country} ports={context.ports} onSelect={select} onLocate={locate} /><ContextCards context={context} onLocate={locate} /></div>
        </>}
        {page === "region" && <div className="profile-grid"><section className="panel"><table className="data-table"><thead><tr><th>指标</th><th>数值 / 单位</th><th>报告期</th></tr></thead><tbody>{indicators.map(i => { const m = snapshot?.metrics[i.id]; return <tr key={i.id} title={m?.note ?? i.description}><td>{i.label}</td><td>{formatMetric(m?.value, m?.unit ?? i.unit)} {["%", "‰"].includes(m?.unit ?? i.unit) ? "" : m?.unit ?? i.unit}</td><td>{m?.period ?? (snapshot ? "—" : "加载中…")}</td></tr>; })}</tbody></table><div className="panel-footer">{snapshot ? Object.values(snapshot.metrics).map(m => m.note).filter((v, i, arr) => arr.indexOf(v) === i).join(" ") : "正在加载地区画像…"}</div></section><section className="panel"><div className="panel-head"><div className="panel-title"><MapPinned size="1.2em" />地图与专业入口</div></div><div className="chart-wrap"><div className="detail-hero"><Flag country={active} /><div><h3>{active.name}</h3><p>{active.code} · 国家/经济体</p></div></div><div className="compare-controls"><button className="btn primary" disabled={active.lon == null || active.lat == null} title={active.lon == null || active.lat == null ? "信源未提供定位坐标" : "定位到信源提供的首都/参考坐标"} onClick={() => { if (active.lon != null && active.lat != null) locate(active.lon, active.lat, country === "WLD" ? 1 : 4); }}>定位地图</button><button className={`btn ${watch.includes(country) ? "active" : ""}`} onClick={() => useMacroStore.getState().toggleWatch(country)}><Bookmark size="1em" />{watch.includes(country) ? "取消关注" : "加入关注"}</button>{([["economy", "经济", TrendingUp], ["aircraft", "航空", Plane], ["ships", "海事", Ship], ["power", "能源", Zap], ["analysis", "分析", Activity]] as const).map(([tab, name, Icon]) => <button key={tab} className="btn" onClick={() => onNavigate(tab)}><Icon size="1em" />{name}详情</button>)}</div><p className="macro-message">来源：World Bank WDI。航空按注册承运人归属；集装箱以 TEU 计量。具体机场/港口统计可进入专业面板查询。</p></div></section></div>}
        {page === "compare" && <CompareView countries={countries} candidateCountries={candidateCountries} indicators={indicators} year={year} refresh={refresh} />}
        {page === "trend" && <><div className="context"><div><h2>{active.name} · 趋势观察</h2><p>年度原始序列、基期指数与缺失期</p></div></div><SeriesView country={country} countries={countries} candidateCountries={candidateCountries} allowCompare indicators={indicators} refresh={refresh} selectedIndicator={trendIndicator} onIndicatorChange={setTrendIndicator} selectedPeriod={year === "latest" ? null : year} onSelectPeriod={setYear} /></>}
        {/* 实时页首次进入后常驻（隐藏而非卸载）：切走再切回不重载、不丢缓冲区与情报流 */}
        {liveMounted && <div data-testid="macro-live-host" style={{ display: page === "live" ? undefined : "none" }}><MacroLiveSection active={page === "live"} /></div>}
        {(page === "health" || page === "tech" || page === "education") && <MacroDomainSection domain={page} snapshot={snapshot} indicators={indicators} error={error} onTrend={(id) => { setTrendIndicator(id); setPage("trend"); }} />}
        {page === "livelihood" && <LivelihoodWorkspace country={country} countries={livelihoodCompare} candidateCountries={candidateCountries} year={year} refreshKey={refresh} onSelectCountry={select} />}
        {page === "risks" && <MacroRisks country={country} countries={countries} refreshKey={refresh} onLocate={locate} onNavigate={() => onNavigate("analysis")} />}
        {page === "organizations" && <MacroOrganizations year={year} refreshKey={refresh} supportedCountryCodes={countries.map(c => c.code)} onSelectCountry={select} />}
        {page === "watch" && <WatchView countries={countries} onLocate={locate} />}
      </div>
      <footer className="footer"><span><span className="dot" />真实公开统计 · 各信源有独立报告期</span><span>{Math.round(size?.w ?? geom.current.w)} × {Math.round(size?.h ?? geom.current.h)} · 字体自适应</span><span>flag-icons / Lucide / Natural Earth</span></footer>
    </div>}
  </FloatingPanel>;
}
