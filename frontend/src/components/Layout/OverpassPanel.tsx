/**
 * OSM 即时查询面板（对标 overpass-turbo）：
 *  - 预设按钮快速生成 Overpass QL，或自行编辑
 *  - 在当前视野执行 → 结果写入 dataStore.overpass，由 OverpassLayer 渲染
 *  - 支持导出 GeoJSON（对标 FacilMap 导出）
 */

import { useState } from "react";
import { useMap } from "../MapView/MapView";
import { useDataStore } from "../../store/dataStore";

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

// 预设：{{bbox}} 会被替换为当前视野 (south,west,north,east)
const PRESETS: { name: string; q: string }[] = [
  { name: "医院", q: `node["amenity"="hospital"]({{bbox}});way["amenity"="hospital"]({{bbox}});` },
  { name: "加油站", q: `node["amenity"="fuel"]({{bbox}});` },
  { name: "警察局", q: `node["amenity"="police"]({{bbox}});way["amenity"="police"]({{bbox}});` },
  { name: "学校", q: `node["amenity"="school"]({{bbox}});way["amenity"="school"]({{bbox}});` },
  { name: "手机基站", q: `node["man_made"="mast"]["tower:type"="communication"]({{bbox}});node["communication:mobile_phone"="yes"]({{bbox}});` },
  { name: "军事区", q: `way["landuse"="military"]({{bbox}});node["military"]({{bbox}});way["military"]({{bbox}});` },
  { name: "电力塔", q: `node["power"="tower"]({{bbox}});` },
  { name: "银行/ATM", q: `node["amenity"~"bank|atm"]({{bbox}});` },
  { name: "充电桩", q: `node["amenity"="charging_station"]({{bbox}});` },
  { name: "监控摄像头", q: `node["man_made"="surveillance"]({{bbox}});` },
];

const HEAD = "[out:json][timeout:25];\n(";
const TAIL = "\n);\nout geom;";

export default function OverpassPanel() {
  const map = useMap();
  const setOverpass = useDataStore((s) => s.setOverpass);
  const overpass = useDataStore((s) => s.overpass);
  const [body, setBody] = useState(PRESETS[0].q);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [count, setCount] = useState<number | null>(null);

  const run = async () => {
    if (!map) return;
    const b = map.getBounds();
    const bbox = `${b.getSouth().toFixed(5)},${b.getWest().toFixed(5)},${b.getNorth().toFixed(5)},${b.getEast().toFixed(5)}`;
    const query = HEAD + body.replace(/\{\{bbox\}\}/g, bbox) + TAIL;
    setLoading(true); setError(""); setCount(null);
    try {
      const r = await fetch(`${API}/osint/overpass`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query }),
      });
      const j = await r.json();
      if (j.error) { setError(j.error); setOverpass(null); }
      else { setOverpass(j); setCount(j.features?.length ?? 0); }
    } catch {
      setError("查询失败，请稍后重试"); setOverpass(null);
    } finally { setLoading(false); }
  };

  const clear = () => { setOverpass(null); setCount(null); setError(""); };

  const exportGeoJSON = () => {
    if (!overpass) return;
    const blob = new Blob([JSON.stringify(overpass)], { type: "application/geo+json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `ggip-overpass-${Date.now()}.geojson`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div style={{ fontSize: 12 }}>
      <div style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.6, marginBottom: 10 }}>
        即时查询 OpenStreetMap 任意要素（Overpass API）。选预设或自行编辑，在当前地图视野内执行。
      </div>

      <div className="section-label" style={{ marginBottom: 6 }}>预设</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 10 }}>
        {PRESETS.map((p) => (
          <button key={p.name} onClick={() => setBody(p.q)} style={{
            fontSize: 10, padding: "3px 8px", cursor: "pointer",
            border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)",
          }}>{p.name}</button>
        ))}
      </div>

      <div className="section-label" style={{ marginBottom: 6 }}>查询语句（{`{{bbox}}`}=当前视野）</div>
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={5}
        spellCheck={false}
        style={{
          width: "100%", padding: "7px 9px", background: "var(--bg-2)",
          border: "1px solid var(--border-strong)", color: "var(--text-1)",
          fontSize: 11, fontFamily: "var(--font-mono)", resize: "vertical", boxSizing: "border-box",
        }}
      />

      <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
        <button onClick={run} disabled={loading} style={{
          flex: 1, padding: "7px 10px", cursor: "pointer", border: "1px solid var(--accent)",
          background: "var(--accent-dim)", color: "var(--accent-hi)", fontWeight: 700, fontSize: 12,
        }}>{loading ? "查询中…" : "在当前视野执行"}</button>
        <button onClick={clear} title="清除结果" style={{
          padding: "7px 10px", cursor: "pointer", border: "1px solid var(--border-strong)",
          background: "transparent", color: "var(--text-dim)", fontSize: 12,
        }}>清除</button>
      </div>

      {error && <div style={{ color: "var(--red)", fontSize: 11, marginTop: 8 }}>{error}</div>}
      {count != null && !error && (
        <div style={{ marginTop: 10, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span className="section-label">命中 {count} 个要素{count >= 8000 ? "(已截断)" : ""}</span>
          {count > 0 && (
            <button onClick={exportGeoJSON} style={{
              fontSize: 10, padding: "3px 8px", cursor: "pointer",
              border: "1px solid var(--border-2)", background: "transparent", color: "var(--accent-hi)",
            }}>导出 GeoJSON</button>
          )}
        </div>
      )}
    </div>
  );
}
