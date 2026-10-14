import { useEffect, useMemo, useState } from 'react';
import apiClient from '../../api/client';
import { MacroTrendChart } from '../Macro/MacroCharts';
import { CLIMATE_THEME_CSS } from '../Climate/charts/common';
import './forex.css';

interface NasdaqData {
  source: string; date: string; value: number; previous_date: string | null;
  change: number | null; change_pct: number | null;
  history: { date: string; value: number | null }[];
}

export default function NasdaqPanel() {
  const [data, setData] = useState<NasdaqData | null>(null);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [months, setMonths] = useState(3);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(''); setData(null);
    apiClient.get<NasdaqData>('/economy/nasdaq', { signal: controller.signal })
      .then(r => { if (!controller.signal.aborted) setData(r.data); })
      .catch(() => { if (!controller.signal.aborted) setError('收盘数据暂不可用，请重试'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [refresh]);
  const rows = useMemo(() => {
    if (!data) return [];
    const start = new Date(`${data.date}T00:00:00Z`);
    start.setUTCMonth(start.getUTCMonth() - months);
    return data.history.filter(r => r.date >= start.toISOString().slice(0, 10));
  }, [data, months]);
  const times = useMemo(() => rows.map(r => r.date), [rows]);
  const values = useMemo(() => rows.map(r => r.value), [rows]);
  const fmt = (n: number) => n.toLocaleString('zh-CN', { maximumFractionDigits: 2 });
  return <section className="fx-root cl-root" style={{ padding: 10, borderBottom: '1px solid var(--border-2)' }}>
    <style>{CLIMATE_THEME_CSS}</style>
    <header style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
      <strong>纳斯达克综合指数</strong>
      <button disabled={loading} onClick={() => setRefresh(n => n + 1)}>刷新</button>
    </header>
    <p style={{ color: 'var(--text-2)' }}>NASDAQCOM · 每日收盘 · 非盘中实时行情</p>
    {loading && <p role="status">加载中…</p>}
    {error && <p role="alert">{error}</p>}
    {data && <>
      <div style={{ fontSize: 22, fontFamily: 'var(--font-mono)' }}>{fmt(data.value)} <small>点</small></div>
      <p>{data.date} 收盘{data.change != null && <> · {data.change >= 0 ? '+' : ''}{fmt(data.change)} 点 / {data.change_pct != null ? `${data.change_pct >= 0 ? '+' : ''}${fmt(data.change_pct)}%` : '—'}<br />较前一有效收盘日 {data.previous_date}</>}</p>
      <label>历史范围 <select value={months} onChange={e => setMonths(Number(e.target.value))}>
        <option value={1}>1 个月</option><option value={3}>3 个月</option><option value={12}>1 年</option><option value={60}>5 年</option>
      </select></label>
      <MacroTrendChart times={times} values={values} label="纳斯达克综合指数" unit="点" source="Nasdaq, Inc. / FRED · 日收盘；缺失不补值" />
    </>}
    <a href="https://fred.stlouisfed.org/series/NASDAQCOM" target="_blank" rel="noopener noreferrer">Nasdaq / FRED 来源与数据说明</a>
  </section>;
}
