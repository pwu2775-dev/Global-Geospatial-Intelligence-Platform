import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, Bookmark, ChartSpline, Ship, Activity, X } from "lucide-react";
import { FALLBACK_COUNTRIES, fetchMacroCompare, fetchMacroSeries, fetchMacroPorts, fetchMacroQuakes, type MacroCountry, type MacroIndicator, type MacroCompare, type MacroSeries, type MacroPort, type MacroQuake } from "../../api/macro";
import { useMacroStore } from "../../store/macroStore";
import { Flag, formatMetric, exportMacro } from "./macroUi";
import { MacroCompareChart, MacroTrendChart } from "./MacroCharts";

export function useCompare(indicator: string, year: string, refresh: number, enabled: boolean) {
  const codes = useMacroStore(s => s.compare).join(",");
  const [data, setData] = useState<MacroCompare | null>(null), [error, setError] = useState("");
  const period = data?.period ?? (year === "latest" ? data ? "无共同可用期" : "解析共同期…" : year);
  useEffect(() => {
    if (!enabled) return;
    const c = new AbortController(); setData(null); setError("");
    fetchMacroCompare(codes.split(","), indicator, year, c.signal).then(d => { if (!c.signal.aborted) setData(d); }).catch(() => { if (!c.signal.aborted) setError("比较数据暂不可用，请重试。"); });
    return () => c.abort();
  }, [codes, indicator, year, refresh, enabled]);
  return { data, error, period };
}

export function CompareView({ countries, candidateCountries = countries, indicators, year, refresh }: { candidateCountries?: MacroCountry[]; countries: MacroCountry[]; indicators: MacroIndicator[]; year: string; refresh: number }) {
  const [indicator, setIndicator] = useState("gdp"), codes = useMacroStore(s => s.compare), toggle = useMacroStore(s => s.toggleCompare);
  const { data, error, period } = useCompare(indicator, year, refresh, true);
  return <>
    <div className="context"><div><h2>地区比较</h2><p>同一指标 · 共同报告期 {period} · 缺失值保留为空</p></div><button className="btn primary" disabled={!data} onClick={() => data && exportMacro(`GGIP-比较-${indicator}-${period}`, [["地区", "指标", "原始值", "单位", "报告期", "来源", "状态", "口径"], ...data.rows.map(r => [r.name, data.label, r.value, data.unit, r.period, data.source, r.status, data.note])])}><ArrowUpRight size="1em" />导出比较表</button></div>
    <section className="panel"><div className="compare-controls">
      <select className="select" aria-label="比较指标" value={indicator} onChange={e => setIndicator(e.target.value)}>{indicators.map(i => <option key={i.id} value={i.id}>{i.label}</option>)}</select>
      {codes.map(code => countries.find(c => c.code === code) ?? { code, name: code, flag: null, lon: null, lat: null }).map(c => <button key={c.code} className="btn compare-chip active" aria-label={`移除比较${c.name}`} disabled={codes.length <= 2} onClick={() => toggle(c.code)}><Flag country={c} />{c.name}<X size="1em" /></button>)}
      <select className="select" aria-label="加入比较地区" value="" disabled={codes.length >= 5} onChange={e => { if (e.target.value) toggle(e.target.value); }}><option value="">＋ 加入国家 / 地区</option>{candidateCountries.filter(c => c.code !== "WLD" && !codes.includes(c.code)).map(c => <option value={c.code} key={c.code}>{c.name}</option>)}</select><span className="hint">选择 2–5 个地区</span>
    </div>
    {error ? <div role="alert" className="macro-message">{error}</div> : !data ? <div className="macro-message">正在加载 {period} 年比较数据…</div> : <>
      <MacroCompareChart rows={data.rows} label={data.label} unit={data.unit} source={data.source} period={data.period} onSelectCountry={code => { useMacroStore.getState().setCountry(code); useMacroStore.getState().setPage("region"); }} />
      <div className="panel-footer">{data.source} · {data.note} · 可选择 2–5 个对象</div>
    </>}
    </section>
  </>;
}

export function SeriesView({ country, indicators, refresh, compact = false, selectedPeriod, onSelectPeriod, selectedIndicator, onIndicatorChange, countries = FALLBACK_COUNTRIES, candidateCountries = countries, allowCompare = false }: { country: string; indicators: MacroIndicator[]; refresh: number; compact?: boolean; selectedPeriod?: string | null; onSelectPeriod?: (v: string) => void; selectedIndicator?: string; onIndicatorChange?: (v: string) => void; countries?: MacroCountry[]; candidateCountries?: MacroCountry[]; allowCompare?: boolean }) {
  const [localIndicator, setLocalIndicator] = useState("gdp"), [start, setStart] = useState("2015"), [index, setIndex] = useState(false);
  const [comparisonCodes, setComparisonCodes] = useState<string[]>([]), [otherData, setOtherData] = useState<{ code: string; data: MacroSeries | null; error: string }[]>([]), [othersLoading, setOthersLoading] = useState(false);
  const indicator = selectedIndicator ?? localIndicator;
  const setIndicator = (id: string) => { setLocalIndicator(id); onIndicatorChange?.(id); };
  const [data, setData] = useState<MacroSeries | null>(null), [error, setError] = useState(""), [primaryLoading, setPrimaryLoading] = useState(true);
  const codes = allowCompare ? comparisonCodes.filter(code => code !== country).join(",") : "";
  const name = (code: string) => countries.find(c => c.code === code)?.name ?? code;
  useEffect(() => {
    const c = new AbortController(); setData(null); setError(""); setPrimaryLoading(true);
    fetchMacroSeries(country, indicator, Number(start), new Date().getUTCFullYear(), c.signal).then(d => { if (!c.signal.aborted) setData(d); }).catch(() => { if (!c.signal.aborted) setError("当前地区历史序列暂不可用。"); }).finally(() => { if (!c.signal.aborted) setPrimaryLoading(false); });
    return () => c.abort();
  }, [country, indicator, start, refresh]);
  useEffect(() => {
    const c = new AbortController(); setOtherData([]);
    if (!codes) { setOthersLoading(false); return () => c.abort(); }
    setOthersLoading(true);
    Promise.all(codes.split(",").map(async code => {
      try { const d = await fetchMacroSeries(code, indicator, Number(start), new Date().getUTCFullYear(), c.signal); return { code, data: d, error: d.status === "failed" ? d.note || "信源暂不可用" : "" }; }
      catch { return { code, data: null, error: "序列请求失败" }; }
    })).then(rows => { if (!c.signal.aborted) { setOtherData(rows); setOthersLoading(false); } });
    return () => c.abort();
  }, [codes, indicator, start, refresh]);
  const primaryFailed = !!error || data?.status === "failed";
  const available = useMemo(() => otherData.filter(row => row.data && !row.error && (!data || row.data.unit === data.unit)), [otherData, data]);
  const plotData = data ?? available[0]?.data ?? null;
  const unit = plotData?.unit ?? indicators.find(i => i.id === indicator)?.unit ?? "";
  const times = useMemo(() => [...new Set([...(data?.time ?? []), ...available.flatMap(row => row.data?.time ?? [])])].sort((a, b) => Number(a) - Number(b)), [data, available]);
  const lines = useMemo(() => [{ code: country, data: primaryFailed ? null : data }, ...available.map(row => ({ code: row.code, data: row.data }))].map(row => { const lookup = new Map(row.data?.time.map((t, i) => [t, row.data!.values[i]]) ?? []); return { ...row, values: times.map(t => lookup.get(t) ?? null) }; }), [country, primaryFailed, data, available, times]);
  const usable = lines.filter(line => line.data && line.values.some(v => v != null));
  const baseIndex = times.findIndex((_, i) => usable.length > 0 && usable.every(line => line.values[i] != null && line.values[i]! > 0));
  const canIndex = unit !== "%" && unit !== "‰" && baseIndex >= 0;
  const indexed = index && canIndex && !primaryLoading && !othersLoading;
  const transformed = useMemo(() => lines.map(line => ({ ...line, values: indexed ? line.values.map(v => v == null ? null : v / line.values[baseIndex]! * 100) : line.values })), [lines, indexed, baseIndex]);
  const values = transformed[0].values;
  const additionalSeries = useMemo(() => transformed.slice(1).map((line, i) => ({ code: line.code, name: name(line.code), values: line.values, color: ["#d28a21", "#b660cc", "#13a0a0", "#dc6173"][i % 4] })), [transformed, countries]);
  let last = -1; lines[0].values.forEach((v, i) => { if (v != null) last = i; });
  const selectedIndex = selectedPeriod ? times.indexOf(selectedPeriod) : last;
  const exportSeries = () => exportMacro(`GGIP-趋势-${indicator}`, [["地区", "代码", "报告期", "指标", "原始值", "单位", "来源", "状态", "口径"], ...[{ code: country, data, error: error || (data?.status === "failed" ? data.note : "") }, ...otherData].flatMap(row => times.map(t => { const pos = row.data?.time.indexOf(t) ?? -1; const v = pos >= 0 ? row.data?.values[pos] ?? null : null; return [name(row.code), row.code, t, row.data?.label ?? indicator, v, row.data?.unit ?? unit, row.data?.source ?? "World Bank WDI", row.error ? "failed" : v == null ? "missing" : "ok", row.error || row.data?.note || "缺失数据，不按零补齐"]; }))]);
  return <section className="panel">
    <div className="panel-head"><div className="panel-title"><ChartSpline size="1.2em" />{compact ? "长期趋势" : "历史序列"}</div><span className="hint">{plotData?.source ?? "World Bank WDI"} · 年度</span></div>
    <div className="chart-wrap"><div style={{ display: "flex", gap: ".5em", flexWrap: "wrap", marginBottom: ".8em" }}>
      <select className="select" aria-label={compact ? "概览趋势指标" : "趋势指标"} value={indicator} onChange={e => { setIndex(false); setIndicator(e.target.value); }}>{indicators.map(i => <option key={i.id} value={i.id}>{i.label}</option>)}</select>
      {!compact && <><select className="select" aria-label="趋势起始年份" value={start} onChange={e => setStart(e.target.value)}>{[1980, 1990, 2000, 2010, 2015, 2020].map(y => <option key={y}>{y}</option>)}</select><button className={`btn ${indexed ? "active" : ""}`} disabled={!canIndex || primaryLoading || othersLoading} title="所有有数据地区在同一正值报告期归一化" onClick={() => setIndex(!index)}>共同基期 = 100</button><button className="btn" disabled={!plotData || primaryLoading || othersLoading} onClick={exportSeries}>导出全部地区</button></>}
    </div>
    {allowCompare && <div className="compare-controls" aria-label="趋势地区对比">
      <span className="hint">当前：{name(country)} · 最多同时 5 个地区</span>
      <select className="select" aria-label="加入对比地区" value="" disabled={codes.split(",").filter(Boolean).length >= 4} onChange={e => { if (e.target.value) setComparisonCodes(previous => [...new Set([...previous.filter(code => code !== country), e.target.value])].slice(0, 4)); }}><option value="">＋ 加入国家 / 地区</option>{candidateCountries.filter(c => c.code !== country && !codes.split(",").includes(c.code)).map(c => <option value={c.code} key={c.code}>{c.name}</option>)}</select>
      {codes.split(",").filter(Boolean).map(code => <button className="btn" key={code} aria-label={`移除${name(code)}`} onClick={() => setComparisonCodes(previous => previous.filter(item => item !== code))}><Flag country={countries.find(c => c.code === code) ?? { code, name: code, flag: null, lon: null, lat: null }} />{name(code)} <X size="1em" /></button>)}
      {!!codes && <button className="btn" onClick={() => setComparisonCodes([])}>清空对比</button>}
    </div>}
    {primaryLoading && <div role="status" className="macro-message">正在加载当前地区…</div>}
    {othersLoading && <div role="status" className="macro-message">正在加载对比地区…</div>}
    {primaryFailed && <div role="alert">{name(country)}：{error || data?.note}</div>}
    {otherData.filter(row => row.error || (row.data && row.data.unit !== unit)).map(row => <div key={row.code} role="alert">{name(row.code)}：{row.error || "单位不一致，未加入曲线"}</div>)}
    {!plotData ? <div className="macro-message">{primaryFailed ? "暂无可用历史序列" : "正在加载历史序列…"}</div> : <>
      <div className="chart-value"><strong>{selectedIndex < 0 ? selectedPeriod ? "所选期不在当前范围" : "暂无可用数据" : formatMetric(lines[0].values[selectedIndex], unit)}</strong><span>{name(country)} · {selectedIndex >= 0 ? `${times[selectedIndex]} · ${unit}` : unit}</span></div>
      <MacroTrendChart key={`${country}-${indicator}-${start}-${indexed}-${codes}`} values={values} times={times} large={!compact} label={`${plotData.label}${indexed ? " · 共同基期指数" : ""}`} primaryName={name(country)} additionalSeries={additionalSeries} unit={indexed ? "指数" : unit} source={plotData.source} selectedPeriod={selectedPeriod} onSelectPeriod={onSelectPeriod} />
      <div className="panel-footer">{indexed ? `所有有观测地区共同基期：${times[baseIndex]} = 100` : "同一指标按报告年对齐；悬停同时显示各地区读数，缺失期断线"} · {plotData.note}</div>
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
  return <div className="lower" style={{ gridTemplateColumns: "1fr 1fr" }}>
    <section className="panel"><div className="panel-head"><div className="panel-title"><Ship size="1.2em" />全球港口节点</div><span className="hint">PortWatch · 参考目录</span></div>
      <div className="attention">{context.portError ? <p className="macro-error">港口目录暂不可用。</p> : !context.ports ? <p className="macro-message">正在加载港口节点…</p> : context.ports.slice(0, 4).map(p => <button className="region" key={p.id} onClick={() => onLocate(p.lon, p.lat)}><Ship size="1.15em" /><span className="region-body">{p.name}<small style={{ display: "block", color: "var(--muted)" }}>{p.country}</small></span><span>定位</span><ArrowUpRight size="1em" /></button>)}</div>
      <div className="panel-footer">目录原始活动字段未声明统计期，仅提供地点定位；官方 TEU 指标在上方独立显示。</div>
    </section>
    <section className="panel"><div className="panel-head"><div className="panel-title"><Activity size="1.2em" />全球事件背景</div><span className="hint">USGS · 近 24 小时 · M4+</span></div>
      <div className="attention">{context.quakeError ? <p className="macro-error">地震事件暂不可用。</p> : !context.quakes ? <p className="macro-message">正在加载地震事件…</p> : context.quakes.length === 0 ? <p className="macro-message">本次查询没有符合条件的事件。</p> : context.quakes.slice(0, 4).map(q => <button className="region" key={q.id} onClick={() => onLocate(q.lon, q.lat)}><Activity size="1.1em" /><span className="region-body">{q.title}<small style={{ display: "block", color: "var(--muted)" }}>{q.time ? new Date(q.time).toLocaleString("zh-CN") : "时间未提供"}</small></span><ArrowUpRight size="1em" /></button>)}</div>
      <div className="panel-footer">全球背景 · 点击定位；不将这些事件全部归属当前所选国家。</div>
    </section>
  </div>;
}

export function WatchView({ countries, onLocate }: { countries: MacroCountry[]; onLocate: (lon: number, lat: number, zoom?: number) => void }) {
  const codes = useMacroStore(s => s.watch), current = useMacroStore(s => s.country), toggle = useMacroStore(s => s.toggleWatch);
  const open = (c: MacroCountry) => { useMacroStore.getState().setCountry(c.code); useMacroStore.getState().setPage("region"); };
  return <><div className="context"><div><h2>我的关注</h2><p>关注列表保存在本地，可随时打开真实地区画像。</p></div><button className="btn primary" onClick={() => toggle(current)}><Bookmark size="1em" />{codes.includes(current) ? "取消当前关注" : "关注当前地区"}</button></div>
    {!codes.length && <div className="macro-message">尚未添加关注地区。选择地区后点击「关注当前地区」。</div>}
    <div className="macro-watch">{codes.map(code => { const c = countries.find(c => c.code === code); if (!c) return null; return <section key={code} className="panel watch-card"><h3><Flag country={c} />{c.name}<button className="btn icon-only" style={{ marginLeft: "auto" }} aria-label={`取消关注${c.name}`} onClick={() => toggle(code)}><X size="1em" /></button></h3><p>经济、运输与能源指标 · 独立报告期</p><button className="btn" onClick={() => open(c)}>打开画像 <ArrowUpRight size="1em" /></button><button className="btn" style={{ marginLeft: ".5em" }} disabled={c.lon == null || c.lat == null} title={c.lon == null || c.lat == null ? "信源未提供定位坐标" : "定位到信源提供的首都/参考坐标"} onClick={() => { if (c.lon != null && c.lat != null) onLocate(c.lon, c.lat, code === "WLD" ? 1 : 4); }}>定位地图</button></section>; })}</div>
  </>;
}
