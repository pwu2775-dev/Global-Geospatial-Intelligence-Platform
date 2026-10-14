import { useEffect, useMemo, useState } from 'react';
import apiClient from '../../api/client';
import { useThematicStore, type ThematicDomain } from '../../store/thematicStore';
import { MacroCompareChart, MacroTrendChart } from '../Macro/MacroCharts';
import type { MacroSeries } from '../../api/macro';
import { CLIMATE_THEME_CSS } from '../Climate/charts/common';
import './forex.css';
import { useEngineStore } from '../../store/engineStore';
const ECONOMIC = [ ['gdp', 'GDP'], ['gdp_per_capita', '人均 GDP'], ['growth', 'GDP 增长率'], ['population', '人口'], ['air_passengers', '航空旅客'], ['container_teu', '港口集装箱吞吐量'] ];
export default function ThematicControls({ domain, indicator, country, year, onCountry, onYear }: {
  domain: ThematicDomain; indicator?: string; country?: string; year?: string;
  onCountry?: (code: string) => void; onYear?: (year: string) => void;
}) {
  const state = useThematicStore(), selection = state[domain];
  const engine = useEngineStore(s => s.engine);
  const [history, setHistory] = useState<MacroSeries | null>(null);
  const [historyError, setHistoryError] = useState('');
  const active = state.active === domain;
  useEffect(() => { if (indicator) state.select(domain, { indicator }); }, [domain, indicator]);
  useEffect(() => { if (country) state.select(domain, { country }); }, [domain, country]);
  useEffect(() => { if (year && year !== 'latest') state.select(domain, { year }); }, [domain, year]);
  useEffect(() => { if (active && year === 'latest') onYear?.(selection.year); }, [active, year, selection.year]);
  useEffect(() => { if (active && onCountry && selection.country !== country) onCountry(selection.country); }, [selection.country, active]);
  const data = active && state.data?.domain === domain && state.data.indicator === selection.indicator && state.data.year === selection.year ? state.data : null;
  useEffect(() => {
    if (domain !== 'economy' || !active) return;
    const c = new AbortController(); setHistory(null); setHistoryError('');
    apiClient.get<MacroSeries>('/macro/series', { signal: c.signal, params: { country: selection.country, indicator: selection.indicator, start: 2000, end: new Date().getFullYear() } })
      .then(r => { if (!c.signal.aborted) setHistory(r.data); }).catch(() => { if (!c.signal.aborted) setHistoryError('国家历史数据暂不可用'); });
    return () => c.abort();
  }, [active, domain, selection.country, selection.indicator]);
  const compareRows = useMemo(() => data?.rows.filter(r => selection.comparison.includes(r.code)) ?? [], [data, selection.comparison]);
  const times = useMemo(() => history?.time ?? [], [history]);
  const values = useMemo(() => history?.values ?? [], [history]);
  return <section className="fx-root cl-root" aria-label={`${domain === 'economy' ? '经济' : '生产'}地图联动`}>
    <style>{CLIMATE_THEME_CSS}</style><strong>国家专题地图 · 年度数据</strong>
    <p><button aria-pressed={active} onClick={() => {
      useThematicStore.setState({ active: active ? null : domain, data: null, error: '' });
      if (!active && onYear) onYear(selection.year);
    }}>{active ? '关闭本专题地图' : '在地图上显示此专题'}</button></p>
    {domain === 'economy' && <label>指标 <select aria-label="经济地图指标" value={selection.indicator} onChange={e => state.select(domain, { indicator: e.target.value })}>{ECONOMIC.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>}
    <label> 报告年份 <select aria-label={`${domain}地图年份`} value={selection.year} onChange={e => { state.select(domain, { year: e.target.value }); onYear?.(e.target.value); }}>{Array.from({ length: new Date().getFullYear() - 1959 }, (_, i) => String(new Date().getFullYear() - i)).map(y => <option key={y}>{y}</option>)}</select></label>
    {active && <>
      {engine === 'cesium' && <p role="status">国家专题图当前在 MapLibre 工作区显示；切回后恢复，不自动切换引擎。</p>}
      <p><label>呈现方式 <select value={state.mode} onChange={e => useThematicStore.setState({ mode: e.target.value as 'fill' | 'circles' })}><option value="fill">国家分级设色</option><option value="circles">比例圆点（总量推荐）</option></select></label></p>
      <p>点击国家选中；Shift＋点击加入／移除比较（最多 5 个）。不自动移动视角。</p>
      {state.loading && <p role="status">正在获取同年全球数据…</p>}{state.error && <p role="alert">{state.error}</p>}
      {data && <>
        <p>{data.label} · {data.year} · {data.unit}<br />{data.rows.filter(r => r.value != null).length} / {data.rows.length} 个经济体有数据 · 来源更新 {data.source_updated ?? '未知'}</p>
        <label>选择国家 <select value={selection.country} onChange={e => { state.select(domain, { country: e.target.value }); onCountry?.(e.target.value); }}>{data.rows.map(r => <option key={r.code} value={r.code}>{r.name}</option>)}</select></label>
        <p>{data.rows.find(r => r.code === selection.country)?.name ?? selection.country}：{data.rows.find(r => r.code === selection.country)?.value?.toLocaleString('zh-CN') ?? '缺失'} {data.unit}</p>
        <div>{selection.comparison.map(code => <button key={code} onClick={() => state.select(domain, { comparison: selection.comparison.filter(c => c !== code) })}>{data.rows.find(r => r.code === code)?.name ?? code} ×</button>)}<select aria-label="地图加入对比国家" value="" disabled={selection.comparison.length >= 5} onChange={e => { if (e.target.value) state.select(domain, { comparison: [...selection.comparison, e.target.value] }); }}><option value="">＋ 对比国家</option>{data.rows.filter(r => !selection.comparison.includes(r.code)).map(r => <option key={r.code} value={r.code}>{r.name}</option>)}</select></div>
        {compareRows.length >= 2 && <MacroCompareChart rows={compareRows} label={data.label} unit={data.unit} source={data.source} period={data.year} onSelectCountry={code => { state.select(domain, { country: code }); onCountry?.(code); }} />}
        <p>{data.note}</p>
      </>}
      {historyError && <p role="alert">{historyError}</p>}{history && <MacroTrendChart times={times} values={values} label={history.label} unit={history.unit} source={history.source} selectedPeriod={selection.year} onSelectPeriod={value => state.select(domain, { year: value })} />}
    </>}
  </section>;
}
