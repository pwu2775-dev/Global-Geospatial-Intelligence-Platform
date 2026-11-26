import { useEffect, useRef, useState } from "react";
import { FALLBACK_COUNTRIES, fetchMacroCatalog, fetchMacroSeries, macroCountryName, type MacroSeries } from "../../api/macro";
import { exportMacro, formatMetric } from "../Macro/macroUi";
import { useCatalog } from "../../i18n/catalog";
import { P6A_COMMON } from "../../i18n/catalogs/p6aCommon";
import { useLanguage } from "../../i18n";
const metrics = [["rail_freight", "annualMetricRailFreight"], ["rail_passengers", "annualMetricRailPassengers"], ["rail_length", "annualMetricRailLength"], ["air_passengers", "annualMetricAirPassengers"], ["air_freight", "annualMetricAirFreight"], ["container_teu", "annualMetricContainerTeu"]];
const control = { background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", padding: "5px 7px", fontSize: 11 };
/** Query annual statistics independently of live map-layer state. */
export default function AnnualTransportStatistics() {
  const tx = useCatalog(P6A_COMMON, "p6aCommon");
  const language = useLanguage();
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
    try { const result = await fetchMacroSeries(country, indicator, 2010, new Date().getUTCFullYear(), c.signal); if (!c.signal.aborted) { setData(result); if (result.status === "failed") setError(tx("annualSourceRequestFailed")); } }
    catch { if (!c.signal.aborted) setError(tx("annualUnavailable")); }
    finally { if (!c.signal.aborted) setBusy(false); }
  };
  return <section style={{ borderTop: "1px solid var(--border)", paddingTop: 10, marginTop: 12, fontSize: 11 }}>
    <div className="section-label">{tx("annualTitle")}</div>
    <p style={{ color: "var(--text-3)", lineHeight: 1.6 }}>{tx("annualIntro")}</p>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
      <select aria-label={tx("annualRegion")} value={country} style={control} onChange={e => { reset(); setCountry(e.target.value); }}>{countries.filter(c => c.code !== "WLD").map(c => <option key={c.code} value={c.code}>{macroCountryName(c.code, language)}</option>)}</select>
      <select aria-label={tx("annualIndicator")} value={indicator} style={control} onChange={e => { reset(); setIndicator(e.target.value); }}>{metrics.map(([id, label]) => <option key={id} value={id}>{tx(label)}</option>)}</select>
      <button style={control} disabled={busy} onClick={() => void query()}>{busy ? tx("annualQuerying") : tx("annualQuery")}</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {data && data.status !== "failed" && <>
      <p>{data.label} · {data.unit}</p>
      {!data.values.some(v => v != null) ? <p>{tx("annualNoValidRecords")}</p> : <table style={{ width: "100%", borderCollapse: "collapse" }}><thead><tr><th>{tx("annualReportPeriod")}</th><th>{tx("annualValue", { unit: data.unit })}</th></tr></thead><tbody>{data.time.map((t, i) => [t, data.values[i]] as const).filter(([, v]) => v != null).slice(-8).map(([t, v]) => <tr key={t}><td>{t}</td><td style={{ textAlign: "right" }}>{formatMetric(v, data.unit)}</td></tr>)}</tbody></table>}
      <p style={{ color: "var(--text-3)", lineHeight: 1.6 }}>{tx("annualRecentNote", { source: data.source, note: data.note })}</p>
      <button style={control} onClick={() => exportMacro(tx("annualExportFilename", { country, indicator }), [[tx("annualReportPeriod"), tx("annualCsvHeaderRawValue"), tx("annualCsvHeaderUnit"), tx("annualCsvHeaderSource"), tx("annualCsvHeaderScope")], ...data.time.map((t, i) => [t, data.values[i], data.unit, data.source, data.note])])}>{tx("annualExportYearSeries")}</button>
    </>}
  </section>;
}
