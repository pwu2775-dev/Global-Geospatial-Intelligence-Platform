import { useEffect, useState } from "react";
import { fetchHdiCatalog, fetchHdiSnapshot, fetchHdiSeries, fetchHdiCompare, type DevelopmentIndicator, type HdiCatalogResponse } from "../../api/hdi";
import { fetchLivelihoodCatalog, fetchLivelihoodSnapshot, fetchLivelihoodSeries, fetchLivelihoodCompare, type LivelihoodIndicator } from "../../api/livelihood";
import type { MacroCountry } from "../../api/macro";
import { MacroTrendChart, MacroCompareChart, type MacroCompareChartProps } from "./MacroCharts";
import { developmentValue, safeSourceUrl } from "./HdiCard";
import { exportMacro } from "./macroUi";
import { livelihoodExportRows, type ExportPoint, type ExportSeries, type ExportComparison } from "./livelihoodExport";
import "./livelihoodWorkspace.css";
type Group = "undp" | "wdi" | "wgi";
type Indicator = DevelopmentIndicator | LivelihoodIndicator;
type Point = ExportPoint;
type Series = ExportSeries;
type Comparison = ExportComparison & {rows: (MacroCompareChartProps['rows'][number] & ExportComparison['rows'][number])[]};
type Result = {key: string; pending: boolean; point?: Point; comparison?: Comparison; errors: string[]};
type History = {key: string; pending: boolean; raw?: Series; displayed?: Series; error?: string};
export interface LivelihoodWorkspaceProps {country: string; countries: string[]; candidateCountries: MacroCountry[]; year: string; refreshKey: number; onSelectCountry?: (code: string) => void}
const interval = (lo?: number | null, hi?: number | null) => lo == null || hi == null ? "区间不可用" : `${developmentValue(lo, "标准化估计")} – ${developmentValue(hi, "标准化估计")}`;
function observedRange(series?: Series): Series | undefined {
  if (!series) return;
  const indices = series.values.flatMap((v,i) => v != null && Number.isFinite(v) ? [i] : []);
  if (!indices.length) return {...series,time:[],values:[],lower:[],upper:[]};
  const start=indices[0], end=indices[indices.length-1]+1;
  return {...series,time:series.time.slice(start,end),values:series.values.slice(start,end),lower:series.lower?.slice(start,end),upper:series.upper?.slice(start,end)};
}
export default function LivelihoodWorkspace({country, countries, candidateCountries, year, refreshKey, onSelectCountry}: LivelihoodWorkspaceProps) {
  const [group, setGroup] = useState<Group>("undp");
  const [catalog, setCatalog] = useState<{group: Group; indicators: Indicator[]; dataset?: HdiCatalogResponse['dataset']; error?: string} | null>(null);
  const [selection, setSelection] = useState("");
  const [period, setPeriod] = useState(year);
  const [comparisonCountries, setComparisonCountries] = useState(countries.slice(0,5));
  const [result, setResult] = useState<Result>({key:"",pending:true,errors:[]});
  const [history, setHistory] = useState<History>({key:"",pending:true});
  useEffect(() => setPeriod(year), [year]);
  useEffect(() => setComparisonCountries(countries.slice(0,5)), [countries.join(",")]);
  useEffect(() => {
    const controller = new AbortController(); setCatalog(null); setSelection("");
    (group === "undp" ? fetchHdiCatalog(controller.signal) : fetchLivelihoodCatalog(controller.signal)).then(d => {
      if (controller.signal.aborted) return;
      if ('error' in d && d.error) throw new Error(d.error);
      setCatalog({group, indicators: group === "undp" ? d.indicators : (d.indicators as LivelihoodIndicator[]).filter(i => i.family === group), dataset: 'dataset' in d ? d.dataset : undefined});
    }).catch(e => { if (!controller.signal.aborted) setCatalog({group,indicators:[],error:e?.message ?? "指标目录不可用"}); });
    return () => controller.abort();
  }, [group, refreshKey]);
  const activeCatalog = catalog?.group === group ? catalog : null;
  const meta = activeCatalog?.indicators.find(i => i.id === selection) ?? activeCatalog?.indicators[0];
  const indicator = meta?.id;
  const key = [group, indicator, country, period, comparisonCountries.join(","), refreshKey].join("|");
  const historyKey = [group,indicator,country,refreshKey].join("|");
  useEffect(() => {
    const controller = new AbortController(); setHistory({key:historyKey,pending:true});
    if (!indicator || !meta) return () => controller.abort();
    const load = group === "undp" ? fetchHdiSeries(country,indicator,(meta as DevelopmentIndicator).minYear ?? 1990,(meta as DevelopmentIndicator).maxYear ?? undefined,controller.signal) : fetchLivelihoodSeries(country,indicator,controller.signal);
    load.then(raw => {
      if(controller.signal.aborted) return;
      if('error' in raw && raw.error) throw new Error(String(raw.error));
      setHistory({key:historyKey,pending:false,raw,displayed:raw.status === 'failed' ? undefined : observedRange(raw),error:raw.status === 'failed' ? '历史序列：来源请求失败' : undefined});
    }).catch(e=>{if(!controller.signal.aborted)setHistory({key:historyKey,pending:false,error:`历史序列：${e?.message ?? '请求失败'}`});});
    return () => controller.abort();
  }, [historyKey,activeCatalog]);
  useEffect(() => {
    const controller = new AbortController(); setResult({key,pending:true,errors:[]});
    if (!indicator || !meta) return () => controller.abort();
    const compareValid = comparisonCountries.length >= 2 && comparisonCountries.length <= 5;
    const loadPoint = group === "undp" ? fetchHdiSnapshot(country,period,controller.signal,indicator) : fetchLivelihoodSnapshot(country,period,group,controller.signal).then(d => d.metrics[indicator]);
    const loadCompare = !compareValid ? Promise.resolve(undefined) : group === "undp" ? fetchHdiCompare(comparisonCountries,indicator,period,controller.signal).then(d => ({...d,rows:d.items.map(r => ({code:r.iso3,name:r.country,flag:candidateCountries.find(c=>c.code===r.iso3)?.flag ?? null,value:r.value,period:d.period,status:r.status}))})) : fetchLivelihoodCompare(comparisonCountries,indicator,period,controller.signal);
    Promise.allSettled([loadPoint, loadCompare]).then(([a,c]) => {
      if (controller.signal.aborted) return;
      const errors: string[] = [];
      const extract = <T,>(r: PromiseSettledResult<T>, label: string): T | undefined => { if(r.status === "rejected") {errors.push(`${label}：${r.reason?.message ?? "请求失败"}`);return;} const value=r.value as T & {error?:string;status?:string}; if(value?.error) {errors.push(`${label}：${value.error}`);return;} if(value?.status === "failed") errors.push(`${label}：来源请求失败`); return value; };
      setResult({key,pending:false,point:extract(a,"当前观测"),comparison:extract(c,"同期比较"),errors});
    });
    return () => controller.abort();
  }, [key, activeCatalog]);
  const current = result.key === key ? result : {key,pending:true,errors:[]} as Result;
  const currentHistory = history.key === historyKey ? history : {key:historyKey,pending:true} as History;
  const point = current.point, series = currentHistory.displayed, comparison = current.comparison;
  const pending = current.pending || currentHistory.pending;
  const method = safeSourceUrl(point?.method_url ?? point?.source_url ?? (meta && 'method_url' in meta ? meta.method_url : group === 'undp' ? 'https://hdr.undp.org/data-center/documentation-and-downloads' : undefined));
  const validYears = series?.time.filter((_,i) => series.values[i] != null) ?? [];
  const choices = Array.from(new Set([period === "latest" ? "" : period, ...validYears])).filter(Boolean).sort().reverse();
  const exportData = () => { if (!meta || pending) return; exportMacro(`GGIP-${group}-${indicator}-${country}`, livelihoodExportRows({country,indicator:meta.id,label:meta.label,unit:meta.unit,requestedPeriod:period,version:activeCatalog?.dataset?.version,dataset_id:activeCatalog?.dataset?.id,methodUrl:method,source_code:'source_code' in meta ? meta.source_code : undefined,source_id:'source_id' in meta ? meta.source_id : undefined,point,series:currentHistory.raw,comparison})); };
  return <section className="livelihood-workspace" aria-label="民生与权利治理研究"><div className="livelihood-groups" role="tablist" aria-label="民生指标分组">{([["undp","UNDP 发展"],["wdi","生活条件"],["wgi","权利与治理"]] as [Group,string][]).map(([id,label]) => <button key={id} className="btn" role="tab" aria-selected={group===id} onClick={()=>setGroup(id)}>{label}</button>)}</div>
    <div className="livelihood-controls"><label>指标 <select value={indicator ?? ""} onChange={e=>setSelection(e.target.value)} disabled={!meta}>{activeCatalog?.indicators.map(i=><option key={i.id} value={i.id}>{i.label}</option>)}</select></label><label>观测年份 <select value={period} onChange={e=>setPeriod(e.target.value)}><option value="latest">最新有效 / 比较取共同年份</option>{choices.map(y=><option key={y}>{y}</option>)}</select></label><button className="btn" disabled={pending || (!point && !currentHistory.raw && !comparison)} onClick={exportData}>导出原始 CSV</button></div>
    {activeCatalog?.error && <p className="macro-message" role="alert">{activeCatalog.error}</p>}
    {current.pending && !activeCatalog?.error && <p className="macro-message" role="status">正在读取所选指标…</p>}{currentHistory.pending && meta && <p className="macro-message" role="status">正在读取历史序列…</p>}{currentHistory.error && <p className="macro-message" role="alert">{currentHistory.error}</p>}{current.errors.map(e=><p className="macro-message" role="alert" key={e}>{e}</p>)}
    {meta && <div className="panel"><div className="panel-head">{meta.label}<span className="hint">{meta.unit}</span></div><div className="livelihood-summary"><strong>{current.pending ? "读取中" : developmentValue(point?.value,meta.unit)}</strong><span>{candidateCountries.find(c=>c.code===country)?.name ?? country} · 观测期 {point?.period ?? "—"} · {current.pending ? "等待来源" : (point?.status === "failed" || current.errors.some(e=>e.startsWith("当前观测："))) ? "来源请求失败" : point?.value == null ? "来源缺失" : "有效观测"}</span></div>
    <div className="panel-footer">来源：{point?.source ?? series?.source ?? (group==='undp'?'UNDP HDR': 'source' in meta ? meta.source : '—')} · {activeCatalog?.dataset?.version ?? "在线数据；来源未提供固定发布版本"} · 历史有效观测 {validYears.length ? `${validYears[0]} – ${validYears[validYears.length-1]}` : "暂无"}{method && <> · <a href={method} target="_blank" rel="noopener noreferrer">来源与方法 ↗</a></>}{'description' in meta && <p>{meta.description}</p>}{point?.source_last_updated && <p>来源更新：{point.source_last_updated} · 获取时间：{point.source_checked_at ?? '—'}</p>}{point?.note && <p>{point.note}</p>}{group==='undp' && <p>HDI 衡量健康、教育与生活水平；IHDI 调整不平等，不是完整人权或自由评分。</p>}{group==='wgi' && <p>标准化模型估计通常约 −2.5 至 +2.5，没有硬性边界。90% 区间反映估计不确定性；重叠区间不支持明确排名。不是完整人权指数。</p>}{group==='wgi' && point && <p>当前观测 90% 区间：{interval(point.lower,point.upper)} · {point.uncertainty_status ?? '区间状态未知'}</p>}</div></div>}
    {series && meta && <MacroTrendChart large times={series.time} values={series.values} label={meta.label} unit={series.unit} source={series.source ?? '—'} selectedPeriod={period==='latest'?null:period} onSelectPeriod={setPeriod} />}
    {group==='wgi' && series && <details className="panel"><summary className="panel-head">历史估计与 90% 区间</summary><div className="livelihood-table"><table><thead><tr><th>年份</th><th>估计</th><th>90% 区间</th></tr></thead><tbody>{series.time.map((t,i)=><tr key={t}><td>{t}</td><td>{developmentValue(series.values[i],series.unit)}</td><td>{interval(series.lower?.[i],series.upper?.[i])}</td></tr>).reverse()}</tbody></table></div></details>}
    <div className="panel"><div className="panel-head">同期国家比较<span className="hint">2–5 个经济体</span></div><div className="livelihood-country-select">{comparisonCountries.map(code=><button className="btn" key={code} aria-label={`移除民生比较${candidateCountries.find(c=>c.code===code)?.name ?? code}`} onClick={()=>setComparisonCountries(prev=>prev.filter(c=>c!==code))}>{candidateCountries.find(c=>c.code===code)?.name ?? code} ×</button>)}<select aria-label="加入民生比较地区" value="" disabled={comparisonCountries.length>=5} onChange={e=>{if(e.target.value)setComparisonCountries(prev=>[...new Set([...prev,e.target.value])].slice(0,5));}}><option value="">＋ 加入国家 / 地区</option>{candidateCountries.filter(c=>!comparisonCountries.includes(c.code)).map(c=><option key={c.code} value={c.code}>{c.name}</option>)}</select></div>{comparisonCountries.length<2 && <p className="macro-message">选择至少两个国家以比较共同报告期。</p>}{comparison && meta && <><MacroCompareChart rows={comparison.rows} period={comparison.period} label={meta.label} unit={meta.unit} source={comparison.source ?? '—'} onSelectCountry={onSelectCountry}/><p className="panel-footer">{comparison.note ?? "最新比较只使用所选经济体共同有效的同一年；无共同年份时保留缺失。"}</p>{group==='wgi' && <div className="livelihood-table"><table><thead><tr><th>经济体</th><th>共同年份</th><th>90% 区间</th><th>状态</th></tr></thead><tbody>{comparison.rows.map(r=><tr key={r.code}><td>{r.name}</td><td>{comparison.period ?? '—'}</td><td>{interval(r.lower,r.upper)}</td><td>{r.uncertainty_status ?? r.status}</td></tr>)}</tbody></table></div>}</>}</div>
    <p className="panel-footer">缺失、请求失败与零值分别保留；全球仅显示来源已发布汇总，不计算国家平均或自造人权总分。</p>
  </section>;
}
