import { useEffect, useMemo, useState } from "react";
import { Download, ExternalLink, MapPin, RefreshCw, ShieldAlert } from "lucide-react";
import { fetchMacroRisks, type MacroRiskEvent, type MacroRiskSnapshot, type RiskCategory } from "../../api/macroRisks";
import type { MacroCountry } from "../../api/macro";
import { MacroTrendChart } from "./MacroCharts";
import { exportMacro } from "./macroUi";
import "./macroRisks.css";

const labels: Record<RiskCategory, string> = { war: "战争与地区冲突", disease: "传染病与公共卫生", natural: "自然灾害" };
const kinds = { official: "官方通报", research: "研究事件", news: "新闻线索" };
const statuses = { ok: "可用", partial: "部分可用", unavailable: "请求失败 / 不可用", unconfigured: "未配置" };
const countText = (value: number | null) => value == null ? "数量未知" : `${value} 条记录`;
const safeUrl = (value: string | null) => { if (!value) return undefined; try { const url = new URL(value); return ["https:", "http:"].includes(url.protocol) ? url.href : undefined; } catch { return undefined; } };
const scoped = (data: MacroRiskSnapshot, event: MacroRiskEvent) => event.scope !== "global-context" && (data.country === "WLD" || event.scope === "country");
export function riskExportRows(data: MacroRiskSnapshot): unknown[][] {
  const rows: unknown[][] = [["record_type", "country", "days", "window_start", "window_end", "scope", "source", "evidence", "status", "count", "event_id", "title", "category", "event_date", "severity_label", "severity_raw", "country_code", "confidence", "longitude", "latitude", "url", "period", "updated_at", "limitations", "context_count", "provider_cache_seconds", "latest_event_date"]];
  data.sources.forEach(s => rows.push(["source", data.country, data.days, data.window.start, data.window.end, s.scope, s.name, s.sourceKind, s.status, s.count, "", "", s.category, "", "", "", "", "", "", "", "", s.period, s.updatedAt, s.limitations.join("; "), s.contextCount ?? null, s.providerCacheSeconds ?? null, s.latestEventDate ?? null]));
  data.events.forEach(e => rows.push(["event", data.country, data.days, data.window.start, data.window.end, e.scope, e.source, e.sourceKind, "", "", e.id, e.title, e.category, e.eventDate, e.severityLabel, e.severityRaw == null ? null : JSON.stringify(e.severityRaw), e.countryCode, e.confidence, e.lon, e.lat, e.url, "", data.generatedAt, ""]));
  data.analysis.limitations.forEach(note => rows.push(["limitation", data.country, data.days, data.window.start, data.window.end, "", "", "", "", null, "", "", "", "", "", "", "", "", "", "", "", "", data.generatedAt, note]));
  return rows;
}
export function riskReport(data: MacroRiskSnapshot): string {
  return [`# 宏观威胁与风险研究 · ${data.country}`, `时间窗口：${data.window.start} — ${data.window.end}（${data.days} 天）`, `核验时间：${data.generatedAt}`, "统计是来源返回的记录数量，不是风险指数；零记录不能证明低风险。", ...data.categories.map(c => `${c.label}：${countText(c.count)} · ${c.coverage} · 官方记录 ${c.officialCount ?? "未知"} · 研究事件 ${c.researchCount ?? "未知"} · 新闻线索 ${c.newsCount ?? "未知"}`), "", "## 数据源与覆盖", ...data.sources.map(s => `${s.name}：${statuses[s.status]} · ${s.scope} · ${s.period} · ${countText(s.count)}；${s.limitations.join("；")}`), "", "## 所选范围证据", ...data.events.filter(e => scoped(data, e)).map(e => `${e.eventDate ?? "日期未知"} · ${e.title} · ${kinds[e.sourceKind]} / ${e.source} · ${e.severityLabel ?? "严重度未知"} · ${e.url ?? "无原文链接"}`), "", "## 全球背景（不计入所选国家）", ...data.events.filter(e => !scoped(data, e)).map(e => `${e.title} · ${e.source} · ${e.url ?? "无原文链接"}`), "", "## 解释边界", data.analysis.note, ...data.analysis.limitations].join("\n");
}
function exportReport(data: MacroRiskSnapshot) {
  const url = URL.createObjectURL(new Blob([riskReport(data)], { type: "text/markdown;charset=utf-8" }));
  const link = document.createElement("a"); link.href = url; link.download = `macro-risk-${data.country}-${data.days}d.md`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function MacroRisks({ country, countries, refreshKey = 0, onLocate, onNavigate }: { country: string; countries?: MacroCountry[]; refreshKey?: number; onLocate?: (lon: number, lat: number) => void; onNavigate?: () => void }) {
  const [days, setDays] = useState(7), [retry, setRetry] = useState(0);
  const [data, setData] = useState<MacroRiskSnapshot | null>(null), [error, setError] = useState(false);
  const [category, setCategory] = useState<RiskCategory | "all">("all"), [query, setQuery] = useState("");
  const [severity, setSeverity] = useState("all"), [evidence, setEvidence] = useState("all"), [date, setDate] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController(); setData(null); setError(false); setDate(null);
    fetchMacroRisks(country, days, controller.signal).then(result => { if (!controller.signal.aborted) setData(result); }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [country, days, refreshKey, retry]);
  const name = countries?.find(c => c.code === country)?.name ?? country;
  const chartTimes = useMemo(() => data?.analysis.timeBins.map(b => b.date) ?? [], [data]);
  const chartValues = useMemo(() => data?.analysis.timeBins.map(b => category === "all" ? [b.war, b.disease, b.natural].every(v => v == null) ? null : (b.war ?? 0) + (b.disease ?? 0) + (b.natural ?? 0) : b[category]) ?? [], [data, category]);
  const local = data?.events.filter(e => scoped(data, e)) ?? [];
  const background = data?.events.filter(e => !scoped(data, e)) ?? [];
  const matches = (e: MacroRiskEvent) => (category === "all" || e.category === category) && (severity === "all" || (e.severityLabel ?? "unknown") === severity) && (evidence === "all" || e.sourceKind === evidence) && (!date || e.eventDate?.slice(0, 10) === date) && (!query.trim() || `${e.title} ${e.source} ${e.type}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const severities = [...new Set((data?.events ?? []).map(e => e.severityLabel).filter((v): v is string => !!v))];
  const eventsTable = (events: MacroRiskEvent[], context: boolean) => <div className="risk-table-scroll"><table className="risk-table"><caption>{context ? "全球背景证据（不计入国家记录）" : `${name} · 已匹配范围记录`}</caption><thead><tr><th>日期 / 类型</th><th>事件与证据</th><th>来源严重度</th><th>空间核验</th></tr></thead><tbody>{events.filter(matches).map(e => <tr key={`${e.source}-${e.id}`}><td>{e.eventDate?.slice(0, 10) ?? "日期未知"}<small>{labels[e.category]} · {e.type}</small></td><td>{safeUrl(e.url) ? <a href={safeUrl(e.url)} target="_blank" rel="noopener noreferrer">{e.title}<ExternalLink size=".85em" /></a> : <strong>{e.title}</strong>}<small>{e.source} · {kinds[e.sourceKind]}</small></td><td>{e.severityLabel ?? "未知"}<small>来源原始分级，不跨源比较</small></td><td>{e.countryCode ?? "国家未知"}<small>{({ "source-country": "来源国家字段", boundary: "边界匹配", "country-title": "标题匹配国家 · 参考位置", unknown: "未核验国家" })[e.confidence]}</small>{onLocate && e.lon != null && e.lat != null && Number.isFinite(e.lon) && Number.isFinite(e.lat) && Math.abs(e.lon) <= 180 && Math.abs(e.lat) <= 90 && <button className="btn" aria-label={`${e.confidence === "country-title" ? "国家参考位置" : "地图定位"} ${e.title}`} onClick={() => onLocate(e.lon!, e.lat!)}><MapPin size="1em" />{e.confidence === "country-title" ? "国家参考位置" : "地图定位"}</button>}</td></tr>)}</tbody></table>{!events.filter(matches).length && <p className="macro-message">当前来源与筛选条件下没有匹配记录；不代表低风险。</p>}</div>;
  return <div className="macro-risks">
    <div className="context"><div><h2><ShieldAlert size="1.1em" />威胁、风险与研究分析</h2><p>{name} · 事件证据与覆盖边界</p></div><div className="risk-actions"><label>时间窗口<select aria-label="风险时间窗口" value={days} onChange={e => setDays(Number(e.target.value))}>{[1, 7, 30].map(d => <option key={d} value={d}>近 {d} 天</option>)}</select></label><button className="btn" onClick={() => setRetry(v => v + 1)}><RefreshCw size="1em" />刷新</button></div></div>
    <p className="risk-boundary">来源记录数量不等于风险指数。新闻线索与官方 / 研究事件分开呈现；缺失数据保留为未知。</p>
    {error && <p role="alert">风险证据加载失败，请刷新重试。</p>}{!data && !error && <p className="macro-message" role="status">正在核验各风险来源…</p>}
    {data && <>
      <div className="risk-category-grid">{data.categories.map(c => <button className={`panel risk-category ${category === c.id ? "selected-metric" : ""}`} key={c.id} onClick={() => { setCategory(category === c.id ? "all" : c.id); setDate(null); }} aria-pressed={category === c.id}><span>{c.label}</span><strong>{countText(c.count)}</strong><small>{c.coverage === "complete" ? "来源可用" : c.coverage === "partial" ? "覆盖不完整" : "覆盖未知"} · 官方 {c.officialCount ?? "未知"} / 研究 {c.researchCount ?? "未知"} / 新闻 {c.newsCount ?? "未知"}</small></button>)}</div>
      <div className="risk-research-grid"><section className="panel"><div className="panel-head"><div className="panel-title">时间分布 · 所选范围</div></div><MacroTrendChart label={category === "all" ? "已返回记录" : labels[category]} unit="条" times={chartTimes} values={chartValues} source="可用来源的有日期记录；未返回来源不补零" onSelectPeriod={setDate} selectedPeriod={date} /></section>
      <section className="panel risk-interpretation"><div className="panel-head"><div className="panel-title">研究摘要与风险因素</div></div><p>{data.analysis.note}</p><p>所选范围返回 {local.length} 条证据；全球背景 {background.length} 条。各来源可能重复报道同一事件，合计不代表独立事故数。</p><ul>{data.categories.map(c => <li key={c.id}>{c.label}：{countText(c.count)}{Object.keys(c.severities).length ? `；原始分级 ${Object.entries(c.severities).map(([label, n]) => `${label} ${n}`).join("、")}` : "；严重度缺少可比较观测"}</li>)}</ul>{data.analysis.limitations.map((note, i) => <p className="hint" key={i}>{note}</p>)}{onNavigate && <button className="btn" onClick={onNavigate}>打开专业分析入口</button>}</section></div>
      <section className="panel"><div className="panel-head"><div className="panel-title">来源可用性与覆盖</div><span className="hint">窗口：{data.window.start.slice(0, 10)} — {data.window.end.slice(0, 10)}</span></div><div className="risk-source-grid">{data.sources.map(s => <article key={s.id} className="risk-source"><div><strong>{s.name}</strong><span className={`risk-status risk-status-${s.status}`}>{statuses[s.status]}</span></div><small>{kinds[s.sourceKind]} · {labels[s.category]} · {countText(s.count)}</small><p>{s.scope} · {s.period}</p>{s.limitations.map((note, i) => <small key={i}>{note}</small>)}{s.contextCount != null && <small>背景线索：{s.contextCount} 条（日期未核验）</small>}<small>来源装配时间：{s.updatedAt ?? "未知"}</small>{s.latestEventDate && <small>最近事件日期：{s.latestEventDate.slice(0, 10)}</small>}</article>)}</div></section>
      <section className="panel risk-evidence"><div className="panel-head"><div className="panel-title">事件证据明细</div><div className="risk-actions"><button className="btn" onClick={() => exportReport(data)}><Download size="1em" />导出研究报告</button><button className="btn" onClick={() => exportMacro(`macro-risk-${country}-${days}d`, riskExportRows(data))}><Download size="1em" />原始 CSV</button></div></div>
      <div className="risk-filters"><label>类别<select aria-label="风险类别" value={category} onChange={e => setCategory(e.target.value as RiskCategory | "all")}><option value="all">全部类别</option>{Object.entries(labels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label><label>证据<select value={evidence} onChange={e => setEvidence(e.target.value)}><option value="all">全部证据</option>{Object.entries(kinds).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label><label>来源严重度<select value={severity} onChange={e => setSeverity(e.target.value)}><option value="all">全部分级</option><option value="unknown">未知</option>{severities.map(s => <option key={s}>{s}</option>)}</select></label><input aria-label="搜索风险事件" type="search" placeholder="搜索事件 / 来源" value={query} onChange={e => setQuery(e.target.value)} />{date && <button className="btn" onClick={() => setDate(null)}>清除日期 {date}</button>}</div>
      {eventsTable(local, false)}{background.length > 0 && <details className="risk-background" open><summary>全球背景 · 不计入所选国家（{background.length} 条）</summary><p>国家归属、日期或时间覆盖未充分核验的记录只作背景线索。</p>{eventsTable(background, true)}</details>}
      <div className="panel-footer">核验：{data.generatedAt} · 导出包含完整查询范围、背景标记及来源状态，独立于界面筛选。</div></section>
    </>}
  </div>;
}
