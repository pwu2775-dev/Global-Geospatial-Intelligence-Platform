import { useEffect, useState } from "react";
import { Gauge } from "lucide-react";
import { fetchHdiCatalog, fetchHdiSnapshot, fetchHdiSeries, type HdiSnapshotResponse, type HdiSeriesResponse, type HdiCatalogResponse } from "../../api/hdi";
import { useMacroStore } from "../../store/macroStore";
import { MacroTrendChart } from "./MacroCharts";
import { exportMacro } from "./macroUi";
export const safeSourceUrl = (value?: string) => { try { const url = new URL(value ?? ""); return ["http:", "https:"].includes(url.protocol) ? url.href : undefined; } catch { return undefined; } };
export const developmentValue = (value: number | null | undefined, unit = "") => value == null || !Number.isFinite(value) ? "—" : value.toLocaleString("zh-CN", { minimumFractionDigits: unit.includes("指数") && !unit.includes("100") ? 3 : 0, maximumFractionDigits: unit.includes("指数") ? 3 : 2 });
export default function HdiCard({ country: suppliedCountry, year = "latest", refreshKey = 0 }: { country?: string; year?: string; refreshKey?: number } = {}) {
  const storedCountry = useMacroStore(s => s.country);
  const country = suppliedCountry ?? storedCountry;
  const [data, setData] = useState<HdiSnapshotResponse | null>(null);
  const [catalog, setCatalog] = useState<HdiCatalogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [trend, setTrend] = useState<HdiSeriesResponse | null>(null);
  const [trendOpen, setTrendOpen] = useState(false);
  const [trendLoading, setTrendLoading] = useState(false);
  const [trendError, setTrendError] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setError(null); setData(null); setCatalog(null);
    fetchHdiSnapshot(country, year, controller.signal).then(d => { if (!controller.signal.aborted) { setData(d.error ? null : d); setError(d.error ?? null); } }).catch(e => { if (!controller.signal.aborted) setError(e?.message ?? "UNDP 数据不可用"); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    fetchHdiCatalog(controller.signal).then(d => { if (!controller.signal.aborted && !d.error) setCatalog(d); }).catch(() => {});
    return () => controller.abort();
  }, [country, year, refreshKey]);
  useEffect(() => {
    const controller = new AbortController(); setTrend(null); setTrendError(null); setTrendLoading(false);
    const meta = catalog?.indicators.find(i => i.id === "hdi");
    if (trendOpen && meta?.minYear != null && meta.maxYear != null) {
      setTrendLoading(true);
      fetchHdiSeries(country, "hdi", meta.minYear, meta.maxYear, controller.signal).then(d => { if (!controller.signal.aborted) { setTrend(d.error ? null : d); setTrendError(d.error ?? null); } }).catch(e => { if (!controller.signal.aborted) setTrendError(e?.message ?? "趋势暂不可用"); }).finally(() => { if (!controller.signal.aborted) setTrendLoading(false); });
    }
    return () => controller.abort();
  }, [country, year, refreshKey, trendOpen, catalog]);
  const url = safeSourceUrl(data?.source_url);
  return <details className="panel" open><summary className="panel-head"><Gauge size="1.1em" />人类发展指数 HDI<span className="hint">UNDP · 综合发展指数</span></summary>
    {loading && <p className="macro-message" role="status">正在读取 HDI…</p>}{error && <p className="macro-message" role="alert">{error}</p>}
    {data && <><div className="detail-hero" style={{ justifyContent: "space-between" }}><div><strong style={{ fontSize: "1.4em", fontVariantNumeric: "tabular-nums" }}>{developmentValue(data.value, "指数")}</strong><div>{data.country} · 报告期 {data.period ?? "—"} · {catalog?.dataset?.version ?? "版本待确认"}</div></div><div><button className="btn" onClick={() => setTrendOpen(v => !v)}>{trendOpen ? "收起趋势" : "查看趋势"}</button><button className="btn" disabled={!trend || trendLoading || loading} onClick={() => trend && exportMacro(`GGIP-HDI-${country}`, [["地区", "指标", "年份", "值", "单位", "来源"], ...trend.time.map((t, i) => [trend.country, "HDI", t, trend.values[i], trend.unit, trend.source])])}>导出 CSV</button></div></div>
    {trendOpen && <div>{trendLoading && <p role="status">正在读取 HDI 趋势…</p>}{trendError && <p role="alert">{trendError}</p>}{trend && <MacroTrendChart times={trend.time} values={trend.values} label={trend.label} unit={trend.unit} source={trend.source ?? "UNDP"} />}</div>}
    <div className="panel-footer">{data.note ?? "HDI 是健康、教育、生活水平综合指数，不是民权/自由评分。"}{url && <> <a href={url} target="_blank" rel="noopener noreferrer">方法来源 ↗</a></>}</div></>}
  </details>;
}
