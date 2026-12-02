/**
 * OSM 即时查询面板（对标 overpass-turbo）：
 *  - 预设按钮快速生成 Overpass QL，或自行编辑
 *  - 在当前视野执行 → 结果写入 dataStore.overpass，由 OverpassLayer 渲染
 *  - 多镜像并行取数，展示各镜像健康状态与命中来源（诚实披露镜像差异）
 *  - 查询历史（本机 localStorage，可重跑/删除/清空）
 *  - 支持导出 GeoJSON / KML
 */

import { formatNumber, formatTime, useI18n } from "../../i18n";
import { useCatalog } from "../../i18n/catalog";
import { OVERPASS_TEXT } from "../../i18n/catalogs/overpass";
import { useEffect, useState } from "react";
import { useMap } from "../MapView/MapView";
import { useDataStore } from "../../store/dataStore";
import { geojsonToKml } from "../../utils/geoExportFormats";
import { downloadBlob } from "../../utils/download";
import { isDemo } from "../../demo";
import { demoText } from "../../i18n/catalogs/demo";

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

// 查询历史：本机 localStorage，最多保留 10 条
const HISTORY_KEY = "ggip-overpass-history";
const HISTORY_MAX = 10;

interface HistoryEntry {
  q: string;        // 完整 Overpass QL（含展开后的 bbox）
  body: string;     // 用户可编辑的 body（含 {{bbox}} 占位，便于重跑时替换新视野）
  count: number;
  ts: number;
}

interface MirrorStatus {
  url: string;
  status: string;   // ok / empty / failed / timeout / too_large
  count: number;
}

function loadHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((e) => e && typeof e === "object") : [];
  } catch {
    return [];
  }
}

function saveHistory(list: HistoryEntry[]) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, HISTORY_MAX)));
  } catch { /* 超配额/隐私模式：历史只影响本机体验，静默忽略 */ }
}

// 镜像短名（显示用）
function mirrorLabel(url: string): string {
  const host = (() => { try { return new URL(url).hostname; } catch { return url; } })();
  return host.replace(/^overpass-api\./, "").replace(/^overpass\./, "");
}

// 镜像状态颜色
function mirrorStatusColor(s: string): string {
  switch (s) {
    case "ok": return "var(--normal)";
    case "empty": return "var(--text-muted)";
    case "too_large": return "var(--amber)";
    case "failed":
    case "timeout": return "var(--critical)";
    case "pending": return "var(--text-faint)";
    default: return "var(--text-muted)";
  }
}

// 预设：{{bbox}} 会被替换为当前视野 (south,west,north,east)
export const PRESETS: { id: string; q: string }[] = [
  // ── 医疗 / 应急 ──
  { id: "hospital", q: `node["amenity"="hospital"]({{bbox}});way["amenity"="hospital"]({{bbox}});` },
  { id: "clinic", q: `node["amenity"="clinic"]({{bbox}});way["amenity"="clinic"]({{bbox}});` },
  { id: "pharmacy", q: `node["amenity"="pharmacy"]({{bbox}});way["amenity"="pharmacy"]({{bbox}});` },
  { id: "fireStation", q: `node["amenity"="fire_station"]({{bbox}});way["amenity"="fire_station"]({{bbox}});` },
  // ── 交通 / 出行 ──
  { id: "fuel", q: `node["amenity"="fuel"]({{bbox}});` },
  { id: "charging", q: `node["amenity"="charging_station"]({{bbox}});` },
  { id: "busStop", q: `node["highway"="bus_stop"]({{bbox}});` },
  { id: "railStation", q: `node["railway"="station"]({{bbox}});` },
  { id: "parking", q: `node["amenity"="parking"]({{bbox}});way["amenity"="parking"]({{bbox}});` },
  { id: "bicycleParking", q: `node["amenity"="bicycle_parking"]({{bbox}});` },
  // ── 警务 / 安全 ──
  { id: "police", q: `node["amenity"="police"]({{bbox}});way["amenity"="police"]({{bbox}});` },
  { id: "military", q: `way["landuse"="military"]({{bbox}});node["military"]({{bbox}});way["military"]({{bbox}});` },
  { id: "surveillance", q: `node["man_made"="surveillance"]({{bbox}});` },
  // ── 教育 / 文化 ──
  { id: "school", q: `node["amenity"="school"]({{bbox}});way["amenity"="school"]({{bbox}});` },
  { id: "university", q: `node["amenity"="university"]({{bbox}});way["amenity"="university"]({{bbox}});` },
  { id: "library", q: `node["amenity"="library"]({{bbox}});way["amenity"="library"]({{bbox}});` },
  { id: "museum", q: `node["tourism"="museum"]({{bbox}});way["tourism"="museum"]({{bbox}});` },
  { id: "worship", q: `node["amenity"="place_of_worship"]({{bbox}});way["amenity"="place_of_worship"]({{bbox}});` },
  // ── 生活 / 商业 ──
  { id: "bank", q: `node["amenity"~"bank|atm"]({{bbox}});` },
  { id: "restaurant", q: `node["amenity"="restaurant"]({{bbox}});way["amenity"="restaurant"]({{bbox}});` },
  { id: "cafe", q: `node["amenity"="cafe"]({{bbox}});` },
  { id: "supermarket", q: `node["shop"="supermarket"]({{bbox}});way["shop"="supermarket"]({{bbox}});` },
  { id: "convenience", q: `node["shop"="convenience"]({{bbox}});` },
  { id: "hotel", q: `node["tourism"="hotel"]({{bbox}});way["tourism"="hotel"]({{bbox}});` },
  // ── 自然 / 户外 ──
  { id: "park", q: `way["leisure"="park"]({{bbox}});` },
  { id: "lake", q: `way["natural"="water"]["water"="lake"]({{bbox}});` },
  { id: "river", q: `way["waterway"="river"]({{bbox}});` },
  { id: "peak", q: `node["natural"="peak"]({{bbox}});` },
  { id: "camping", q: `node["tourism"="camp_site"]({{bbox}});way["tourism"="camp_site"]({{bbox}});` },
  // ── 基础设施 / 能源 ──
  { id: "powerTower", q: `node["power"="tower"]({{bbox}});` },
  { id: "substation", q: `node["power"="substation"]({{bbox}});way["power"="substation"]({{bbox}});` },
  { id: "windTurbine", q: `node["generator:source"="wind"]({{bbox}});` },
  { id: "mobileMast", q: `node["man_made"="mast"]["tower:type"="communication"]({{bbox}});node["communication:mobile_phone"="yes"]({{bbox}});` },
  { id: "waterTower", q: `node["man_made"="water_tower"]({{bbox}});` },
  { id: "antenna", q: `node["man_made"~"tower|mast|antenna"]({{bbox}});` },
  // ── 公共设施 ──
  { id: "toilets", q: `node["amenity"="toilets"]({{bbox}});` },
  { id: "drinkingWater", q: `node["amenity"="drinking_water"]({{bbox}});` },
  { id: "wasteBasket", q: `node["amenity"="waste_basket"]({{bbox}});` },
  { id: "postOffice", q: `node["amenity"="post_office"]({{bbox}});` },
  // ── 运动 / 休闲 ──
  { id: "sportsPitch", q: `way["leisure"="pitch"]({{bbox}});way["leisure"="stadium"]({{bbox}});` },
  { id: "playground", q: `node["leisure"="playground"]({{bbox}});way["leisure"="playground"]({{bbox}});` },
  { id: "swimmingPool", q: `node["leisure"="swimming_pool"]({{bbox}});way["leisure"="swimming_pool"]({{bbox}});` },
  // ── 建筑 ──
  { id: "building", q: `way["building"]({{bbox}});` },
];

const HEAD = "[out:json][timeout:25];\n(";
const TAIL = "\n);\nout geom;";

export default function OverpassPanel() {
  const { language } = useI18n();
  const tx = useCatalog(OVERPASS_TEXT, "overpass");
  const countText = (value: number) => formatNumber(value, language);
  const map = useMap();
  const setOverpass = useDataStore((s) => s.setOverpass);
  const overpass = useDataStore((s) => s.overpass);
  const [body, setBody] = useState(PRESETS[0].q);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ code: string; detail?: string } | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const [mirrors, setMirrors] = useState<MirrorStatus[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>(loadHistory);

  useEffect(() => { saveHistory(history); }, [history]);

  const run = async () => {
    if (!map) return;
    const b = map.getBounds();
    const bbox = `${b.getSouth().toFixed(5)},${b.getWest().toFixed(5)},${b.getNorth().toFixed(5)},${b.getEast().toFixed(5)}`;
    const query = HEAD + body.replace(/\{\{bbox\}\}/g, bbox) + TAIL;
    setLoading(true); setError(null); setCount(null); setMirrors([]);
    try {
      const r = await fetch(`${API}/osint/overpass`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query }),
      });
      const j = await r.json();
      const meta = j?.meta || {};
      const mirrors = Array.isArray(meta.mirrors) ? meta.mirrors : [];
      if (j.error) {
        if (!demoFail()) setError({ code: j.error_code ?? "upstream", detail: j.error }); setOverpass(null); setMirrors(mirrors);
      } else {
        setOverpass(j);
        const n = j.features?.length ?? 0;
        setCount(n);
        setMirrors(mirrors);
        // 记录历史（仅在成功时，失败/拒绝不入历史）
        setHistory((h) => [{ q: query, body, count: n, ts: Date.now() }, ...h].slice(0, HISTORY_MAX));
      }
    } catch {
      if (!demoFail()) setError({ code: "failed" }); setOverpass(null);
    } finally { setLoading(false); }
  };

  const clear = () => { setOverpass(null); setCount(null); setError(null); setMirrors([]); };

  /** 演示模式一律 503：不叫用户重试，直接说明在线演示不提供此查询。返回是否已按演示处理。 */
  const demoFail = (): boolean => {
    if (!isDemo) return false;
    setError({ code: "failed", detail: demoText("unavailableQuery") ?? "" });
    return true;
  };

  const replay = (entry: HistoryEntry) => {
    // 重跑：用保存的 body（仍含 {{bbox}}），在当前视野重新展开并执行
    setBody(entry.body);
    const b = map?.getBounds();
    if (!b) return;
    const bbox = `${b.getSouth().toFixed(5)},${b.getWest().toFixed(5)},${b.getNorth().toFixed(5)},${b.getEast().toFixed(5)}`;
    const query = HEAD + entry.body.replace(/\{\{bbox\}\}/g, bbox) + TAIL;
    setLoading(true); setError(null); setCount(null); setMirrors([]);
    fetch(`${API}/osint/overpass`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query }),
    }).then((r) => r.json()).then((j) => {
      const meta = j?.meta || {};
      const m = Array.isArray(meta.mirrors) ? meta.mirrors : [];
      if (j.error) { if (!demoFail()) setError({ code: j.error_code ?? "upstream", detail: j.error }); setOverpass(null); setMirrors(m); }
      else {
        setOverpass(j); setCount(j.features?.length ?? 0); setMirrors(m);
        setHistory((h) => [{ q: query, body: entry.body, count: j.features?.length ?? 0, ts: Date.now() }, ...h].slice(0, HISTORY_MAX));
      }
    }).catch(() => { if (!demoFail()) setError({ code: "failed" }); setOverpass(null); })
      .finally(() => setLoading(false));
  };

  const removeHistory = (ts: number) => setHistory((h) => h.filter((e) => e.ts !== ts));
  const clearHistory = () => setHistory([]);

  const exportGeoJSON = () => {
    if (!overpass) return;
    downloadBlob(new Blob([JSON.stringify(overpass)], { type: "application/geo+json" }), `ggip-overpass-${Date.now()}.geojson`);
  };

  const exportKML = () => {
    if (!overpass || !overpass.features?.length) return;
    // overpass 是标准 GeoJSON.FeatureCollection；geojsonToKml 收兼容的窄几何类型，这里安全转换
    const kml = geojsonToKml(overpass as unknown as Parameters<typeof geojsonToKml>[0], tx("exportName"));
    downloadBlob(new Blob([kml], { type: "application/vnd.google-earth.kml+xml" }), `ggip-overpass-${Date.now()}.kml`);
  };

  // 缩放到命中要素的包围盒（结果可能散落在视野各处，一眼看不到）
  const zoomToResults = () => {
    if (!map || !overpass || !overpass.features?.length) return;
    let w = 180, s = 90, e = -180, n = -90;
    const points: [number, number][] = [];
    // 递归把任意深度嵌套的坐标数组里的 [lon,lat] 数字对收出来
    const collect = (node: unknown): void => {
      if (!Array.isArray(node)) return;
      if (typeof node[0] === "number" && typeof node[1] === "number") {
        points.push([node[0], node[1]]);
        return;
      }
      for (const child of node) collect(child);
    };
    for (const f of overpass.features) {
      collect((f as GeoJSON.Feature).geometry);
    }
    for (const [lon, lat] of points) {
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
      if (lon < w) w = lon; if (lon > e) e = lon;
      if (lat < s) s = lat; if (lat > n) n = lat;
    }
    if (!points.length || e < w || n < s) return;
    if (Math.abs(e - w) < 1e-6 && Math.abs(n - s) < 1e-6) {
      map.flyTo({ center: [w, s], zoom: 15 });           // 单点：直接飞过去
    } else {
      map.fitBounds([[w, s], [e, n]], { padding: 60, maxZoom: 15, duration: 1200 });
    }
  };

  return (
    <div style={{ fontSize: 12 }}>
      <div style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.6, marginBottom: 10 }}>
        {tx("intro")}
      </div>

      <div className="section-label" style={{ marginBottom: 6 }}>{tx("presets")}</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 10 }}>
        {PRESETS.map((p) => (
          <button key={p.id} onClick={() => setBody(p.q)} style={{
            fontSize: 10, padding: "3px 8px", cursor: "pointer",
            border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)",
          }}>{tx(`preset.${p.id}`)}</button>
        ))}
      </div>

      <div className="section-label" style={{ marginBottom: 6 }}>{tx("queryLabel", { bboxToken: "{{bbox}}" })}</div>
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={5}
        aria-label={tx("queryInput")}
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
        }}>{loading ? tx("loading") : tx("run")}</button>
        <button onClick={clear} title={tx("clearTitle")} style={{
          padding: "7px 10px", cursor: "pointer", border: "1px solid var(--border-strong)",
          background: "transparent", color: "var(--text-dim)", fontSize: 12,
        }}>{tx("clear")}</button>
      </div>

      {error && <div style={{ color: "var(--red)", fontSize: 11, marginTop: 8 }}>{language === "zh-CN" && error.detail ? error.detail : tx(error.code)}</div>}
      {count != null && !error && (
        <div style={{ marginTop: 10, display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
          <span className="section-label">{tx("count", { count: countText(count) })}{count >= 8000 ? tx("truncated") : ""}</span>
          {count > 0 && (
            <span style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              <button onClick={zoomToResults} title={tx("zoomTitle")} style={{
                fontSize: 10, padding: "3px 8px", cursor: "pointer",
                border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)",
              }}>{tx("zoom")}</button>
              <button onClick={exportKML} style={{
                fontSize: 10, padding: "3px 8px", cursor: "pointer",
                border: "1px solid var(--border-2)", background: "transparent", color: "var(--accent-hi)",
              }}>{tx("kml")}</button>
              <button onClick={exportGeoJSON} style={{
                fontSize: 10, padding: "3px 8px", cursor: "pointer",
                border: "1px solid var(--border-2)", background: "transparent", color: "var(--accent-hi)",
              }}>{tx("geojson")}</button>
            </span>
          )}
        </div>
      )}

      {/* 镜像状态：诚实披露每个 Overpass 镜像的实际可用性与本次命中来源 */}
      {mirrors.length > 0 && (
        <div style={{ marginTop: 10 }}>
          <div className="section-label" style={{ marginBottom: 4 }}>{tx("sources")}</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
            {mirrors.map((m) => (
              <div key={m.url} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 10 }}>
                <span style={{ color: "var(--text-3)", fontFamily: "var(--font-mono)", fontSize: 9.5, wordBreak: "break-all", flex: 1, marginRight: 8 }}>{mirrorLabel(m.url)}</span>
                <span style={{ color: mirrorStatusColor(m.status), flexShrink: 0 }}>
                  {OVERPASS_TEXT[`mirror.${m.status}`] ? tx(`mirror.${m.status}`) : m.status}{m.status === "ok" ? ` · ${countText(m.count)}` : ""}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 查询历史（本机） */}
      {history.length > 0 && (
        <div style={{ marginTop: 14, borderTop: "1px solid var(--border-2)", paddingTop: 10 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <span className="section-label">{tx("history")}</span>
            <button onClick={clearHistory} title={tx("clearHistoryTitle")} style={{
              fontSize: 9, padding: "2px 6px", cursor: "pointer",
              border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-3)",
            }}>{tx("clearHistory")}</button>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4, maxHeight: 180, overflow: "auto" }}>
            {history.map((e) => (
              <div key={e.ts} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10 }}>
                <button onClick={() => replay(e)} title={tx("rerun")} style={{
                  flex: 1, textAlign: "left", padding: "4px 8px", cursor: "pointer", overflow: "hidden",
                  border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)",
                  whiteSpace: "nowrap", textOverflow: "ellipsis",
                }}>
                  {e.body.slice(0, 52)}
                  <span style={{ color: "var(--text-3)", marginLeft: 8 }}>{tx("historyCount", { count: countText(e.count) })}</span>
                  <span style={{ color: "var(--text-3)", marginLeft: 8, fontSize: 9 }}>
                    {formatTime(e.ts, language)}
                  </span>
                </button>
                <button onClick={() => removeHistory(e.ts)} title={tx("removeHistory")} style={{
                  flexShrink: 0, padding: "4px 6px", cursor: "pointer",
                  border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-3)",
                }}>✕</button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
