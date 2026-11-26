import { textOf, useCatalog as usePanelCatalog } from "../../i18n/catalog";
import { FOREX_INTRADAY_PANEL_TEXT } from "../../i18n/catalogs/forexIntradayPanelUi";
import { P6C_MISC } from "../../i18n/catalogs/p6cMisc";
import { currentLanguage } from "../../i18n/store";
import { useEffect, useMemo, useRef, useState } from 'react';
import { getIntradayStatus, getIntradayQuote, getIntradaySeries, type IntradayStatus, type IntradayQuote, type IntradaySeries } from '../../api/forexIntraday';
import { MacroTrendChart } from '../Macro/MacroCharts';

export default function ForexIntradayPanel({ base, quote, onOpenKeys, large }: { base: string; quote: string; onOpenKeys?: () => void; large?: boolean }) {
  const tx = usePanelCatalog(FOREX_INTRADAY_PANEL_TEXT, "forexIntradayPanelUi");
  const miscTx = usePanelCatalog(P6C_MISC, "p6cMisc");
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<IntradayStatus | null>(null);
  const [data, setData] = useState<{ quote: IntradayQuote; series: IntradaySeries } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  const chartTimes = useMemo(() => data?.series.bars.map(b => b.time) ?? [], [data]);
  const chartValues = useMemo(() => data?.series.bars.map(b => b.close) ?? [], [data]);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    request.current?.abort(); setData(null); setBusy(false); setError('');
    if (!open) return;
    const controller = new AbortController(); request.current = controller;
    getIntradayStatus(controller.signal).then(setStatus).catch(() => { if (!controller.signal.aborted) setError(textOf(currentLanguage(), P6C_MISC.intradayStatusError, "p6cMisc", "intradayStatusError")); });
    return () => controller.abort();
  }, [base, quote, open]);
  async function load() {
    request.current?.abort(); const controller = new AbortController(); request.current = controller;
    setBusy(true); setError(''); setData(null);
    try {
      const q = await getIntradayQuote(base, quote, controller.signal);
      const series = await getIntradaySeries(base, quote, controller.signal);
      if (!controller.signal.aborted) setData({ quote: q, series });
    } catch { if (!controller.signal.aborted) setError(textOf(currentLanguage(), P6C_MISC.intradayLoadError, "p6cMisc", "intradayLoadError")); }
    finally { if (!controller.signal.aborted) setBusy(false); }
  }
  return <section className="fx-intraday"><button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{tx("minuteQuotesOptional") + " "} {open ? tx("collapse") : tx("expand")}</button>{open && <>
    <p className="fx-muted">{tx("twelveDataRequest") + " "} {base}/{quote}。</p>
    {status && !status.configured && <p>{tx("configureTwelveDataKey")}{onOpenKeys && <button type="button" onClick={onOpenKeys}>{tx("openKeyManagement")}</button>}</p>}
    {status?.configured && <button type="button" disabled={busy || base === quote} onClick={load}>{busy ? tx("loading") : tx("manualLoadQuotes")}</button>}
    {error && <p role="alert">{error}</p>}
    {data && <><p>{tx("quote")}{data.quote.rate ?? '—'} {quote} / 1 {base} {" " + tx("upstreamTime")}{data.quote.as_of ?? tx("unknown")}（UTC）</p><MacroTrendChart times={chartTimes} values={chartValues} tickFormatter={time => time.replace("T", " ").slice(5, 16)} label={tx("intervalClosePrice", { v1: String(base), v2: String(quote) })} unit={`${quote} / 1 ${base}`} source={miscTx("intradaySource")} large={large} /></>}
  </>}</section>;
}
