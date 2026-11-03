/**
 * OSM 即时查询面板（对标 overpass-turbo）：
 *  - 预设按钮快速生成 Overpass QL，或自行编辑
 *  - 在当前视野执行 → 结果写入 dataStore.overpass，由 OverpassLayer 渲染
 *  - 多镜像并行取数，展示各镜像健康状态与命中来源（诚实披露镜像差异）
 *  - 查询历史（本机 localStorage，可重跑/删除/清空）
 *  - 支持导出 GeoJSON / KML
 */

import { useEffect, useState } from "react";
import { useMap } from "../MapView/MapView";
import { useDataStore } from "../../store/dataStore";
import { geojsonToKml } from "../../utils/geoExportFormats";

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

// 镜像状态 → 中文 + 颜色
function mirrorStatusText(s: string): string {
  switch (s) {
    case "ok": return "正常";
    case "empty": return "无结果";
    case "failed": return "失败";
    case "timeout": return "超时";
    case "too_large": return "过大";
    case "pending": return "未等待";
    default: return s;
  }
}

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
const PRESETS: { name: string; q: string }[] = [
  // ── 医疗 / 应急 ──
  { name: "医院", q: `node["amenity"="hospital"]({{bbox}});way["amenity"="hospital"]({{bbox}});` },
  { name: "诊所", q: `node["amenity"="clinic"]({{bbox}});way["amenity"="clinic"]({{bbox}});` },
  { name: "药房", q: `node["amenity"="pharmacy"]({{bbox}});way["amenity"="pharmacy"]({{bbox}});` },
  { name: "消防站", q: `node["amenity"="fire_station"]({{bbox}});way["amenity"="fire_station"]({{bbox}});` },
  // ── 交通 / 出行 ──
  { name: "加油站", q: `node["amenity"="fuel"]({{bbox}});` },
  { name: "充电桩", q: `node["amenity"="charging_station"]({{bbox}});` },
  { name: "公交站", q: `node["highway"="bus_stop"]({{bbox}});` },
  { name: "火车站", q: `node["railway"="station"]({{bbox}});` },
  { name: "停车场", q: `node["amenity"="parking"]({{bbox}});way["amenity"="parking"]({{bbox}});` },
  { name: "自行车停放", q: `node["amenity"="bicycle_parking"]({{bbox}});` },
  // ── 警务 / 安全 ──
  { name: "警察局", q: `node["amenity"="police"]({{bbox}});way["amenity"="police"]({{bbox}});` },
  { name: "军事区", q: `way["landuse"="military"]({{bbox}});node["military"]({{bbox}});way["military"]({{bbox}});` },
  { name: "监控摄像头", q: `node["man_made"="surveillance"]({{bbox}});` },
  // ── 教育 / 文化 ──
  { name: "学校", q: `node["amenity"="school"]({{bbox}});way["amenity"="school"]({{bbox}});` },
  { name: "大学", q: `node["amenity"="university"]({{bbox}});way["amenity"="university"]({{bbox}});` },
  { name: "图书馆", q: `node["amenity"="library"]({{bbox}});way["amenity"="library"]({{bbox}});` },
  { name: "博物馆", q: `node["tourism"="museum"]({{bbox}});way["tourism"="museum"]({{bbox}});` },
  { name: "宗教场所", q: `node["amenity"="place_of_worship"]({{bbox}});way["amenity"="place_of_worship"]({{bbox}});` },
  // ── 生活 / 商业 ──
  { name: "银行/ATM", q: `node["amenity"~"bank|atm"]({{bbox}});` },
  { name: "餐厅", q: `node["amenity"="restaurant"]({{bbox}});way["amenity"="restaurant"]({{bbox}});` },
  { name: "咖啡馆", q: `node["amenity"="cafe"]({{bbox}});` },
  { name: "超市", q: `node["shop"="supermarket"]({{bbox}});way["shop"="supermarket"]({{bbox}});` },
  { name: "便利店", q: `node["shop"="convenience"]({{bbox}});` },
  { name: "酒店", q: `node["tourism"="hotel"]({{bbox}});way["tourism"="hotel"]({{bbox}});` },
  // ── 自然 / 户外 ──
  { name: "公园", q: `way["leisure"="park"]({{bbox}});` },
  { name: "湖泊", q: `way["natural"="water"]["water"="lake"]({{bbox}});` },
  { name: "河流", q: `way["waterway"="river"]({{bbox}});` },
  { name: "山峰", q: `node["natural"="peak"]({{bbox}});` },
  { name: "露营地", q: `node["tourism"="camp_site"]({{bbox}});way["tourism"="camp_site"]({{bbox}});` },
  // ── 基础设施 / 能源 ──
  { name: "电力塔", q: `node["power"="tower"]({{bbox}});` },
  { name: "变电站", q: `node["power"="substation"]({{bbox}});way["power"="substation"]({{bbox}});` },
  { name: "风力发电机", q: `node["generator:source"="wind"]({{bbox}});` },
  { name: "手机基站", q: `node["man_made"="mast"]["tower:type"="communication"]({{bbox}});node["communication:mobile_phone"="yes"]({{bbox}});` },
  { name: "水塔", q: `node["man_made"="water_tower"]({{bbox}});` },
  { name: "通信塔/天线", q: `node["man_made"~"tower|mast|antenna"]({{bbox}});` },
  // ── 公共设施 ──
  { name: "公厕", q: `node["amenity"="toilets"]({{bbox}});` },
  { name: "饮水点", q: `node["amenity"="drinking_water"]({{bbox}});` },
  { name: "垃圾桶", q: `node["amenity"="waste_basket"]({{bbox}});` },
  { name: "邮局", q: `node["amenity"="post_office"]({{bbox}});` },
  // ── 运动 / 休闲 ──
  { name: "运动场", q: `way["leisure"="pitch"]({{bbox}});way["leisure"="stadium"]({{bbox}});` },
  { name: "游乐场", q: `node["leisure"="playground"]({{bbox}});way["leisure"="playground"]({{bbox}});` },
  { name: "游泳池", q: `node["leisure"="swimming_pool"]({{bbox}});way["leisure"="swimming_pool"]({{bbox}});` },
  // ── 建筑 ──
  { name: "建筑轮廓", q: `way["building"]({{bbox}});` },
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
  const [mirrors, setMirrors] = useState<MirrorStatus[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>(loadHistory);

  useEffect(() => { saveHistory(history); }, [history]);

  const run = async () => {
    if (!map) return;
    const b = map.getBounds();
    const bbox = `${b.getSouth().toFixed(5)},${b.getWest().toFixed(5)},${b.getNorth().toFixed(5)},${b.getEast().toFixed(5)}`;
    const query = HEAD + body.replace(/\{\{bbox\}\}/g, bbox) + TAIL;
    setLoading(true); setError(""); setCount(null); setMirrors([]);
    try {
      const r = await fetch(`${API}/osint/overpass`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query }),
      });
      const j = await r.json();
      const meta = j?.meta || {};
      const mirrors = Array.isArray(meta.mirrors) ? meta.mirrors : [];
      if (j.error) {
        setError(j.error); setOverpass(null); setMirrors(mirrors);
      } else {
        setOverpass(j);
        const n = j.features?.length ?? 0;
        setCount(n);
        setMirrors(mirrors);
        // 记录历史（仅在成功时，失败/拒绝不入历史）
        setHistory((h) => [{ q: query, body, count: n, ts: Date.now() }, ...h].slice(0, HISTORY_MAX));
      }
    } catch {
      setError("查询失败，请稍后重试"); setOverpass(null);
    } finally { setLoading(false); }
  };

  const clear = () => { setOverpass(null); setCount(null); setError(""); setMirrors([]); };

  const replay = (entry: HistoryEntry) => {
    // 重跑：用保存的 body（仍含 {{bbox}}），在当前视野重新展开并执行
    setBody(entry.body);
    const b = map?.getBounds();
    if (!b) return;
    const bbox = `${b.getSouth().toFixed(5)},${b.getWest().toFixed(5)},${b.getNorth().toFixed(5)},${b.getEast().toFixed(5)}`;
    const query = HEAD + entry.body.replace(/\{\{bbox\}\}/g, bbox) + TAIL;
    setLoading(true); setError(""); setCount(null); setMirrors([]);
    fetch(`${API}/osint/overpass`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query }),
    }).then((r) => r.json()).then((j) => {
      const meta = j?.meta || {};
      const m = Array.isArray(meta.mirrors) ? meta.mirrors : [];
      if (j.error) { setError(j.error); setOverpass(null); setMirrors(m); }
      else {
        setOverpass(j); setCount(j.features?.length ?? 0); setMirrors(m);
        setHistory((h) => [{ q: query, body: entry.body, count: j.features?.length ?? 0, ts: Date.now() }, ...h].slice(0, HISTORY_MAX));
      }
    }).catch(() => { setError("查询失败，请稍后重试"); setOverpass(null); })
      .finally(() => setLoading(false));
  };

  const removeHistory = (ts: number) => setHistory((h) => h.filter((e) => e.ts !== ts));
  const clearHistory = () => setHistory([]);

  const exportGeoJSON = () => {
    if (!overpass) return;
    const blob = new Blob([JSON.stringify(overpass)], { type: "application/geo+json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `ggip-overpass-${Date.now()}.geojson`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const exportKML = () => {
    if (!overpass || !overpass.features?.length) return;
    // overpass 是标准 GeoJSON.FeatureCollection；geojsonToKml 收兼容的窄几何类型，这里安全转换
    const kml = geojsonToKml(overpass as unknown as Parameters<typeof geojsonToKml>[0], "GGIP Overpass 查询结果");
    const blob = new Blob([kml], { type: "application/vnd.google-earth.kml+xml" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `ggip-overpass-${Date.now()}.kml`;
    a.click();
    URL.revokeObjectURL(a.href);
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
        <div style={{ marginTop: 10, display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
          <span className="section-label">命中 {count} 个要素{count >= 8000 ? "(已截断)" : ""}</span>
          {count > 0 && (
            <span style={{ display: "flex", gap: 6 }}>
              <button onClick={zoomToResults} title="把地图缩放到命中要素的包围盒" style={{
                fontSize: 10, padding: "3px 8px", cursor: "pointer",
                border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)",
              }}>缩放到结果</button>
              <button onClick={exportKML} style={{
                fontSize: 10, padding: "3px 8px", cursor: "pointer",
                border: "1px solid var(--border-2)", background: "transparent", color: "var(--accent-hi)",
              }}>导出 KML</button>
              <button onClick={exportGeoJSON} style={{
                fontSize: 10, padding: "3px 8px", cursor: "pointer",
                border: "1px solid var(--border-2)", background: "transparent", color: "var(--accent-hi)",
              }}>导出 GeoJSON</button>
            </span>
          )}
        </div>
      )}

      {/* 镜像状态：诚实披露每个 Overpass 镜像的实际可用性与本次命中来源 */}
      {mirrors.length > 0 && (
        <div style={{ marginTop: 10 }}>
          <div className="section-label" style={{ marginBottom: 4 }}>数据来源（Overpass 多镜像并行）</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
            {mirrors.map((m) => (
              <div key={m.url} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 10 }}>
                <span style={{ color: "var(--text-3)", fontFamily: "var(--font-mono)", fontSize: 9.5, wordBreak: "break-all", flex: 1, marginRight: 8 }}>{mirrorLabel(m.url)}</span>
                <span style={{ color: mirrorStatusColor(m.status), flexShrink: 0 }}>
                  {mirrorStatusText(m.status)}{m.status === "ok" ? ` · ${m.count}` : ""}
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
            <span className="section-label">查询历史（本机）</span>
            <button onClick={clearHistory} title="清空全部历史" style={{
              fontSize: 9, padding: "2px 6px", cursor: "pointer",
              border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-3)",
            }}>清空</button>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4, maxHeight: 180, overflow: "auto" }}>
            {history.map((e) => (
              <div key={e.ts} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10 }}>
                <button onClick={() => replay(e)} title="在当前视野重跑此查询" style={{
                  flex: 1, textAlign: "left", padding: "4px 8px", cursor: "pointer", overflow: "hidden",
                  border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)",
                  whiteSpace: "nowrap", textOverflow: "ellipsis",
                }}>
                  {e.body.slice(0, 52)}
                  <span style={{ color: "var(--text-3)", marginLeft: 8 }}>命中 {e.count}</span>
                  <span style={{ color: "var(--text-3)", marginLeft: 8, fontSize: 9 }}>
                    {new Date(e.ts).toLocaleTimeString()}
                  </span>
                </button>
                <button onClick={() => removeHistory(e.ts)} title="删除此条" style={{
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
