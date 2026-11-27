import { useCatalog } from "../../i18n/catalog";
import { formatNumber, useI18n } from "../../i18n";
import { countryName as countryNameById } from "../../i18n/catalogs/countryNames";
import { regionName } from "../../i18n/regionNames";
import { PRODUCTION_INDICATOR_TEXT } from "../../i18n/catalogs/productionIndicators";
import { THEMATIC_CONTROLS_TEXT } from "../../i18n/catalogs/thematicControlsUi";
import { useEffect, useMemo, useState } from 'react';
import apiClient from '../../api/client';
import { useThematicStore, type ThematicDomain, type ThematicRow } from '../../store/thematicStore';
import { MacroCompareChart, MacroTrendChart } from '../Macro/MacroCharts';
import type { MacroSeries } from '../../api/macro';
import { CLIMATE_THEME_CSS } from '../Climate/charts/common';
import './forex.css';
import { useEngineStore } from '../../store/engineStore';
const ECONOMIC = ["gdp", "gdp_per_capita", "growth", "population", "air_passengers", "container_teu"];
export default function ThematicControls({ domain, indicator, country, year, onCountry, onYear }: {
  domain: ThematicDomain; indicator?: string; country?: string; year?: string;
  onCountry?: (code: string) => void; onYear?: (year: string) => void;
}) {
  const tx = useCatalog(THEMATIC_CONTROLS_TEXT, "thematicControlsUi");
  const { language } = useI18n();
  const countryName = (row: Pick<ThematicRow, "code" | "iso2" | "flag" | "name">) =>
    row.code === "WLD" ? tx("world")
      : countryNameById(row.code, language) ?? regionName(row.iso2 ?? row.flag, language, row.name);
  const number = (value: number) => formatNumber(value, language);
  const state = useThematicStore(), selection = state[domain];
  const engine = useEngineStore(s => s.engine);
  const [history, setHistory] = useState<MacroSeries | null>(null);
  const [historyError, setHistoryError] = useState(false);
  const active = state.active === domain;
  useEffect(() => { if (indicator) state.select(domain, { indicator }); }, [domain, indicator]);
  useEffect(() => { if (country) state.select(domain, { country }); }, [domain, country]);
  useEffect(() => { if (year && year !== 'latest') state.select(domain, { year }); }, [domain, year]);
  useEffect(() => { if (active && year === 'latest') onYear?.(selection.year); }, [active, year, selection.year]);
  useEffect(() => { if (active && onCountry && selection.country !== country) onCountry(selection.country); }, [selection.country, active]);
  const data = active && state.data?.domain === domain && state.data.indicator === selection.indicator && state.data.year === selection.year ? state.data : null;
  useEffect(() => {
    if (domain !== 'economy' || !active) return;
    const c = new AbortController(); setHistory(null); setHistoryError(false);
    apiClient.get<MacroSeries>('/macro/series', { signal: c.signal, params: { country: selection.country, indicator: selection.indicator, start: 2000, end: new Date().getFullYear() } })
      .then(r => { if (!c.signal.aborted) setHistory(r.data); }).catch(() => { if (!c.signal.aborted) setHistoryError(true); });
    return () => c.abort();
  }, [active, domain, selection.country, selection.indicator]);
  const compareRows = useMemo(() => data?.rows.filter(r => selection.comparison.includes(r.code)) ?? [], [data, selection.comparison]);
  const times = useMemo(() => history?.time ?? [], [history]);
  const values = useMemo(() => history?.values ?? [], [history]);
  const activeMetric = data?.domain === "production" ? PRODUCTION_INDICATOR_TEXT[data.indicator] : undefined;
  const metricLabel = activeMetric?.label[language] ?? (data && THEMATIC_CONTROLS_TEXT[data.indicator] ? tx(data.indicator) : data?.label);
  const metricUnit = activeMetric?.unit[language] ?? data?.unit ?? "";
  const selected = data?.rows.find((row) => row.code === selection.country);
  return <section className="fx-root cl-root" aria-label={tx("mapSync", { v1: tx(domain) })}>
    <style>{CLIMATE_THEME_CSS}</style><strong>{tx("nationalThemeMap")}</strong>
    <p><button aria-pressed={active} onClick={() => {
      useThematicStore.setState({ active: active ? null : domain, data: null, error: '' });
      if (!active && onYear) onYear(selection.year);
    }}>{active ? tx("closeThemeMap") : tx("showThemeMap")}</button></p>
    {domain === 'economy' && <label>{tx("indicator") + " "} <select aria-label={tx("economicMapIndicator")} value={selection.indicator} onChange={e => state.select(domain, { indicator: e.target.value })}>{ECONOMIC.map(id => <option key={id} value={id}>{tx(id)}</option>)}</select></label>}
    <label>{tx("reportYear")}  <select aria-label={tx("mapYear", { v1: language === "zh-CN" ? domain : tx(domain) })} value={selection.year} onChange={e => { state.select(domain, { year: e.target.value }); onYear?.(e.target.value); }}>{Array.from({ length: new Date().getFullYear() - 1959 }, (_, i) => String(new Date().getFullYear() - i)).map(y => <option key={y}>{y}</option>)}</select></label>
    {active && <>
      {engine === 'cesium' && <p role="status">{tx("nationalThemeMapDisplay")}</p>}
      <p><label>{tx("presentationMethod") + " "} <select value={state.mode} onChange={e => useThematicStore.setState({ mode: e.target.value as 'fill' | 'circles' })}><option value="fill">{tx("nationalGradingColor")}</option><option value="circles">{tx("proportionalCircle")}</option></select></label></p>
      <p>{tx("countrySelection")}</p>
      {state.loading && <p role="status">{tx("globalData")}</p>}{state.error && <p role="alert">{state.error}</p>}
      {data && <>
        <p>{metricLabel} · {data.year} · {metricUnit}<br />{number(data.rows.filter(r => r.value != null).length)} / {number(data.rows.length)} {" " + tx("economiesWithData") + " "} {data.source_updated ?? tx("unknown")}</p>
        <label>{tx("selectCountry") + " "} <select value={selection.country} onChange={e => { state.select(domain, { country: e.target.value }); onCountry?.(e.target.value); }}>{data.rows.map(r => <option key={r.code} value={r.code}>{countryName(r)}</option>)}</select></label>
        <p>{selected ? countryName(selected) : selection.country}：{selected?.value == null ? tx("missing") : number(selected.value)} {metricUnit}</p>
        <div>{selection.comparison.map(code => <button key={code} onClick={() => state.select(domain, { comparison: selection.comparison.filter(c => c !== code) })}>{countryName(data.rows.find(r => r.code === code) ?? { code, name: code, flag: null })} ×</button>)}<select aria-label={tx("mapAddCompareCountry")} value="" disabled={selection.comparison.length >= 5} onChange={e => { if (e.target.value) state.select(domain, { comparison: [...selection.comparison, e.target.value] }); }}><option value="">{tx("addCompareCountry")}</option>{data.rows.filter(r => !selection.comparison.includes(r.code)).map(r => <option key={r.code} value={r.code}>{countryName(r)}</option>)}</select></div>
        {compareRows.length >= 2 && <MacroCompareChart rows={compareRows.map(row => ({ ...row, name: countryName(row) }))} label={metricLabel ?? data.label} unit={metricUnit} source={data.source} period={data.year} onSelectCountry={code => { state.select(domain, { country: code }); onCountry?.(code); }} />}
        <p>{data.note}</p>
      </>}
      {historyError && <p role="alert">{tx("historyError")}</p>}{history && <MacroTrendChart times={times} values={values} label={history.label} unit={history.unit} source={history.source} selectedPeriod={selection.year} onSelectPeriod={value => state.select(domain, { year: value })} />}
    </>}
  </section>;
}
