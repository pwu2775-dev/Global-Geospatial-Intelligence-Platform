import { textOf, useCatalog as usePanelCatalog } from "../../i18n/catalog";
import { NASDAQ_PANEL_TEXT } from "../../i18n/catalogs/nasdaqPanelUi";
import { P6C_MISC } from "../../i18n/catalogs/p6cMisc";
import { currentLanguage } from "../../i18n/store";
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
  const tx = usePanelCatalog(NASDAQ_PANEL_TEXT, "nasdaqPanelUi");
  const miscTx = usePanelCatalog(P6C_MISC, "p6cMisc");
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
      .catch(() => { if (!controller.signal.aborted) setError(textOf(currentLanguage(), P6C_MISC.nasdaqLoadError, "p6cMisc", "nasdaqLoadError")); })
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
      <strong>{tx("nasdaqCompositeIndex")}</strong>
      <button disabled={loading} onClick={() => setRefresh(n => n + 1)}>{tx("refresh")}</button>
    </header>
    <p style={{ color: 'var(--text-2)' }}>{tx("nasdaqComDailyClose")}</p>
    {loading && <p role="status">{tx("loading")}</p>}
    {error && <p role="alert">{error}</p>}
    {data && <>
      <div style={{ fontSize: 22, fontFamily: 'var(--font-mono)' }}>{fmt(data.value)} <small>{tx("point")}</small></div>
      <p>{data.date} {" " + tx("close")}{data.change != null && <> · {data.change >= 0 ? '+' : ''}{fmt(data.change)} {" " + tx("pointSlash") + " "} {data.change_pct != null ? `${data.change_pct >= 0 ? '+' : ''}${fmt(data.change_pct)}%` : '—'}<br />{tx("previousEffectiveClose") + " "} {data.previous_date}</>}</p>
      <label>{tx("historyRange") + " "} <select value={months} onChange={e => setMonths(Number(e.target.value))}>
        <option value={1}>{tx("oneMonth")}</option><option value={3}>{tx("threeMonths")}</option><option value={12}>{tx("oneYear")}</option><option value={60}>{tx("fiveYears")}</option>
      </select></label>
      <MacroTrendChart times={times} values={values} label={tx("nasdaqCompositeIndex")} unit={miscTx("nasdaqPoint")} source={miscTx("nasdaqSource")} />
    </>}
    <a href="https://fred.stlouisfed.org/series/NASDAQCOM" target="_blank" rel="noopener noreferrer">{tx("nasdaqFredSourceDataNote")}</a>
  </section>;
}
