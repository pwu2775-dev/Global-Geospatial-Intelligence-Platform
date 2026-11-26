/** 已有 Eurostat/UNCTAD 信源的按需查询；单实体单指标，避免混合分类求和。 */
import { useEffect, useRef, useState } from "react";
import apiClient from "../../api/client";
import { useCatalog } from "../../i18n/catalog";
import { P6A_COMMON } from "../../i18n/catalogs/p6aCommon";

type Mode = "airport" | "port" | "unctad";
interface Series { dataset: string; time: string[]; values: (number | null)[]; unit_label: string; note: string; attribution: string; label?: string; labels?: Record<string, string> }
const control: React.CSSProperties = { background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", padding: "5px 7px", fontSize: 11, minWidth: 0 };
const options = {
  airport: [["passengers", "transportSourceMetricPassengers"], ["freight", "transportSourceMetricFreight"], ["flights", "transportSourceMetricFlights"]],
  port: [["containers", "transportSourceMetricContainers"], ["vessels", "transportSourceMetricVessels"]],
  unctad: [["ships", "transportSourceMetricShips"], ["dwt", "transportSourceMetricDwt"], ["gt", "transportSourceMetricGt"], ["median-time", "transportSourceMetricMedianTime"]],
};

export default function TransportSourceExtensions({ mode }: { mode: Mode }) {
  const tx = useCatalog(P6A_COMMON, "p6aCommon");
  const title = mode === "airport" ? tx("transportSourcesTitleAirport") : mode === "port" ? tx("transportSourcesTitlePort") : tx("transportSourcesTitleUnctad");
  const [code, setCode] = useState(mode === "airport" ? "DE_EDDF" : mode === "port" ? "NL_0NLRTM" : "156");
  const [metric, setMetric] = useState(options[mode][0][0]);
  const [frequency, setFrequency] = useState("M");
  const [periodEnd, setPeriodEnd] = useState("2026");
  const [data, setData] = useState<Series | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const reset = () => { request.current?.abort(); setData(null); setError(""); setLoading(false); };
  const query = async () => {
    request.current?.abort();
    const controller = new AbortController(); request.current = controller;
    setLoading(true); setError(""); setData(null);
    const path = mode === "unctad" ? "/unctad/transport" : `/eurostat/${mode}`;
    const params = mode === "airport" ? { airport: code.trim(), kind: metric, frequency }
      : mode === "port" ? { port: code.trim(), kind: metric, period_end: Number(periodEnd) }
      : { country: code.trim(), kind: metric === "median-time" ? "port" : "fleet", metric };
    try {
      const response = await apiClient.get<Series>(path, { params, signal: controller.signal, timeout: 100000 });
      if (!controller.signal.aborted) setData(response.data);
    } catch {
      if (!controller.signal.aborted) setError(tx("transportSourcesQueryFailed"));
    } finally { if (!controller.signal.aborted) setLoading(false); }
  };
  return <section style={{ borderTop: "1px solid var(--border)", marginTop: 12, paddingTop: 10, fontSize: 11 }}>
    <div className="section-label">{title}</div>
    <div style={{ color: "var(--text-3)", margin: "6px 0", lineHeight: 1.6 }}>
      {mode === "airport" ? tx("transportSourcesHintAirport") : mode === "port" ? tx("transportSourcesHintPort") : tx("transportSourcesHintUnctad")}
    </div>
    <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
      <input aria-label={tx("transportSourcesAriaEntity", { title })} value={code} maxLength={16} onChange={(e) => { reset(); setCode(e.target.value); }} style={{ ...control, flex: 1 }} />
      <select aria-label={tx("transportSourcesAriaMetric", { title })} value={metric} onChange={(e) => { reset(); setMetric(e.target.value); }} style={control}>
        {options[mode].map(([value, label]) => <option value={value} key={value}>{tx(label)}</option>)}
      </select>
      {mode === "airport" && <select aria-label={tx("transportSourcesAriaFrequency")} value={frequency} onChange={(e) => { reset(); setFrequency(e.target.value); }} style={control}>
        <option value="M">{tx("transportSourcesFreqMonthly")}</option><option value="Q">{tx("transportSourcesFreqQuarterly")}</option><option value="A">{tx("transportSourcesFreqAnnual")}</option>
      </select>}
      {mode === "port" && metric === "containers" && <select aria-label={tx("transportSourcesAriaSlice")} value={periodEnd} onChange={(e) => { reset(); setPeriodEnd(e.target.value); }} style={control}>
        {Array.from({ length: 10 }, (_, i) => 2026 - i * 2).map((y) => <option value={y} key={y}>{y - 1}–{y}</option>)}
      </select>}
      <button disabled={loading || !code.trim()} onClick={() => void query()} style={{ ...control, color: "var(--accent-hi)", cursor: "pointer" }}>{loading ? tx("transportSourcesQuerying") : tx("transportSourcesQuery")}</button>
    </div>
    {error && <p role="alert" style={{ color: "var(--critical)" }}>{error}</p>}
    {data && <>
      <p style={{ color: "var(--text-3)" }}>{data.label || data.labels?.rep_airp || data.labels?.rep_mar || code} · {data.dataset} · {data.unit_label}</p>
      {data.time.length === 0 ? <p>{tx("transportSourcesNoRecords")}</p> : <table style={{ width: "100%", borderCollapse: "collapse", color: "var(--text-1)" }}>
        <thead><tr><th style={{ textAlign: "left" }}>{tx("transportSourcesReportPeriod")}</th><th style={{ textAlign: "right" }}>{tx("transportSourcesValue", { unit: data.unit_label })}</th></tr></thead>
        <tbody>{data.time.slice(-12).map((period, i) => {
          const value = data.values[data.time.length - Math.min(12, data.time.length) + i];
          return <tr key={period}><td style={{ padding: "4px 0", borderBottom: "1px solid var(--border-2)" }}>{period}</td><td style={{ textAlign: "right", fontFamily: "var(--font-mono)" }}>{value == null ? "—" : value.toLocaleString("zh-CN", { maximumFractionDigits: 3 })}</td></tr>;
        })}</tbody>
      </table>}
      <p style={{ color: "var(--text-3)", lineHeight: 1.7 }}>{tx("transportSourcesRecentNote")}{data.note}<br />{data.attribution}</p>
    </>}
  </section>;
}
