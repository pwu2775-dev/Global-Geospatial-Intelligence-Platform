import { fill, useCatalog, useCatalog as usePanelCatalog, textOf } from "../../i18n/catalog";
import { LIVELIHOOD_WORKSPACE_TEXT } from "../../i18n/catalogs/livelihoodWorkspaceUi";
import { P6B_POWER_MACRO_TEXT } from "../../i18n/catalogs/p6bPowerMacro";
import { currentLanguage } from "../../i18n/store";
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
const at = (id: string) => textOf(currentLanguage(), P6B_POWER_MACRO_TEXT[id], "p6bPowerMacro", id);
const interval = (lo?: number | null, hi?: number | null) => lo == null || hi == null ? at("intervalUnavailable") : `${developmentValue(lo, at("standardizedEstimate"))} – ${developmentValue(hi, at("standardizedEstimate"))}`;
function observedRange(series?: Series): Series | undefined {
  if (!series) return;
  const indices = series.values.flatMap((v,i) => v != null && Number.isFinite(v) ? [i] : []);
  if (!indices.length) return {...series,time:[],values:[],lower:[],upper:[]};
  const start=indices[0], end=indices[indices.length-1]+1;
  return {...series,time:series.time.slice(start,end),values:series.values.slice(start,end),lower:series.lower?.slice(start,end),upper:series.upper?.slice(start,end)};
}
export default function LivelihoodWorkspace({country, countries, candidateCountries, year, refreshKey, onSelectCountry}: LivelihoodWorkspaceProps) {
  const tx = usePanelCatalog(LIVELIHOOD_WORKSPACE_TEXT, "livelihoodWorkspaceUi");
  const tp = useCatalog(P6B_POWER_MACRO_TEXT, "p6bPowerMacro");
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
    }).catch(e => { if (!controller.signal.aborted) setCatalog({group,indicators:[],error:e?.message ?? at("catalogUnavailable")}); });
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
      setHistory({key:historyKey,pending:false,raw,displayed:raw.status === 'failed' ? undefined : observedRange(raw),error:raw.status === 'failed' ? at("historicalSourceFailed") : undefined});
    }).catch(e=>{if(!controller.signal.aborted)setHistory({key:historyKey,pending:false,error:fill(at("historicalSeriesError"), { error: String(e?.message ?? at("requestFailed")) })});});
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
      const extract = <T,>(r: PromiseSettledResult<T>, label: string): T | undefined => { if(r.status === "rejected") {errors.push(fill(at("labeledError"), { label, error: String(r.reason?.message ?? at("requestFailed")) }));return;} const value=r.value as T & {error?:string;status?:string}; if(value?.error) {errors.push(fill(at("labeledError"), { label, error: value.error }));return;} if(value?.status === "failed") errors.push(fill(at("labeledSourceFailed"), { label })); return value; };
      setResult({key,pending:false,point:extract(a,at("currentObservation")),comparison:extract(c,at("samePeriodComparison")),errors});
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
  return <section className="livelihood-workspace" aria-label={tx("civilianGovernanceResearch")}><div className="livelihood-groups" role="tablist" aria-label={tx("civilianIndicatorsGroup")}>{([["undp","groupUndp"],["wdi","groupWdi"],["wgi","groupWgi"]] as [Group,string][]).map(([id,label]) => <button key={id} className="btn" role="tab" aria-selected={group===id} onClick={()=>setGroup(id)}>{tp(label)}</button>)}</div>
    <div className="livelihood-controls"><label>{tx("indicator") + " "} <select value={indicator ?? ""} onChange={e=>setSelection(e.target.value)} disabled={!meta}>{activeCatalog?.indicators.map(i=><option key={i.id} value={i.id}>{i.label}</option>)}</select></label><label>{tx("observationYear") + " "} <select value={period} onChange={e=>setPeriod(e.target.value)}><option value="latest">{tx("latestEffectiveComparison")}</option>{choices.map(y=><option key={y}>{y}</option>)}</select></label><button className="btn" disabled={pending || (!point && !currentHistory.raw && !comparison)} onClick={exportData}>{tx("exportOriginalCsv")}</button></div>
    {activeCatalog?.error && <p className="macro-message" role="alert">{activeCatalog.error}</p>}
    {current.pending && !activeCatalog?.error && <p className="macro-message" role="status">{tx("loadingSelectedIndicators")}</p>}{currentHistory.pending && meta && <p className="macro-message" role="status">{tx("loadingHistoricalSeries")}</p>}{currentHistory.error && <p className="macro-message" role="alert">{currentHistory.error}</p>}{current.errors.map(e=><p className="macro-message" role="alert" key={e}>{e}</p>)}
    {meta && <div className="panel"><div className="panel-head">{meta.label}<span className="hint">{meta.unit}</span></div><div className="livelihood-summary"><strong>{current.pending ? tx("readingStatus") : developmentValue(point?.value,meta.unit)}</strong><span>{candidateCountries.find(c=>c.code===country)?.name ?? country} {" " + tx("observationPeriod") + " "} {point?.period ?? "—"} · {current.pending ? tx("waitingForSource") : (point?.status === "failed" || current.errors.some(e=>e.startsWith(at("currentObservation")))) ? tx("sourceRequestFailed") : point?.value == null ? tx("sourceMissing") : tx("validObservation")}</span></div>
    <div className="panel-footer">{tx("message")}{point?.source ?? series?.source ?? (group==='undp'?tx("undpHdr"): 'source' in meta ? meta.source : '—')} · {activeCatalog?.dataset?.version ?? tx("onlineDataSourceNotProvided")} {" " + tx("historicalValidObservation") + " "} {validYears.length ? `${validYears[0]} – ${validYears[validYears.length-1]}` : tp("noDataYet")}{method && <> · <a href={method} target="_blank" rel="noopener noreferrer">{tx("sourceAndMethod")}</a></>}{'description' in meta && <p>{meta.description}</p>}{point?.source_last_updated && <p>{tx("sourceUpdate")}{point.source_last_updated} {" " + tx("acquisitionTime")}{point.source_checked_at ?? '—'}</p>}{point?.note && <p>{point.note}</p>}{group==='undp' && <p>{tx("hdiIhdiExplanation")}</p>}{group==='wgi' && <p>{tx("standardizedModelEstimateExplanation")}</p>}{group==='wgi' && point && <p>{tx("currentObservationInterval")}{interval(point.lower,point.upper)} · {point.uncertainty_status ?? tx("intervalStatusUnknown")}</p>}</div></div>}
    {series && meta && <MacroTrendChart large times={series.time} values={series.values} label={meta.label} unit={series.unit} source={series.source ?? '—'} selectedPeriod={period==='latest'?null:period} onSelectPeriod={setPeriod} />}
    {group==='wgi' && series && <details className="panel"><summary className="panel-head">{tx("historicalEstimateAndInterval")}</summary><div className="livelihood-table"><table><thead><tr><th>{tx("year")}</th><th>{tx("estimate")}</th><th>{tx("interval")}</th></tr></thead><tbody>{series.time.map((t,i)=><tr key={t}><td>{t}</td><td>{developmentValue(series.values[i],series.unit)}</td><td>{interval(series.lower?.[i],series.upper?.[i])}</td></tr>).reverse()}</tbody></table></div></details>}
    <div className="panel"><div className="panel-head">{tx("contemporaryCountryComparison")}<span className="hint">{tx("twoToFiveEconomies")}</span></div><div className="livelihood-country-select">{comparisonCountries.map(code=><button className="btn" key={code} aria-label={tx("removeLivelihoodComparison", { v1: String(candidateCountries.find(c=>c.code===code)?.name ?? code) })} onClick={()=>setComparisonCountries(prev=>prev.filter(c=>c!==code))}>{candidateCountries.find(c=>c.code===code)?.name ?? code} ×</button>)}<select aria-label={tx("addLivelihoodComparisonRegion")} value="" disabled={comparisonCountries.length>=5} onChange={e=>{if(e.target.value)setComparisonCountries(prev=>[...new Set([...prev,e.target.value])].slice(0,5));}}><option value="">{tx("addCountryOrRegion")}</option>{candidateCountries.filter(c=>!comparisonCountries.includes(c.code)).map(c=><option key={c.code} value={c.code}>{c.name}</option>)}</select></div>{comparisonCountries.length<2 && <p className="macro-message">{tx("selectAtLeastTwoCountriesForComparison")}</p>}{comparison && meta && <><MacroCompareChart rows={comparison.rows} period={comparison.period} label={meta.label} unit={meta.unit} source={comparison.source ?? '—'} onSelectCountry={onSelectCountry}/><p className="panel-footer">{comparison.note ?? tx("latestComparisonUsesOnlyCommonYear")}</p>{group==='wgi' && <div className="livelihood-table"><table><thead><tr><th>{tx("economy")}</th><th>{tx("commonYear")}</th><th>{tx("interval")}</th><th>{tx("status")}</th></tr></thead><tbody>{comparison.rows.map(r=><tr key={r.code}><td>{r.name}</td><td>{comparison.period ?? '—'}</td><td>{interval(r.lower,r.upper)}</td><td>{r.uncertainty_status ?? r.status}</td></tr>)}</tbody></table></div>}</>}</div>
    <p className="panel-footer">{tx("missingValues")}</p>
  </section>;
}
