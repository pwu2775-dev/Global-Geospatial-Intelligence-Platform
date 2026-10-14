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
    <div className="fx-heading"><strong>全球外汇</strong><span>每日参考</span>{p.onExpand && <button onClick={p.onExpand}>完整分析 ↗</button>}</div>
    <p className="fx-muted">最新参考汇率（每日参考快照）</p>
    <div className="fx-controls">{selectCurrency("base", "基准货币")}<button className="fx-swap" aria-label="交换基准与报价货币" onClick={() => update({ base: s.quote, quote: s.base })}>⇄</button>{selectCurrency("quote", "报价货币")}</div>
    <label className="fx-provider">发布机构<select aria-label="发布机构" value={s.provider} onChange={e => update({ provider: e.target.value })}><option value="blended">综合参考（多个机构）</option>{(catalog?.providers ?? [{ id: "ECB", name: "European Central Bank" }]).filter(p => p.id !== "blended").map(p => <option key={p.id} value={p.id}>{p.id} · {p.name}</option>)}</select></label>
    <div className="fx-tools"><button onClick={p.refresh} disabled={p.latestLoading || p.historyLoading}>刷新参考数据</button><span className="fx-muted">服务端缓存 15 分钟</span></div>
    {p.catalogError && <p role="alert">币种目录：{p.catalogError}</p>}
    <div className="fx-converter"><label>换算金额（{s.base}）<input aria-label="换算金额" type="number" min="0" step="any" value={s.amount} onChange={e => update({ amount: e.target.value })} /></label><output aria-label="换算结果">{fxNumber(converted)} {s.quote}</output><small>{chosen?.date ? `快照日 ${chosen.date}` : "等待有效参考汇率"} · 非银行成交价</small></div>
    <div className="fx-tools"><input aria-label="搜索币种" placeholder="搜索币种代码 / 名称" value={s.search} onChange={e => update({ search: e.target.value })} /><label className="fx-check"><input type="checkbox" checked={s.all} onChange={e => update({ all: e.target.checked })} />全部</label></div>
    {p.latestLoading && <p role="status">正在加载最新参考汇率…</p>}{p.latestError && <p role="alert">最新汇率：{p.latestError}</p>}
    {latest && <><p className="fx-muted">覆盖 {latest.rates.length} / {catalog?.currency_count ?? currencies.length} 个目录币种 · 显示 {matching.length} 项</p><div className="fx-rates" aria-label="最新参考汇率列表"><table><thead><tr><th>报价币种</th><th>每 1 {latest.base}</th><th>快照日</th></tr></thead><tbody>{matching.map(r => <tr key={r.quote} onClick={() => update({ quote: r.quote })}><td><button title={names.get(r.quote)} onClick={() => update({ quote: r.quote })}>{r.quote}</button><small>{r.providers ? `${r.providers.length} 个来源` : ""}</small></td><td>{fxNumber(r.rate)}</td><td>{r.date ?? "—"}</td></tr>)}</tbody></table></div><p className="fx-muted">响应时间：{latest.served_at ? new Date(latest.served_at).toLocaleString("zh-CN") : "未知"}</p>{latest.note && <p className="fx-muted">{latest.note}</p>}</>}
    <h4>历史趋势 · {s.base} / {s.quote}</h4>
    <div className="fx-periods">{(["1m", "3m", "1y", "5y", "custom"] as const).map((period, i) => <button key={period} aria-pressed={s.period === period} onClick={() => update({ period })}>{["1 月", "3 月", "1 年", "5 年", "自定义"][i]}</button>)}</div>
    {s.period === "custom" && <div className="fx-dates"><label>开始<input aria-label="开始日期" type="date" value={s.start} max={s.end} onChange={e => update({ start: e.target.value })} /></label><label>结束<input aria-label="结束日期" type="date" value={s.end} min={s.start} onChange={e => update({ end: e.target.value })} /></label></div>}
    {p.historyLoading && <p role="status">正在加载该货币对历史…</p>}{p.historyError && <p role="alert">历史汇率：{p.historyError}</p>}
    {history && <><MacroTrendChart times={times} values={values} label={`${history.base} / ${history.quote}`} unit={`${history.quote} / 1 ${history.base}`} source={`${history.source ?? "Frankfurter"} · ${history.provider}`} large={large} />{stats ? <dl className="fx-stats"><div><dt>区间变化</dt><dd>{stats.returnPct == null ? "—" : `${stats.returnPct >= 0 ? "+" : ""}${fxNumber(stats.returnPct)}%`}</dd></div><div><dt>最低</dt><dd>{fxNumber(stats.min)}</dd></div><div><dt>最高</dt><dd>{fxNumber(stats.max)}</dd></div><div><dt>观测均值</dt><dd>{fxNumber(stats.mean)}</dd></div></dl> : <p>该区间没有有效参考观测。</p>}<p className="fx-muted">{stats ? `${stats.first.date} – ${stats.last.date} · ${stats.count} 个有效观测。` : ""}单位：每 1 {history.base} 可换 {history.quote}。上升表示基准货币能兑换更多报价货币。区间变化按首末有效值计算；均值为有效参考快照算术平均；保留源快照日期，不人为补值、不年化。</p><p className="fx-muted">历史接口未提供上游抓取时间；快照及机构参考日期随原始数据保留。{history.note && ` · ${history.note}`}</p></>}
    <div className="fx-tools"><button disabled={!latest && !history} onClick={() => exportMacro(`forex-${s.base}-${s.quote}`, fxExportRows(latest, history))}>导出原始数据 CSV</button><a href="https://frankfurter.dev/" target="_blank" rel="noreferrer">Frankfurter 方法 / API</a><a href="https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html" target="_blank" rel="noreferrer">ECB 参考汇率</a></div>
    {large && <details><summary>来源明细 · 原始参考日期</summary><div className="fx-rates"><table><thead><tr><th>币种 / 快照日</th><th>发布机构</th><th>机构参考日</th><th>参考值</th></tr></thead><tbody>{latest?.rates.flatMap(r => r.providers?.map((provider, i) => <tr key={`${r.quote}-${provider.key}-${i}`}><td>{r.quote} / {r.date}</td><td>{provider.key}</td><td>{provider.date}</td><td>{fxNumber(provider.rate)}</td></tr>) ?? [])}</tbody></table></div><p className="fx-muted">CSV 同时保留最新及全部历史行的机构、参考日期、参考值。响应时间不等于上游发布或抓取时间。</p></details>}
    <p className="fx-muted">综合与单一机构覆盖范围、日期可能不同；综合快照可能沿用更早发布值（含周末）；参考汇率不含手续费与买卖差价。</p>
  </div>;
}
