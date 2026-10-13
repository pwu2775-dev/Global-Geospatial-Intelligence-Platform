/** 已有 Eurostat/UNCTAD 信源的按需查询；单实体单指标，避免混合分类求和。 */
import { useEffect, useRef, useState } from "react";
import apiClient from "../../api/client";

type Mode = "airport" | "port" | "unctad";
interface Series { dataset: string; time: string[]; values: (number | null)[]; unit_label: string; note: string; attribution: string; label?: string; labels?: Record<string, string> }
const control: React.CSSProperties = { background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", padding: "5px 7px", fontSize: 11, minWidth: 0 };
const options = {
  airport: [["passengers", "承运旅客"], ["freight", "装卸货邮"], ["flights", "商业客运航班"]],
  port: [["containers", "集装箱 TEU"], ["vessels", "到港船次"]],
  unctad: [["ships", "注册商船数量"], ["dwt", "商船载重吨 DWT"], ["gt", "商船总吨 GT"], ["median-time", "在港时间中位数"]],
};

export default function TransportSourceExtensions({ mode }: { mode: Mode }) {
  const title = mode === "airport" ? "Eurostat 机场月度/季度统计" : mode === "port" ? "Eurostat 港口季度统计" : "UNCTAD 商船队与在港绩效";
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
      if (!controller.signal.aborted) setError("查询失败，请检查代码或稍后重试；失败不代表统计值为零。");
    } finally { if (!controller.signal.aborted) setLoading(false); }
  };
  return <section style={{ borderTop: "1px solid var(--border)", marginTop: 12, paddingTop: 10, fontSize: 11 }}>
    <div className="section-label">{title}</div>
    <div style={{ color: "var(--text-3)", margin: "6px 0", lineHeight: 1.6 }}>
      {mode === "airport" ? "机场代码如 DE_EDDF（法兰克福）、FR_LFPG（巴黎）；非实时。" : mode === "port" ? "港口代码如 NL_0NLRTM（鹿特丹）；集装箱采用两年一片的季度表。" : "经济体使用 UN M49：156 中国、840 美国、702 新加坡；不是具体港口代码。"}
    </div>
    <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
      <input aria-label={`${title}实体代码`} value={code} maxLength={16} onChange={(e) => { reset(); setCode(e.target.value); }} style={{ ...control, flex: 1 }} />
      <select aria-label={`${title}指标`} value={metric} onChange={(e) => { reset(); setMetric(e.target.value); }} style={control}>
        {options[mode].map(([value, label]) => <option value={value} key={value}>{label}</option>)}
      </select>
      {mode === "airport" && <select aria-label="机场统计频率" value={frequency} onChange={(e) => { reset(); setFrequency(e.target.value); }} style={control}>
        <option value="M">月度</option><option value="Q">季度</option><option value="A">年度</option>
      </select>}
      {mode === "port" && metric === "containers" && <select aria-label="集装箱统计分片" value={periodEnd} onChange={(e) => { reset(); setPeriodEnd(e.target.value); }} style={control}>
        {Array.from({ length: 10 }, (_, i) => 2026 - i * 2).map((y) => <option value={y} key={y}>{y - 1}–{y}</option>)}
      </select>}
      <button disabled={loading || !code.trim()} onClick={() => void query()} style={{ ...control, color: "var(--accent-hi)", cursor: "pointer" }}>{loading ? "查询中…" : "查询"}</button>
    </div>
    {error && <p role="alert" style={{ color: "var(--critical)" }}>{error}</p>}
    {data && <>
      <p style={{ color: "var(--text-3)" }}>{data.label || data.labels?.rep_airp || data.labels?.rep_mar || code} · {data.dataset} · {data.unit_label}</p>
      {data.time.length === 0 ? <p>该实体暂无对应记录。</p> : <table style={{ width: "100%", borderCollapse: "collapse", color: "var(--text-1)" }}>
        <thead><tr><th style={{ textAlign: "left" }}>报告期</th><th style={{ textAlign: "right" }}>数值（{data.unit_label}）</th></tr></thead>
        <tbody>{data.time.slice(-12).map((period, i) => {
          const value = data.values[data.time.length - Math.min(12, data.time.length) + i];
          return <tr key={period}><td style={{ padding: "4px 0", borderBottom: "1px solid var(--border-2)" }}>{period}</td><td style={{ textAlign: "right", fontFamily: "var(--font-mono)" }}>{value == null ? "—" : value.toLocaleString("zh-CN", { maximumFractionDigits: 3 })}</td></tr>;
        })}</tbody>
      </table>}
      <p style={{ color: "var(--text-3)", lineHeight: 1.7 }}>显示最近最多 12 期；— 表示缺失。{data.note}<br />{data.attribution}</p>
    </>}
  </section>;
}
