import { textOf, useCatalog, useCatalog as usePanelCatalog } from "../../i18n/catalog";
import { HDI_CARD_TEXT } from "../../i18n/catalogs/hdiCardUi";
import { P6B_POWER_MACRO_TEXT } from "../../i18n/catalogs/p6bPowerMacro";
import { currentLanguage } from "../../i18n/store";
import { useLanguage } from "../../i18n";
import { useEffect, useState } from "react";
import { Gauge } from "lucide-react";
import { fetchHdiCatalog, fetchHdiSnapshot, fetchHdiSeries, type HdiSnapshotResponse, type HdiSeriesResponse, type HdiCatalogResponse } from "../../api/hdi";
import { useMacroStore } from "../../store/macroStore";
import { MacroTrendChart } from "./MacroCharts";
import { exportMacro } from "./macroUi";
const at = (id: string) => textOf(currentLanguage(), P6B_POWER_MACRO_TEXT[id], "p6bPowerMacro", id);
const INDEX_UNIT = P6B_POWER_MACRO_TEXT.unitIndex["zh-CN"];
export const safeSourceUrl = (value?: string) => { try { const url = new URL(value ?? ""); return ["http:", "https:"].includes(url.protocol) ? url.href : undefined; } catch { return undefined; } };
export const developmentValue = (value: number | null | undefined, unit = "") => value == null || !Number.isFinite(value) ? "—" : value.toLocaleString("zh-CN", { minimumFractionDigits: unit.includes(INDEX_UNIT) && !unit.includes("100") ? 3 : 0, maximumFractionDigits: unit.includes(INDEX_UNIT) ? 3 : 2 });
export default function HdiCard({ country: suppliedCountry, year = "latest", refreshKey = 0 }: { country?: string; year?: string; refreshKey?: number } = {}) {
  const tx = usePanelCatalog(HDI_CARD_TEXT, "hdiCardUi");
  const language = useLanguage();
  const tp = useCatalog(P6B_POWER_MACRO_TEXT, "p6bPowerMacro");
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
    fetchHdiSnapshot(country, year, controller.signal).then(d => { if (!controller.signal.aborted) { setData(d.error ? null : d); setError(d.error ?? null); } }).catch(e => { if (!controller.signal.aborted) setError(e?.message ?? at("undpDataUnavailable")); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    fetchHdiCatalog(controller.signal).then(d => { if (!controller.signal.aborted && !d.error) setCatalog(d); }).catch(() => {});
    return () => controller.abort();
  }, [country, year, refreshKey]);
  useEffect(() => {
    const controller = new AbortController(); setTrend(null); setTrendError(null); setTrendLoading(false);
    const meta = catalog?.indicators.find(i => i.id === "hdi");
    if (trendOpen && meta?.minYear != null && meta.maxYear != null) {
      setTrendLoading(true);
      fetchHdiSeries(country, "hdi", meta.minYear, meta.maxYear, controller.signal).then(d => { if (!controller.signal.aborted) { setTrend(d.error ? null : d); setTrendError(d.error ?? null); } }).catch(e => { if (!controller.signal.aborted) setTrendError(e?.message ?? at("trendUnavailable")); }).finally(() => { if (!controller.signal.aborted) setTrendLoading(false); });
    }
    return () => controller.abort();
  }, [country, year, refreshKey, trendOpen, catalog]);
  const url = safeSourceUrl(data?.source_url);
  return <details className="panel" open><summary className="panel-head"><Gauge size="1.1em" />{tx("humanDevelopmentIndexHDI")}<span className="hint">{tx("undpCompositeDevelopmentIndex")}</span></summary>
    {loading && <p className="macro-message" role="status">{tx("loadingHDI")}</p>}{error && <p className="macro-message" role="alert">{error}</p>}
    {data && <><div className="detail-hero" style={{ justifyContent: "space-between" }}><div><strong style={{ fontSize: "1.4em", fontVariantNumeric: "tabular-nums" }}>{developmentValue(data.value, INDEX_UNIT)}</strong><div>{data.country} {" " + tx("reportingPeriod") + " "} {data.period ?? "—"} · {catalog?.dataset?.version ?? tx("versionToBeConfirmed")}</div></div><div><button className="btn" onClick={() => setTrendOpen(v => !v)}>{trendOpen ? tx("collapseTrends") : tx("viewTrends")}</button><button className="btn" disabled={!trend || trendLoading || loading} onClick={() => trend && exportMacro(`GGIP-HDI-${country}`, [[at("csvRegion"), at("csvIndicator"), at("csvYear"), at("csvValue"), at("csvUnit"), at("csvSource")], ...trend.time.map((t, i) => [trend.country, "HDI", t, trend.values[i], trend.unit, trend.source])])}>{tx("messageExportCsv")}</button></div></div>
    {trendOpen && <div>{trendLoading && <p role="status">{tp("readingHdiTrend")}</p>}{trendError && <p role="alert">{trendError}</p>}{trend && <MacroTrendChart times={trend.time} values={trend.values} label={trend.label} unit={trend.unit} source={trend.source ?? "UNDP"} />}</div>}
    <div className="panel-footer">{(language === "zh-CN" ? data.note : null) ?? tx("hdiFullNote")}{url && <> <a href={url} target="_blank" rel="noopener noreferrer">{tx("methodologySource")}</a></>}</div></>}
  </details>;
}
