import { useCatalog, useCatalog as usePanelCatalog } from "../../i18n/catalog";
import { FOREX_DASHBOARD_TEXT } from "../../i18n/catalogs/forexDashboardUi";
import { P6C_MISC } from "../../i18n/catalogs/p6cMisc";
import { useMemo } from "react";
import type { FxCatalog, FxHistory, FxLatest } from "../../api/forex";
import { MacroTrendChart } from "../Macro/MacroCharts";
import { exportMacro } from "../Macro/macroUi";
import { CLIMATE_THEME_CSS } from "../Climate/charts/common";
import "./forex.css";

export type FxPeriod = "1m" | "3m" | "1y" | "5y" | "custom";
export interface ForexState {
  base: string; quote: string; provider: string; amount: string; search: string;
  period: FxPeriod; start: string; end: string; all: boolean;
}
export interface ForexDashboardProps {
  state: ForexState; update: (patch: Partial<ForexState>) => void;
  catalog: FxCatalog | null; latest: FxLatest | null; history: FxHistory | null;
  latestLoading: boolean; historyLoading: boolean; catalogError: string;
  latestError: string; historyError: string; refresh: () => void;
  large?: boolean; onExpand?: () => void; onOpenKeys?: () => void;
}
export const fxNumber = (value: number | null | undefined) => value != null && Number.isFinite(value)
  ? value.toLocaleString("zh-CN", { maximumSignificantDigits: 10 }) : "—";
export function fxAnalysis(history: FxHistory | null) {
  const observations = history?.rates.filter(p => p.rate != null && Number.isFinite(p.rate) && p.rate > 0) ?? [];
  if (!observations.length) return null;
  const values = observations.map(p => p.rate!);
  return { count: values.length, first: observations[0], last: observations[observations.length - 1],
    min: Math.min(...values), max: Math.max(...values), mean: values.reduce((a, b) => a + b, 0) / values.length,
    returnPct: values.length > 1 ? (values[values.length - 1] / values[0] - 1) * 100 : null };
}
export function fxExportRows(latest: FxLatest | null, history: FxHistory | null): unknown[][] {
  const rows: unknown[][] = [["record_type", "base", "quote", "date", "rate", "unit", "status", "provider", "source_count", "providers", "served_at", "source", "source_url", "analysis"]];
  latest?.rates.forEach(r => rows.push(["latest", latest.base, r.quote, r.date, r.rate, `${r.quote} per 1 ${latest.base}`, r.status ?? (r.rate == null ? "missing" : "ok"), latest.provider, r.source_count ?? r.providers?.length, JSON.stringify(r.providers ?? []), latest.served_at, latest.source, latest.source_url ?? "https://frankfurter.dev/"]));
  history?.rates.forEach(r => rows.push(["history", history.base, history.quote, r.date, r.rate, `${history.quote} per 1 ${history.base}`, r.status ?? (r.rate == null ? "missing" : "ok"), history.provider, r.source_count ?? r.providers?.length, JSON.stringify(r.providers ?? []), history.served_at, history.source, history.source_url ?? "https://frankfurter.dev/"]));
  if (history) rows.push(["analysis", history.base, history.quote, "", "", `${history.quote} per 1 ${history.base}`, history.status, history.provider, "", "", history.served_at, history.source, history.source_url ?? "https://frankfurter.dev/", JSON.stringify({ ...fxAnalysis(history), upstream: history.analysis, method: "Arithmetic mean of available positive daily reference observations; endpoint percentage change; no weekend fill or annualization" })]);
  return rows;
}
const MAJORS = ["USD", "EUR", "CNY", "JPY", "GBP", "CHF", "CAD", "AUD"];
export default function ForexDashboard(p: ForexDashboardProps) {
  const tx = usePanelCatalog(FOREX_DASHBOARD_TEXT, "forexDashboardUi");
  const miscTx = useCatalog(P6C_MISC, "p6cMisc");
  const { state: s, update, catalog, latest, history, large } = p;
  const currencies = catalog?.currencies ?? MAJORS.map(code => ({ code, name: code }));
  const names = new Map(currencies.map(c => [c.code, c.name]));
  const stats = useMemo(() => fxAnalysis(history), [history]);
  const times = useMemo(() => history?.rates.map(o => o.date) ?? [], [history]);
  const values = useMemo(() => history?.rates.map(o => o.rate != null && o.rate > 0 && Number.isFinite(o.rate) ? o.rate : null) ?? [], [history]);
  const matching = latest?.rates.filter(r => {
    const needle = s.search.trim().toLowerCase();
    return needle ? `${r.quote} ${names.get(r.quote) ?? ""}`.toLowerCase().includes(needle) : s.all || MAJORS.includes(r.quote);
  }) ?? [];
  const chosen = latest?.rates.find(r => r.quote === s.quote);
  const numericAmount = Number(s.amount);
  const converted = s.amount.trim() && Number.isFinite(numericAmount) && numericAmount >= 0 && chosen?.rate != null && chosen.rate > 0 ? numericAmount * chosen.rate : null;
  const selectCurrency = (key: "base" | "quote", label: string) => <label>{label}<select aria-label={label} value={s[key]} onChange={e => update(key === "base" && e.target.value === s.quote ? { base: s.quote, quote: s.base } : { [key]: e.target.value })}>{currencies.map(c => <option key={c.code} value={c.code} disabled={key === "quote" && c.code === s.base}>{c.code} · {c.name}</option>)}</select></label>;
  return <div className={`cl-root fx-root${large ? " fx-large" : ""}`}>
    <style>{CLIMATE_THEME_CSS}</style>
    <div className="fx-heading"><strong>{tx("globalForex")}</strong><span>{tx("dailyReference")}</span>{p.onExpand && <button onClick={p.onExpand}>{tx("fullAnalysis")}</button>}</div>
    <p className="fx-muted">{tx("latestReferenceRate")}</p>
    <div className="fx-controls">{selectCurrency("base", miscTx("forexBaseCurrency"))}<button className="fx-swap" aria-label={tx("swapBenchmarkAndQuoteCurrency")} onClick={() => update({ base: s.quote, quote: s.base })}>⇄</button>{selectCurrency("quote", miscTx("forexQuoteCurrency"))}</div>
    <label className="fx-provider">{tx("publisher")}<select aria-label={tx("publisher")} value={s.provider} onChange={e => update({ provider: e.target.value })}><option value="blended">{tx("compositeReference")}</option>{(catalog?.providers ?? [{ id: "ECB", name: "European Central Bank" }]).filter(p => p.id !== "blended").map(p => <option key={p.id} value={p.id}>{p.id} · {p.name}</option>)}</select></label>
    <div className="fx-tools"><button onClick={p.refresh} disabled={p.latestLoading || p.historyLoading}>{tx("refreshReferenceData")}</button><span className="fx-muted">{tx("serverCache")}</span></div>
    {p.catalogError && <p role="alert">{tx("currencyDirectory")}{p.catalogError}</p>}
    <div className="fx-converter"><label>{tx("conversionAmount")}{s.base}）<input aria-label={tx("conversionAmount2")} type="number" min="0" step="any" value={s.amount} onChange={e => update({ amount: e.target.value })} /></label><output aria-label={tx("conversionResult")}>{fxNumber(converted)} {s.quote}</output><small>{chosen?.date ? tx("snapshotDate", { v1: String(chosen.date) }) : tx("waitingForValidReferenceRate")} {" " + tx("nonBankTransactionPrice")}</small></div>
    <div className="fx-tools"><input aria-label={tx("searchCurrency")} placeholder={tx("searchCurrencyCodeOrName")} value={s.search} onChange={e => update({ search: e.target.value })} /><label className="fx-check"><input type="checkbox" checked={s.all} onChange={e => update({ all: e.target.checked })} />{tx("all")}</label></div>
    {p.latestLoading && <p role="status">{tx("loadingLatestReferenceRate")}</p>}{p.latestError && <p role="alert">{tx("latestRate")}{p.latestError}</p>}
    {latest && <><p className="fx-muted">{miscTx("forexCoverage", { shown: latest.rates.length, total: catalog?.currency_count ?? currencies.length, matching: matching.length })}</p><div className="fx-rates" aria-label={tx("latestReferenceExchangeRatesList")}><table><thead><tr><th>{tx("quotedCurrency")}</th><th>{tx("per1") + " "} {latest.base}</th><th>{tx("snapshotDate2")}</th></tr></thead><tbody>{matching.map(r => <tr key={r.quote} onClick={() => update({ quote: r.quote })}><td><button title={names.get(r.quote)} onClick={() => update({ quote: r.quote })}>{r.quote}</button><small>{r.providers ? tx("sourcesCount", { v1: String(r.providers.length) }) : ""}</small></td><td>{fxNumber(r.rate)}</td><td>{r.date ?? "—"}</td></tr>)}</tbody></table></div><p className="fx-muted">{tx("responseTime")}{latest.served_at ? new Date(latest.served_at).toLocaleString("zh-CN") : tx("unknown")}</p>{latest.note && <p className="fx-muted">{latest.note}</p>}</>}
    <h4>{tx("historicalTrend") + " "} {s.base} / {s.quote}</h4>
    <div className="fx-periods">{(["1m", "3m", "1y", "5y", "custom"] as const).map((period, i) => <button key={period} aria-pressed={s.period === period} onClick={() => update({ period })}>{miscTx(["forexOneMonth", "forexThreeMonths", "forexOneYear", "forexFiveYears", "forexCustomRange"][i])}</button>)}</div>
    {s.period === "custom" && <div className="fx-dates"><label>{tx("start")}<input aria-label={tx("startDate")} type="date" value={s.start} max={s.end} onChange={e => update({ start: e.target.value })} /></label><label>{tx("end")}<input aria-label={tx("endDate")} type="date" value={s.end} min={s.start} onChange={e => update({ end: e.target.value })} /></label></div>}
    {p.historyLoading && <p role="status">{tx("loadingHistoricalRates")}</p>}{p.historyError && <p role="alert">{tx("historicalRates")}{p.historyError}</p>}
    {history && <><MacroTrendChart times={times} values={values} label={`${history.base} / ${history.quote}`} unit={`${history.quote} / 1 ${history.base}`} source={`${history.source ?? "Frankfurter"} · ${history.provider}`} large={large} />{stats ? <dl className="fx-stats"><div><dt>{tx("rangeChange")}</dt><dd>{stats.returnPct == null ? "—" : `${stats.returnPct >= 0 ? "+" : ""}${fxNumber(stats.returnPct)}%`}</dd></div><div><dt>{tx("minimum")}</dt><dd>{fxNumber(stats.min)}</dd></div><div><dt>{tx("maximum")}</dt><dd>{fxNumber(stats.max)}</dd></div><div><dt>{tx("observedAverage")}</dt><dd>{fxNumber(stats.mean)}</dd></div></dl> : <p>{tx("noValidObservations")}</p>}<p className="fx-muted">{stats ? tx("validObservations", { v1: String(stats.first.date), v2: String(stats.last.date), v3: String(stats.count) }) : ""}{tx("unitPer1") + " "} {history.base} {" " + tx("convertible") + " "} {history.quote}{tx("rangeChangeExplanation")}</p><p className="fx-muted">{tx("historicalApiNotes")}{history.note && ` · ${history.note}`}</p></>}
    <div className="fx-tools"><button disabled={!latest && !history} onClick={() => exportMacro(`forex-${s.base}-${s.quote}`, fxExportRows(latest, history))}>{tx("exportOriginalDataCsv")}</button><a href="https://frankfurter.dev/" target="_blank" rel="noreferrer">{miscTx("forexFrankfurterSource")}</a><a href="https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html" target="_blank" rel="noreferrer">{tx("messageEcbReferenceExchangeRate")}</a></div>
    {large && <details><summary>{tx("messageSourceDetailsOriginalReferenceDate")}</summary><div className="fx-rates"><table><thead><tr><th>{tx("messageCurrencySnapshotDate")}</th><th>{tx("publisher")}</th><th>{tx("messageInstitutionReferenceDate")}</th><th>{tx("messageReferenceValue")}</th></tr></thead><tbody>{latest?.rates.flatMap(r => r.providers?.map((provider, i) => <tr key={`${r.quote}-${provider.key}-${i}`}><td>{r.quote} / {r.date}</td><td>{provider.key}</td><td>{provider.date}</td><td>{fxNumber(provider.rate)}</td></tr>) ?? [])}</tbody></table></div><p className="fx-muted">{tx("messageCsvRetainsTheLatestAndAll")}</p></details>}
    <p className="fx-muted">{tx("messageTheComprehensiveAndSingleInstitutionCoverage")}</p>
  </div>;
}
