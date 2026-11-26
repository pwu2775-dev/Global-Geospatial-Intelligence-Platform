import { textOf, useCatalog as usePanelCatalog } from "../../i18n/catalog";
import { FOREX_PANEL_TEXT } from "../../i18n/catalogs/forexPanelUi";
import { P6C_MISC } from "../../i18n/catalogs/p6cMisc";
import { currentLanguage } from "../../i18n/store";
import { useEffect, useState } from "react";
import { getFxCatalog, getFxHistory, getFxLatest, type FxCatalog, type FxHistory, type FxLatest } from "../../api/forex";
import FloatingPanel, { makePanelGeom } from "../Layout/FloatingPanel";
import ForexIntradayPanel from "./ForexIntradayPanel";
import ForexDashboard, { type ForexState } from "./ForexDashboard";

const geom = makePanelGeom(1000, 720, 55);
const isoDay = (date: Date) => date.toISOString().slice(0, 10);
export function fxRange(state: ForexState): { start: string; end: string } {
  if (state.period === "custom") return { start: state.start, end: state.end };
  const parsedEnd = new Date(`${state.end}T00:00:00Z`);
  const end = Number.isFinite(parsedEnd.getTime()) ? parsedEnd : new Date(), start = new Date(end);
  if (state.period === "1m" || state.period === "3m") start.setUTCMonth(start.getUTCMonth() - (state.period === "1m" ? 1 : 3));
  else start.setUTCFullYear(start.getUTCFullYear() - (state.period === "1y" ? 1 : 5));
  return { start: isoDay(start), end: isoDay(end) };
}
/** Bounded requests retain every source snapshot; no resampling or forward filling. */
export async function loadFxHistory(base: string, quote: string, provider: string, start: string, end: string, signal: AbortSignal): Promise<FxHistory> {
  const from = Date.parse(`${start}T00:00:00Z`), until = Date.parse(`${end}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(until) || until < from) throw new Error(textOf(currentLanguage(), P6C_MISC.forexInvalidRange, "p6cMisc", "forexInvalidRange"));
  if (until - from > 366 * 5 * 86400000) throw new Error(textOf(currentLanguage(), P6C_MISC.forexRangeTooLong, "p6cMisc", "forexRangeTooLong"));
  const windows: FxHistory[] = [];
  for (let cursor = from; cursor <= until; cursor += 366 * 86400000) {
    signal.throwIfAborted();
    windows.push(await getFxHistory(base, quote, provider, isoDay(new Date(cursor)), isoDay(new Date(Math.min(until, cursor + 365 * 86400000))), signal));
  }
  const last = windows[windows.length - 1];
  const rates = [...new Map(windows.flatMap(w => w.rates).map(row => [row.date, row])).values()].sort((a, b) => a.date.localeCompare(b.date));
  return { ...last, rates, status: rates.length ? "ok" : "empty",
    analysis: windows.length === 1 ? last.analysis : { method: "Client combines consecutive bounded source windows without filling dates", windows: windows.map(w => w.analysis) } };
}
function explain(error: unknown): string {
  const e = error as { response?: { data?: { detail?: unknown } }; message?: string };
  return typeof e.response?.data?.detail === "string" ? e.response.data.detail : e.message ?? textOf(currentLanguage(), P6C_MISC.forexRequestFailed, "p6cMisc", "forexRequestFailed");
}
export default function ForexPanel({ onOpenKeys }: { onOpenKeys?: () => void } = {}) {
  const tx = usePanelCatalog(FOREX_PANEL_TEXT, "forexPanelUi");
  const miscTx = usePanelCatalog(P6C_MISC, "p6cMisc");
  const [state, setState] = useState<ForexState>(() => {
    const end = isoDay(new Date()), startDate = new Date(`${end}T00:00:00Z`); startDate.setUTCMonth(startDate.getUTCMonth() - 3);
    return { base: "USD", quote: "CNY", provider: "blended", amount: "1", search: "", period: "3m", start: isoDay(startDate), end, all: false };
  });
  const [large, setLarge] = useState(false), [refresh, setRefresh] = useState(0);
  const [catalog, setCatalog] = useState<FxCatalog | null>(null), [catalogError, setCatalogError] = useState("");
  const [latest, setLatest] = useState<{ key: string; data: FxLatest } | null>(null);
  const [history, setHistory] = useState<{ key: string; data: FxHistory } | null>(null);
  const [latestStatus, setLatestStatus] = useState({ key: "", loading: true, error: "" });
  const [historyStatus, setHistoryStatus] = useState({ key: "", loading: true, error: "" });
  const quotes = (catalog?.currencies.map(c => c.code) ?? ["USD", "EUR", "CNY", "JPY", "GBP", "CHF", "CAD", "AUD"]).filter(code => code !== state.base).join(",");
  const range = fxRange(state), latestKey = `${state.base}|${state.provider}|${quotes}|${refresh}`;
  const historyKey = `${state.base}|${state.quote}|${state.provider}|${range.start}|${range.end}|${refresh}`;
  useEffect(() => {
    const controller = new AbortController();
    getFxCatalog(controller.signal).then(setCatalog).catch(error => { if (!controller.signal.aborted) setCatalogError(explain(error)); });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (!catalog && !catalogError) return;
    const controller = new AbortController(); setLatestStatus({ key: latestKey, loading: true, error: "" });
    getFxLatest(state.base, state.provider, controller.signal, quotes).then(data => { if (!controller.signal.aborted) { setLatest({ key: latestKey, data }); setLatestStatus({ key: latestKey, loading: false, error: "" }); } })
      .catch(error => { if (!controller.signal.aborted) setLatestStatus({ key: latestKey, loading: false, error: explain(error) }); });
    return () => controller.abort();
  }, [latestKey, Boolean(catalog), catalogError]); // Amount, search, quote and chart range do not refetch the latest basket.
  useEffect(() => {
    const controller = new AbortController(); setHistoryStatus({ key: historyKey, loading: true, error: "" });
    loadFxHistory(state.base, state.quote, state.provider, range.start, range.end, controller.signal).then(data => { if (!controller.signal.aborted) { setHistory({ key: historyKey, data }); setHistoryStatus({ key: historyKey, loading: false, error: "" }); } })
      .catch(error => { if (!controller.signal.aborted) setHistoryStatus({ key: historyKey, loading: false, error: explain(error) }); });
    return () => controller.abort();
  }, [historyKey]);
  const props = { state, update: (patch: Partial<ForexState>) => setState(s => ({ ...s, ...patch })), catalog,
    latest: latest?.key === latestKey ? latest.data : null, history: history?.key === historyKey ? history.data : null,
    latestLoading: latestStatus.key !== latestKey || latestStatus.loading, historyLoading: historyStatus.key !== historyKey || historyStatus.loading,
    latestError: latestStatus.key === latestKey ? latestStatus.error : "", historyError: historyStatus.key === historyKey ? historyStatus.error : "", catalogError,
    refresh: () => setRefresh(n => n + 1) };
  return <><ForexDashboard {...props} onExpand={() => setLarge(true)} onOpenKeys={onOpenKeys} />{!large && <div className="fx-root cl-root"><ForexIntradayPanel base={state.base} quote={state.quote} onOpenKeys={onOpenKeys} /></div>}{large && <FloatingPanel title={tx("globalForexHistoricalReferenceRates")} ariaLabel={miscTx("forexFullAnalysisAria")} geom={geom} minW={540} minH={440} onClose={() => setLarge(false)}>{() => <><ForexDashboard {...props} large onOpenKeys={onOpenKeys} /><div className="fx-root cl-root"><ForexIntradayPanel base={state.base} quote={state.quote} onOpenKeys={onOpenKeys} large /></div></>}</FloatingPanel>}</>;
}
