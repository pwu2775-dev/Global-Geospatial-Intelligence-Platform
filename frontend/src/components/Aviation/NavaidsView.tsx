import { useEffect, useRef, useState } from "react";
import apiClient from "../../api/client";
import { useMapStore } from "../../store/mapStore";

interface Navaid { id: string; ident: string; name: string; type: string; latitude: number; longitude: number; frequency_khz: number | null; dme_channel: string | null; airport: string | null }
const control: React.CSSProperties = { color: "var(--text-1)", background: "var(--bg-2)", border: "1px solid var(--border-2)", padding: 6, fontSize: 11 };
export default function NavaidsView() {
  const [query, setQuery] = useState(""); const [country, setCountry] = useState("CN");
  const [result, setResult] = useState<{ items: Navaid[]; total: number; note: string; stale: boolean } | null>(null);
  const [error, setError] = useState(""); const [loading, setLoading] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const load = async () => {
    request.current?.abort(); const ctl = new AbortController(); request.current = ctl;
    setLoading(true); setError(""); setResult(null);
    try {
      const r = await apiClient.get("/places/navaids", { params: { q: query, country, limit: 100 }, signal: ctl.signal, timeout: 100000 });
      if (!ctl.signal.aborted) setResult(r.data);
    } catch { if (!ctl.signal.aborted) setError("导航设施数据暂不可用，请稍后重试。"); }
    finally { if (!ctl.signal.aborted) setLoading(false); }
  };
  const reset = () => { request.current?.abort(); setResult(null); setLoading(false); setError(""); };
  return <div style={{ fontSize: 11 }}>
    <div className="section-label">OurAirports 导航设施</div>
    <p style={{ color: "var(--text-3)" }}>检索 VOR、DME、NDB 等地面导航设施；国家用两字母代码，留空为全球。</p>
    <div style={{ display: "flex", gap: 5 }}>
      <input aria-label="导航设施国家" value={country} maxLength={2} onChange={(e) => { reset(); setCountry(e.target.value.toUpperCase()); }} style={{ ...control, width: 36 }} />
      <input aria-label="导航设施名称或代码" value={query} onChange={(e) => { reset(); setQuery(e.target.value); }} placeholder="名称、标识或机场代码" style={{ ...control, flex: 1, minWidth: 0 }} />
      <button onClick={() => void load()} disabled={loading} style={control}>{loading ? "加载中…" : "查询"}</button>
    </div>
    {error && <p role="alert" style={{ color: "var(--critical)" }}>{error}</p>}
    {result && <>
      <p style={{ color: "var(--text-3)" }}>共 {result.total} 项，显示前 {result.items.length} 项；细化条件可缩小范围。{result.stale && "当前为缓存副本，上游刷新失败。"}</p>
      {result.items.map((item) => <button key={item.id} onClick={() => {
        const s = useMapStore.getState(); s.flyTo(item.latitude, item.longitude, 12);
        s.setSearchMarker({ lat: item.latitude, lon: item.longitude, label: `${item.ident} · ${item.name}` });
      }} style={{ ...control, display: "block", width: "100%", textAlign: "left", marginBottom: 4, cursor: "pointer" }}>
        <strong>{item.ident} · {item.name}</strong><div style={{ color: "var(--text-3)", marginTop: 3 }}>{item.type} · {item.frequency_khz == null ? "频率未提供" : `${item.frequency_khz} kHz`}{item.dme_channel ? ` · DME ${item.dme_channel}` : ""}{item.airport ? ` · ${item.airport}` : ""}</div>
      </button>)}
      <p style={{ color: "var(--text-3)", lineHeight: 1.7 }}>OurAirports · Public Domain。{result.note}</p>
    </>}
  </div>;
}
