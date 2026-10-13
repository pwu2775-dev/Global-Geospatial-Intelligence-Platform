import { useEffect, useRef, useState } from "react";
import { FALLBACK_COUNTRIES, fetchMacroCatalog, fetchMacroSeries, type MacroSeries } from "../../api/macro";
import { exportMacro, formatMetric } from "../Macro/macroUi";
const metrics = [["rail_freight", "铁路货运周转量"], ["rail_passengers", "铁路客运周转量"], ["rail_length", "铁路线路长度"], ["air_passengers", "航空载客量"], ["air_freight", "航空货运周转量"], ["container_teu", "港口集装箱吞吐量"]];
const control = { background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", padding: "5px 7px", fontSize: 11 };
/** Query annual statistics independently of live map-layer state. */
export default function AnnualTransportStatistics() {
  const [countries, setCountries] = useState(FALLBACK_COUNTRIES);
  useEffect(() => { const c = new AbortController(); fetchMacroCatalog(c.signal).then(d => { if (!c.signal.aborted && d.countries.length) setCountries(d.countries); }).catch(() => {}); return () => c.abort(); }, []);
  const [country, setCountry] = useState("CHN"), [indicator, setIndicator] = useState("rail_freight");
  const [data, setData] = useState<MacroSeries | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const reset = () => { request.current?.abort(); setData(null); setError(""); setBusy(false); };
  const query = async () => {
    request.current?.abort(); const c = new AbortController(); request.current = c;
    setBusy(true); setData(null); setError("");
    try { const result = await fetchMacroSeries(country, indicator, 2010, new Date().getUTCFullYear(), c.signal); if (!c.signal.aborted) { setData(result); if (result.status === "failed") setError("信源请求失败，请稍后重试；不是零。"); } }
    catch { if (!c.signal.aborted) setError("年度统计暂不可用，请稍后重试。"); }
    finally { if (!c.signal.aborted) setBusy(false); }
  };
  return <section style={{ borderTop: "1px solid var(--border)", paddingTop: 10, marginTop: 12, fontSize: 11 }}>
    <div className="section-label">年度运输统计 · World Bank WDI</div>
    <p style={{ color: "var(--text-3)", lineHeight: 1.6 }}>铁路、航空与港口历史统计；不与实时车辆数混用。铁路需选择国家，年度数据可能滞后。</p>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
      <select aria-label="年度运输地区" value={country} style={control} onChange={e => { reset(); setCountry(e.target.value); }}>{countries.filter(c => c.code !== "WLD").map(c => <option key={c.code} value={c.code}>{c.name}</option>)}</select>
      <select aria-label="年度运输指标" value={indicator} style={control} onChange={e => { reset(); setIndicator(e.target.value); }}>{metrics.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
      <button style={control} disabled={busy} onClick={() => void query()}>{busy ? "查询中…" : "查询"}</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {data && data.status !== "failed" && <>
      <p>{data.label} · {data.unit}</p>
      {!data.values.some(v => v != null) ? <p>该地区暂无有效记录。</p> : <table style={{ width: "100%", borderCollapse: "collapse" }}><thead><tr><th>报告期</th><th>数值（{data.unit}）</th></tr></thead><tbody>{data.time.map((t, i) => [t, data.values[i]] as const).filter(([, v]) => v != null).slice(-8).map(([t, v]) => <tr key={t}><td>{t}</td><td style={{ textAlign: "right" }}>{formatMetric(v, data.unit)}</td></tr>)}</tbody></table>}
      <p style={{ color: "var(--text-3)", lineHeight: 1.6 }}>{data.source} · {data.note} 表内显示最近最多 8 个有效报告期；导出保留缺失年。</p>
      <button style={control} onClick={() => exportMacro(`GGIP-运输-${country}-${indicator}`, [["报告期", "原始值", "单位", "来源", "口径"], ...data.time.map((t, i) => [t, data.values[i], data.unit, data.source, data.note])])}>导出年序列</button>
    </>}
  </section>;
}
