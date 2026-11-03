/**
 * 统计分析面板——密度分析 + 设施覆盖分析的控制与实时统计读数。
 * 图层本体（DensityGrid / CoverageBuffers）挂在 MapWorkspace 里持续渲染，
 * 这里只是控制它们的参数并把计算结果如实、完整地念出来。
 */

import { useState } from "react";
import { LayoutGrid, Radar, Network, Satellite, TriangleAlert, Eye, TrainFront } from "lucide-react";
import {
  useAnalysisStore,
  type DensitySource, type CoverageFacility, type ConflictDomain, type ViewshedPrecision,
} from "../../store/analysisStore";
import { useMapStore } from "../../store/mapStore";
import { useSentinel2Store } from "../../store/sentinel2Store";
import { useCbers4aStore } from "../../store/cbers4aStore";
import { useVantorStore } from "../../store/vantorStore";
import { useTransitStore } from "../../store/transitStore";
import { useMap } from "../MapView/MapView";
import apiClient from "../../api/client";
import { safeUrl } from "../../utils/html";
import type { Cbers4aScene, Sentinel2Scene, TransitFeed, VantorAcquisition, VantorEvent } from "../../types";
import type { OoniCategory, OoniCounts, OoniDetailTab, OoniWindow } from "../../api/ooni";
import OoniTrendChart from "./OoniTrendChart";
import TransportSection from "./TransportSection";
import AviationWeatherSection from "./AviationWeatherSection";
import AstroSection from "./AstroSection";
import UrbanThermalSection from "./UrbanThermalSection";
import BiodiversitySection from "./BiodiversitySection";
import HydrologySection from "./HydrologySection";
import PopulationSection from "./PopulationSection";
import GadmSection from "./GadmSection";
import UcdpSection from "./UcdpSection";
import OpenAQSection from "./OpenAQSection";
import OpenCageSection from "./OpenCageSection";
import GeoNamesSection from "./GeoNamesSection";

const segBtn = (active: boolean): React.CSSProperties => ({
  flex: 1, padding: "6px 4px", fontSize: 11, cursor: "pointer",
  fontWeight: active ? 700 : 400,
  border: `1px solid ${active ? "var(--accent)" : "var(--border-2)"}`,
  background: active ? "var(--accent-dim)" : "transparent",
  color: active ? "var(--accent-hi)" : "var(--text-2)",
});

function Toggle({ label, sub, checked, onChange }: { label: string; sub: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", gap: 10, padding: "6px 0" }}>
      <div>
        <div style={{ fontSize: 12, color: "var(--text-1)" }}>{label}</div>
        <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 1 }}>{sub}</div>
      </div>
      <div className="toggle-switch" style={{ flexShrink: 0 }}>
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="toggle-slider" />
      </div>
    </label>
  );
}

function StatRow({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, padding: "3px 0" }}>
      <span style={{ color: "var(--text-3)" }}>{label}</span>
      <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)" }}>{value}</span>
    </div>
  );
}

function Hint({ text }: { text: string }) {
  return (
    <div style={{ fontSize: 10, lineHeight: 1.6, color: "var(--elevated)", borderLeft: "2px solid var(--elevated)", paddingLeft: 6, marginTop: 6 }}>
      {text}
    </div>
  );
}

function dateDaysAgo(days: number) {
  const value = new Date();
  value.setUTCDate(value.getUTCDate() - days);
  return value.toISOString().slice(0, 10);
}

function geometryBounds(geometry: GeoJSON.Geometry): [[number, number], [number, number]] | null {
  const values: [number, number][] = [];
  const visit = (value: unknown) => {
    if (!Array.isArray(value)) return;
    if (typeof value[0] === "number" && typeof value[1] === "number") values.push([value[0], value[1]]);
    else value.forEach(visit);
  };
  visit((geometry as GeoJSON.Geometry & { coordinates?: unknown }).coordinates);
  if (!values.length) return null;
  return [[Math.min(...values.map((p) => p[0])), Math.min(...values.map((p) => p[1]))],
    [Math.max(...values.map((p) => p[0])), Math.max(...values.map((p) => p[1]))]];
}

function Sentinel2Section() {
  const map = useMap();
  const scenes = useSentinel2Store((s) => s.scenes);
  const setScenes = useSentinel2Store((s) => s.setScenes);
  const active = useMapStore((s) => s.activeLayerIds.has("osint-sentinel2-scenes"));
  const toggleLayer = useMapStore((s) => s.toggleLayer);
  const [start, setStart] = useState(() => dateDaysAgo(14));
  const [end, setEnd] = useState(() => dateDaysAgo(0));
  const [maxCloud, setMaxCloud] = useState(40);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [beforeId, setBeforeId] = useState<string | null>(null);
  const [afterId, setAfterId] = useState<string | null>(null);

  const search = async () => {
    if (!map) { setError("地图尚未就绪，无法读取当前视口"); return; }
    const bounds = map.getBounds();
    setLoading(true); setError("");
    try {
      const { data } = await apiClient.get<{ scenes: Sentinel2Scene[] }>("/humanitarian/sentinel2-scenes", {
        params: { south: bounds.getSouth(), west: bounds.getWest(), north: bounds.getNorth(), east: bounds.getEast(), start, end, max_cloud: maxCloud },
      });
      setScenes(data.scenes || []);
      if (!active) toggleLayer("osint-sentinel2-scenes");
    } catch (err: any) {
      setScenes([]);
      setError(err?.response?.status >= 500 ? "Sentinel-2 场景目录暂不可达，未将空结果当作无影像。" : "检索参数无效，请检查日期范围与当前视口。");
    } finally { setLoading(false); }
  };
  const selected = (id: string | null) => scenes.find((scene) => scene.id === id) ?? null;
  const before = selected(beforeId), after = selected(afterId);
  const choose = (scene: Sentinel2Scene) => {
    if (!beforeId || beforeId === scene.id) setBeforeId(scene.id);
    else if (!afterId || afterId === scene.id) setAfterId(scene.id);
    else setBeforeId(scene.id);
  };
  return <div style={{ marginTop: 20 }}>
    <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}><Satellite size={12} strokeWidth={1.8} />灾后 Sentinel-2 场景</div>
    <div style={{ fontSize: 9, color: "var(--text-3)", lineHeight: 1.55, marginBottom: 7 }}>按真实采集时刻与场景云量检索；不是年度无云合成或 Wayback 发布批次。</div>
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}><label style={{ fontSize: 9, color: "var(--text-3)" }}>开始<input aria-label="Sentinel-2 开始日期" type="date" value={start} max={end} onChange={(e) => setStart(e.target.value)} style={{ width: "100%", marginTop: 2 }} /></label><label style={{ fontSize: 9, color: "var(--text-3)" }}>结束<input aria-label="Sentinel-2 结束日期" type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} style={{ width: "100%", marginTop: 2 }} /></label></div>
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", marginTop: 7 }}><span>最大云量</span><span style={{ fontFamily: "var(--font-mono)", color: "var(--accent-hi)" }}>{maxCloud}%</span></div>
    <input aria-label="Sentinel-2 最大云量" type="range" min={0} max={100} step={5} value={maxCloud} onChange={(e) => setMaxCloud(Number(e.target.value))} style={{ width: "100%", accentColor: "var(--accent-hi)" }} />
    <button onClick={search} disabled={loading} style={{ ...segBtn(false), width: "100%", marginTop: 5 }}>{loading ? "正在检索逐场景目录…" : "检索当前视口场景"}</button>
    {error && <Hint text={error} />}
    {!loading && !error && scenes.length === 0 && <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 8 }}>尚未检索；若近期没有低云场景，结果会在此明确显示为零。</div>}
    {scenes.length > 0 && <div style={{ fontSize: 10, color: "var(--text-2)", marginTop: 8 }}>命中 {scenes.length} 景。点击卡片依次选取灾前、灾后对照；足迹已在地图中显示。</div>}
    {scenes.length > 0 && <div style={{ maxHeight: 220, overflowY: "auto", marginTop: 6, borderTop: "1px solid var(--border)" }}>{scenes.map((scene) => <div key={scene.id} style={{ display: "grid", gridTemplateColumns: "58px 1fr auto", gap: 7, padding: "7px 0", borderBottom: "1px solid var(--border)", cursor: "pointer" }} onClick={() => choose(scene)}>{scene.thumbnail_url ? <img src={safeUrl(scene.thumbnail_url)} alt={`${scene.id} 缩略图`} style={{ width: 58, height: 42, objectFit: "cover", border: "1px solid var(--border)" }} /> : <div style={{ width: 58, height: 42, border: "1px solid var(--border)", color: "var(--text-3)", fontSize: 8, padding: 4 }}>无缩略图</div>}<div style={{ minWidth: 0 }}><div style={{ color: "var(--text-1)", fontFamily: "var(--font-mono)", fontWeight: 700, fontSize: 10 }}>{new Date(scene.captured_at).toLocaleString()}</div><div style={{ color: "var(--info)", fontFamily: "var(--font-mono)", fontWeight: 700, marginTop: 3 }}>云量 {scene.cloud_cover == null ? "未知" : `${scene.cloud_cover.toFixed(1)}%`}</div><div style={{ fontSize: 8, color: "var(--text-3)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{scene.id}</div></div><button onClick={(e) => { e.stopPropagation(); const b = geometryBounds(scene.geometry); if (b && map) map.fitBounds(b, { padding: 60, duration: 600 }); }} style={{ ...segBtn(false), flex: "none", padding: "3px 5px" }}>定位</button></div>)}</div>}
    {(before || after) && <div style={{ marginTop: 8, borderTop: "1px solid var(--border)", paddingTop: 7 }}><div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 5 }}>灾前 / 灾后缩略图对照</div><div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>{([["灾前", before], ["灾后", after]] as const).map(([label, scene]) => <div key={label} style={{ border: "1px solid var(--border-2)", padding: 5, minWidth: 0 }}><div style={{ fontSize: 9, color: "var(--text-3)" }}>{label}</div>{scene ? <><div style={{ color: "var(--text-1)", fontFamily: "var(--font-mono)", fontSize: 9, margin: "3px 0" }}>{new Date(scene.captured_at).toLocaleDateString()} · 云量 {scene.cloud_cover == null ? "未知" : `${scene.cloud_cover.toFixed(1)}%`}</div>{scene.thumbnail_url && <img src={safeUrl(scene.thumbnail_url)} alt={`${label}场景缩略图`} style={{ width: "100%", height: 70, objectFit: "cover" }} />}</> : <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 5 }}>点击场景卡片选择</div>}</div>)}</div></div>}
    <div style={{ fontSize: 8, color: "var(--text-3)", marginTop: 7 }}>{active ? "场景足迹图层已开启。" : "检索后自动显示场景足迹。"} Copernicus Sentinel 数据（经 Element 84 Earth Search）。</div>
  </div>;
}

/**
 * Vantor 事件目录/采集下钻的冷启动耗时可达 40~60 秒，客户端超时（ECONNABORTED）
 * 不等于服务不可达——服务端很可能仍在抓取，重试只会再等一次。若笼统报成
 * "暂不可达" 会误导用户以为后端挂了，参照 [[evacuation-under-hazard]] 里
 * 同类超时误报的修法，这里同样把两者分开说。
 */
function vantorErrorMessage(err: any, subject: string): string {
  const timedOut = err?.code === "ECONNABORTED" || /timeout/i.test(err?.message ?? "");
  if (timedOut) return `${subject}检索超时：首次抓取需现查全部条目，耗时可达一分钟左右，服务端可能仍在计算，稍后重试通常会更快（已缓存）。`;
  if (err?.response?.status >= 500) return `${subject}暂不可达，未将空结果当作无数据。`;
  return "检索参数无效，请检查当前视口。";
}

function Cbers4aSection() {
  const map = useMap();
  const scenes = useCbers4aStore((s) => s.scenes);
  const setScenes = useCbers4aStore((s) => s.setScenes);
  const active = useMapStore((s) => s.activeLayerIds.has("osint-cbers4a-scenes"));
  const toggleLayer = useMapStore((s) => s.toggleLayer);
  const [start, setStart] = useState(() => dateDaysAgo(14));
  const [end, setEnd] = useState(() => dateDaysAgo(0));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const search = async () => {
    if (!map) { setError("地图尚未就绪，无法读取当前视口"); return; }
    const bounds = map.getBounds();
    setLoading(true); setError("");
    try {
      const { data } = await apiClient.get<{ scenes: Cbers4aScene[] }>("/humanitarian/cbers4a-scenes", {
        params: { south: bounds.getSouth(), west: bounds.getWest(), north: bounds.getNorth(), east: bounds.getEast(), start, end },
      });
      setScenes(data.scenes || []);
      if (!active) toggleLayer("osint-cbers4a-scenes");
    } catch (err: any) {
      setScenes([]);
      setError(err?.response?.status >= 500 ? "CBERS-4A/WPM 场景目录暂不可达，未将空结果当作无影像。" : "检索参数无效，请检查日期范围与当前视口。");
    } finally { setLoading(false); }
  };

  return <div style={{ marginTop: 20 }}>
    <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}><Satellite size={12} strokeWidth={1.8} />CBERS-4A/WPM 场景</div>
    <div style={{ fontSize: 9, color: "var(--text-3)", lineHeight: 1.55, marginBottom: 7 }}>CBERS-4A/WPM 逐场景目录 · 2m 分辨率 · 覆盖南美洲（非全球）</div>
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}><label style={{ fontSize: 9, color: "var(--text-3)" }}>开始<input aria-label="CBERS-4A 开始日期" type="date" value={start} max={end} onChange={(e) => setStart(e.target.value)} style={{ width: "100%", marginTop: 2 }} /></label><label style={{ fontSize: 9, color: "var(--text-3)" }}>结束<input aria-label="CBERS-4A 结束日期" type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} style={{ width: "100%", marginTop: 2 }} /></label></div>
    <button onClick={search} disabled={loading} style={{ ...segBtn(false), width: "100%", marginTop: 5 }}>{loading ? "正在检索逐场景目录…" : "检索当前视口场景"}</button>
    {error && <Hint text={error} />}
    {!loading && !error && scenes.length === 0 && <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 8 }}>尚未检索；当前视口或日期范围内没有场景时，会在此明确显示为零。</div>}
    {scenes.length > 0 && <div style={{ fontSize: 10, color: "var(--text-2)", marginTop: 8 }}>命中 {scenes.length} 景；足迹已在地图中显示。</div>}
    {scenes.length > 0 && <div style={{ maxHeight: 220, overflowY: "auto", marginTop: 6, borderTop: "1px solid var(--border)" }}>{scenes.map((scene) => <div key={scene.id} style={{ display: "grid", gridTemplateColumns: "58px 1fr auto", gap: 7, padding: "7px 0", borderBottom: "1px solid var(--border)" }}>{scene.thumbnail_url ? <img src={safeUrl(scene.thumbnail_url)} alt={`${scene.id} 缩略图`} style={{ width: 58, height: 42, objectFit: "cover", border: "1px solid var(--border)" }} /> : <div style={{ width: 58, height: 42, border: "1px solid var(--border)", color: "var(--text-3)", fontSize: 8, padding: 4 }}>无缩略图</div>}<div style={{ minWidth: 0 }}><div style={{ color: "var(--text-1)", fontFamily: "var(--font-mono)", fontWeight: 700, fontSize: 10 }}>{new Date(scene.captured_at).toLocaleString()}</div><div style={{ color: "var(--normal)", fontFamily: "var(--font-mono)", fontWeight: 700, marginTop: 3 }}>云量 {scene.cloud_cover == null ? "—" : `${scene.cloud_cover.toFixed(1)}%`} · GSD {scene.gsd_m == null ? "—" : `${scene.gsd_m}m`}</div><div style={{ fontSize: 8, color: "var(--text-3)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{scene.id}</div></div><button onClick={() => { const b = geometryBounds(scene.geometry); if (b && map) map.fitBounds(b, { padding: 60, duration: 600 }); }} style={{ ...segBtn(false), flex: "none", padding: "3px 5px" }}>定位</button></div>)}</div>}
    <div style={{ fontSize: 8, color: "var(--text-3)", marginTop: 7 }}>{active ? "场景足迹图层已开启。" : "检索后自动显示场景足迹。"} CBERS-4A/WPM 数据由巴西国家空间研究院（INPE）Brazil Data Cube 提供。</div>
  </div>;
}

function VantorSection() {
  const map = useMap();
  const events = useVantorStore((s) => s.events);
  const setEvents = useVantorStore((s) => s.setEvents);
  const selectedEventId = useVantorStore((s) => s.selectedEventId);
  const setSelectedEventId = useVantorStore((s) => s.setSelectedEventId);
  const acquisitions = useVantorStore((s) => s.acquisitions);
  const setAcquisitions = useVantorStore((s) => s.setAcquisitions);
  const acquisitionsFailedCount = useVantorStore((s) => s.acquisitionsFailedCount);
  const setAcquisitionsFailedCount = useVantorStore((s) => s.setAcquisitionsFailedCount);
  const active = useMapStore((s) => s.activeLayerIds.has("osint-vantor-events"));
  const toggleLayer = useMapStore((s) => s.toggleLayer);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const selectedEvent = events.find((event) => event.id === selectedEventId) ?? null;

  const search = async () => {
    if (!map) { setError("地图尚未就绪，无法读取当前视口"); return; }
    const bounds = map.getBounds();
    setLoading(true); setError("");
    try {
      // 54 个事件的目录周缓存过期后要现抓全量（实测约 55~60 秒），远超全局 15s
      // 超时；命中缓存时通常 <200ms。这里按冷启动场景单独放宽超时，而不是调大
      // 全局超时掩盖其它端点的真实卡顿。
      const { data } = await apiClient.get<{ events: VantorEvent[] }>("/humanitarian/vantor-events", {
        params: { south: bounds.getSouth(), west: bounds.getWest(), north: bounds.getNorth(), east: bounds.getEast() },
        timeout: 90000,
      });
      setEvents(data.events || []);
      setSelectedEventId(null);
      setAcquisitions([]);
      setAcquisitionsFailedCount(null);
      if (!active) toggleLayer("osint-vantor-events");
    } catch (err: any) {
      setEvents([]);
      setSelectedEventId(null);
      setAcquisitions([]);
      setAcquisitionsFailedCount(null);
      setError(vantorErrorMessage(err, "Vantor 灾害事件目录"));
    } finally { setLoading(false); }
  };

  const selectEvent = async (event: VantorEvent) => {
    setSelectedEventId(event.id);
    setLoading(true); setError("");
    try {
      // 单事件下钻要现查该事件全部采集（实测 38 条约 38 秒），同样远超全局
      // 15s 超时，即使事件目录本身已缓存。
      const { data } = await apiClient.get<{ acquisitions: VantorAcquisition[]; meta?: { failed_count?: number | null } }>(`/humanitarian/vantor-events/${event.id}/acquisitions`, {
        timeout: 60000,
      });
      setAcquisitions(data.acquisitions || []);
      setAcquisitionsFailedCount(data.meta?.failed_count ?? null);
      if (map) map.fitBounds([[event.bbox[0], event.bbox[1]], [event.bbox[2], event.bbox[3]]], { padding: 60, duration: 600 });
    } catch (err: any) {
      setAcquisitions([]);
      setAcquisitionsFailedCount(null);
      setError(vantorErrorMessage(err, "该 Vantor 事件的采集目录"));
    } finally { setLoading(false); }
  };

  return <div style={{ marginTop: 20 }}>
    <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}><Satellite size={12} strokeWidth={1.8} />Vantor Open Data</div>
    <div style={{ fontSize: 9, color: "var(--text-3)", lineHeight: 1.55, marginBottom: 7 }}>Vantor Open Data Program（原 Maxar Open Data）· 策展式灾害事件目录，非任意范围检索 · CC BY-NC 4.0 非商业授权 · 分辨率 0.3~0.8m，仅覆盖以下已知事件的过境范围</div>
    <button onClick={search} disabled={loading} style={{ ...segBtn(false), width: "100%" }}>{loading && !selectedEventId ? "正在检索事件目录…" : "检索当前视口事件"}</button>
    {error && <Hint text={error} />}
    {!loading && !error && !selectedEventId && events.length === 0 && <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 8 }}>尚未检索；当前视口没有收录事件时，会在此明确显示为零。</div>}
    {!selectedEventId && events.length > 0 && <div style={{ maxHeight: 220, overflowY: "auto", marginTop: 6, borderTop: "1px solid var(--border)" }}>{events.map((event) => <button key={event.id} onClick={() => selectEvent(event)} disabled={loading} style={{ display: "block", width: "100%", padding: "7px 0", border: "none", borderBottom: "1px solid var(--border)", background: "transparent", color: "inherit", cursor: loading ? "wait" : "pointer", textAlign: "left", font: "inherit" }}><div style={{ color: "var(--text-1)", fontWeight: 700, fontSize: 11 }}>{event.title}</div><div style={{ color: "var(--high)", fontFamily: "var(--font-mono)", fontSize: 9, marginTop: 3 }}>{event.date_start} ~ {event.date_end} · {event.acquisition_count} 次采集</div>{event.description && <div style={{ color: "var(--text-3)", fontSize: 9, lineHeight: 1.45, marginTop: 3 }}>{event.description}</div>}</button>)}</div>}
    {selectedEvent && <div style={{ marginTop: 8, borderTop: "1px solid var(--border)", paddingTop: 7 }}><button onClick={() => { setSelectedEventId(null); setError(""); }} style={{ ...segBtn(false), width: "100%" }}>返回事件列表</button><div style={{ fontSize: 10, color: "var(--text-2)", marginTop: 8 }}>{selectedEvent.title}：该事件共 {selectedEvent.acquisition_count} 次采集。</div>{loading && <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 6 }}>正在读取采集目录…</div>}{!loading && !error && !!acquisitionsFailedCount && <Hint text={`${acquisitionsFailedCount} 次采集读取失败，已跳过（未计入下列列表，非该事件真实采集数变少）`} />}{!loading && !error && <div style={{ maxHeight: 180, overflowY: "auto", marginTop: 6 }}>{acquisitions.map((acquisition) => <div key={acquisition.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "6px 0", borderBottom: "1px solid var(--border)", fontSize: 9 }}><div><div style={{ color: "var(--text-1)", fontFamily: "var(--font-mono)" }}>{acquisition.captured_at}</div><div style={{ color: "var(--text-3)", marginTop: 2 }}>GSD {acquisition.gsd_m ?? "—"}{acquisition.gsd_m == null ? "" : "m"}</div></div><a href={acquisition.stac_url} target="_blank" rel="noopener noreferrer" style={{ color: "var(--high)", alignSelf: "center" }}>在 STAC 中查看</a></div>)}</div>}</div>}
    <div style={{ fontSize: 8, color: "var(--text-3)", marginTop: 7 }}>{active ? "事件/采集足迹图层已开启。" : "检索后自动显示事件足迹。"}</div>
  </div>;
}

export function TransitSection() {
  const map = useMap();
  const feeds = useTransitStore((s) => s.feeds);
  const setFeeds = useTransitStore((s) => s.setFeeds);
  const selectedFeedId = useTransitStore((s) => s.selectedFeedId);
  const setSelectedFeedId = useTransitStore((s) => s.setSelectedFeedId);
  const setNetwork = useTransitStore((s) => s.setNetwork);
  const setStops = useTransitStore((s) => s.setStops);
  const setNetworkNote = useTransitStore((s) => s.setNetworkNote);
  const networkNote = useTransitStore((s) => s.networkNote);
  const setVehicles = useTransitStore((s) => s.setVehicles);
  const hasRealtime = useTransitStore((s) => s.hasRealtime);
  const setHasRealtime = useTransitStore((s) => s.setHasRealtime);
  const activeNetwork = useMapStore((s) => s.activeLayerIds.has("transit-network"));
  const activeVehicles = useMapStore((s) => s.activeLayerIds.has("transit-vehicles"));
  const toggleLayer = useMapStore((s) => s.toggleLayer);
  const [loading, setLoading] = useState(false);
  const [networkLoading, setNetworkLoading] = useState(false);
  const [error, setError] = useState("");
  const selectedFeed = feeds.find((feed) => feed.id === selectedFeedId) ?? null;

  const search = async () => {
    if (!map) { setError("地图尚未就绪，无法读取当前视口"); return; }
    const bounds = map.getBounds();
    setLoading(true); setError("");
    try {
      const { data } = await apiClient.get<{ feeds: TransitFeed[]; meta: { configured: boolean } }>(
        "/transport/transit/feeds",
        { params: { south: bounds.getSouth(), west: bounds.getWest(), north: bounds.getNorth(), east: bounds.getEast() } },
      );
      if (data.meta?.configured === false) {
        setFeeds([]);
        setError("未配置 TRANSITLAND_API_KEY，请先在「密钥」面板填写（免费申请）。");
      } else {
        setFeeds(data.feeds || []);
      }
      setSelectedFeedId(null); setNetwork(null); setStops(null); setNetworkNote(null); setVehicles(null); setHasRealtime(false);
    } catch (err: any) {
      setFeeds([]);
      setError(err?.response?.status >= 500 ? "Transitland 检索暂不可达。" : "检索参数无效，请检查当前视口。");
    } finally { setLoading(false); }
  };

  const selectFeed = async (feed: TransitFeed) => {
    setSelectedFeedId(feed.id);
    setNetworkLoading(true); setError(""); setNetwork(null); setStops(null); setNetworkNote(null); setVehicles(null); setHasRealtime(false);
    try {
      const { data } = await apiClient.get("/transport/transit/network", { params: { feed_id: feed.id }, timeout: 60000 });
      if (data.meta?.configured === false) {
        setError("未配置 TRANSITLAND_API_KEY。");
      } else {
        setNetwork(data.routes); setStops(data.stops); setNetworkNote(data.meta?.note ?? null);
        if (!activeNetwork) toggleLayer("transit-network");
        const vr = await apiClient.get("/transport/transit/feed-vehicles", { params: { feed_id: feed.id }, timeout: 30000 });
        const realtime = vr.data?.meta?.has_realtime ?? false;
        setHasRealtime(realtime);
        if (realtime) { setVehicles(vr.data); if (!activeVehicles) toggleLayer("transit-vehicles"); }
      }
    } catch (err: any) {
      setError(err?.response?.status >= 500 ? "该信源的路网数据暂不可达（可能是数据过大或上游故障）。" : "无法读取该信源的路网数据。");
    } finally { setNetworkLoading(false); }
  };

  return <div style={{ marginTop: 20 }}>
    <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}><TrainFront size={12} strokeWidth={1.8} />全球公交/地铁网络</div>
    <div style={{ fontSize: 9, color: "var(--text-3)", lineHeight: 1.55, marginBottom: 7 }}>Transitland 聚合 GTFS 数据 · 能否查到取决于当地是否发布公开数据，不保证覆盖任意城市 · 需 TRANSITLAND_API_KEY</div>
    <button onClick={search} disabled={loading} style={{ ...segBtn(false), width: "100%" }}>{loading ? "正在检索信源…" : "检索当前视口信源"}</button>
    {error && <Hint text={error} />}
    {!loading && !error && !selectedFeedId && feeds.length === 0 && <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 8 }}>尚未检索；当前视口没有收录信源时，会在此明确显示为零。</div>}
    {!selectedFeedId && feeds.length > 0 && <div style={{ maxHeight: 200, overflowY: "auto", marginTop: 6, borderTop: "1px solid var(--border)" }}>{feeds.map((feed) => <button key={feed.id} onClick={() => selectFeed(feed)} disabled={networkLoading} style={{ display: "block", width: "100%", padding: "7px 0", border: "none", borderBottom: "1px solid var(--border)", background: "transparent", color: "inherit", cursor: networkLoading ? "wait" : "pointer", textAlign: "left", font: "inherit" }}><div style={{ color: "var(--text-1)", fontWeight: 700, fontSize: 11 }}>{feed.name ?? feed.id}</div><div style={{ color: "var(--text-3)", fontSize: 9, marginTop: 2 }}>{feed.country ?? "—"} · {feed.id}</div></button>)}</div>}
    {selectedFeed && <div style={{ marginTop: 8, borderTop: "1px solid var(--border)", paddingTop: 7 }}>
      <button onClick={() => { setSelectedFeedId(null); setNetwork(null); setStops(null); setNetworkNote(null); setVehicles(null); setHasRealtime(false); setError(""); }} style={{ ...segBtn(false), width: "100%" }}>返回信源列表</button>
      {networkLoading && <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 6 }}>正在加载路网数据（大城市可能耗时较久）…</div>}
      {!networkLoading && !error && <div style={{ fontSize: 10, color: "var(--text-2)", marginTop: 8 }}>{selectedFeed.name ?? selectedFeed.id}：{hasRealtime ? "含实时车辆位置" : "该信源未发布实时车辆位置，仅显示静态路网"}</div>}
      {networkNote && <div style={{ fontSize: 8, color: "var(--text-3)", marginTop: 4 }}>{networkNote}</div>}
    </div>}
  </div>;
}

function DensitySection() {
  const enabled = useAnalysisStore((s) => s.densityEnabled);
  const source = useAnalysisStore((s) => s.densitySource);
  const cellKm = useAnalysisStore((s) => s.densityCellKm);
  const stats = useAnalysisStore((s) => s.densityStats);
  const setEnabled = useAnalysisStore((s) => s.setDensityEnabled);
  const setSource = useAnalysisStore((s) => s.setDensitySource);
  const setCellKm = useAnalysisStore((s) => s.setDensityCellKm);

  return (
    <div>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}><LayoutGrid size={12} strokeWidth={1.8} />密度分析</div>
      <Toggle label="显示密度网格" sub="按真实公里数切网格，统计当前视野内的目标密度" checked={enabled} onChange={setEnabled} />

      {enabled && (
        <>
          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, marginBottom: 3 }}>数据源</div>
          <div style={{ display: "flex", gap: 1, marginBottom: 8 }}>
            {([["ships", "船舶"], ["aircraft", "航班"], ["both", "两者"]] as [DensitySource, string][]).map(([id, name]) => (
              <button key={id} onClick={() => setSource(id)} style={segBtn(source === id)}>{name}</button>
            ))}
          </div>

          <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>格子边长</div>
          <div style={{ display: "flex", gap: 1, marginBottom: 10 }}>
            {[5, 10, 20, 50].map((km) => (
              <button key={km} onClick={() => setCellKm(km)} style={segBtn(cellKm === km)}>{km}km</button>
            ))}
          </div>

          <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "8px 10px" }}>
            {!stats ? (
              <div style={{ fontSize: 10, color: "var(--text-3)" }}>统计中…</div>
            ) : stats.overflow ? (
              <Hint text={`当前视野在 ${stats.cellKm}km 格子下需要 ${stats.totalCells} 格，超出可渲染上限——放大地图或调大格子边长再看`} />
            ) : (
              <>
                <StatRow label="视野内目标总数" value={`${stats.totalPoints} 个`} />
                <StatRow label="有目标的格子" value={`${stats.cellsWithData} / ${stats.totalCells} 格`} />
                <StatRow label="最高密度格子" value={`${stats.maxCount} 个/格`} />
                <StatRow label="平均密度（有目标的格子）" value={`${stats.avgCount.toFixed(1)} 个/格`} />
                <StatRow label="格子边长" value={`${stats.cellKm} km`} />
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

const FACILITY_LABEL: Record<CoverageFacility, string> = { substations: "变电站", telecom: "通信数据中心" };
const FACILITY_TOGGLE_LABEL: Record<CoverageFacility, string> = { substations: "「输电线网」分组下的「变电站」", telecom: "「基础设施」分组下的「通信网络」" };
const FACILITY_DEFAULT_RADIUS: Record<CoverageFacility, number> = { substations: 5, telecom: 15 };

function CoverageSection() {
  const enabled = useAnalysisStore((s) => s.coverageEnabled);
  const facility = useAnalysisStore((s) => s.coverageFacility);
  const radiusKm = useAnalysisStore((s) => s.coverageRadiusKm);
  const stats = useAnalysisStore((s) => s.coverageStats);
  const setEnabled = useAnalysisStore((s) => s.setCoverageEnabled);
  const setFacility = useAnalysisStore((s) => s.setCoverageFacility);
  const setRadiusKm = useAnalysisStore((s) => s.setCoverageRadiusKm);

  return (
    <div style={{ marginTop: 20 }}>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}><Radar size={12} strokeWidth={1.8} />设施覆盖分析</div>
      <Toggle label="显示服务半径缓冲区" sub="示意性几何缓冲，非官方公布的真实服务范围" checked={enabled} onChange={setEnabled} />

      {enabled && (
        <>
          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, marginBottom: 3 }}>设施类型</div>
          <div style={{ display: "flex", gap: 1, marginBottom: 8 }}>
            {(["substations", "telecom"] as CoverageFacility[]).map((id) => (
              <button key={id} onClick={() => { setFacility(id); setRadiusKm(FACILITY_DEFAULT_RADIUS[id]); }} style={segBtn(facility === id)}>
                {FACILITY_LABEL[id]}
              </button>
            ))}
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>
            <span>服务半径</span>
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{radiusKm} km</span>
          </div>
          <input type="range" min={1} max={30} step={1} value={radiusKm}
            onChange={(e) => setRadiusKm(Number(e.target.value))}
            style={{ width: "100%", accentColor: "var(--accent, #44ff88)", marginBottom: 10 }} />

          <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "8px 10px" }}>
            {!stats ? (
              <div style={{ fontSize: 10, color: "var(--text-3)" }}>统计中…</div>
            ) : !stats.layerActive ? (
              <Hint text={`请先在「图层」面板开启${FACILITY_TOGGLE_LABEL[facility]}图层，否则查不到设施位置`} />
            ) : (
              <>
                <StatRow label="视野内设施数量" value={`${stats.facilityCount} 处`} />
                <StatRow label="服务半径" value={`${stats.radiusKm} km`} />
                <StatRow label="缓冲区总面积" value={`${stats.totalAreaKm2.toLocaleString(undefined, { maximumFractionDigits: 0 })} km²`} />
                {stats.facilityCount > 1 && <Hint text="总面积为各设施缓冲区面积之和，重叠部分未去重，实际覆盖面积会更小" />}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

const CONFLICT_DOMAIN_DEFAULT_CPA_KM: Record<ConflictDomain, number> = { aircraft: 9.3, ships: 1.85 };

function ConflictSection() {
  const map = useMap();
  const enabled = useAnalysisStore((s) => s.conflictEnabled);
  const domain = useAnalysisStore((s) => s.conflictDomain);
  const maxCpaKm = useAnalysisStore((s) => s.conflictMaxCpaKm);
  const maxTcpaMin = useAnalysisStore((s) => s.conflictMaxTcpaMin);
  const stats = useAnalysisStore((s) => s.conflictStats);
  const setEnabled = useAnalysisStore((s) => s.setConflictEnabled);
  const setDomain = useAnalysisStore((s) => s.setConflictDomain);
  const setMaxCpaKm = useAnalysisStore((s) => s.setConflictMaxCpaKm);
  const setMaxTcpaMin = useAnalysisStore((s) => s.setConflictMaxTcpaMin);

  return (
    <div style={{ marginTop: 20 }}>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}><TriangleAlert size={12} strokeWidth={1.8} />会遇冲突预警</div>
      <Toggle label="显示 CPA/TCPA 预警" sub="按当前航向/航速线性外推，找出正在收敛的同域目标对" checked={enabled} onChange={setEnabled} />

      {enabled && (
        <>
          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, marginBottom: 3 }}>比对对象</div>
          <div style={{ display: "flex", gap: 1, marginBottom: 8 }}>
            {([["aircraft", "航班"], ["ships", "船舶"]] as [ConflictDomain, string][]).map(([id, name]) => (
              <button key={id} onClick={() => { setDomain(id); setMaxCpaKm(CONFLICT_DOMAIN_DEFAULT_CPA_KM[id]); }} style={segBtn(domain === id)}>{name}</button>
            ))}
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>
            <span>最近会遇距离阈值</span>
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{maxCpaKm.toFixed(1)} km</span>
          </div>
          <input type="range" min={0.5} max={30} step={0.5} value={maxCpaKm}
            onChange={(e) => setMaxCpaKm(Number(e.target.value))}
            style={{ width: "100%", accentColor: "var(--accent, #44ff88)", marginBottom: 8 }} />

          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>
            <span>预警时间窗口</span>
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{maxTcpaMin} 分钟</span>
          </div>
          <input type="range" min={1} max={60} step={1} value={maxTcpaMin}
            onChange={(e) => setMaxTcpaMin(Number(e.target.value))}
            style={{ width: "100%", accentColor: "var(--accent, #44ff88)", marginBottom: 10 }} />

          <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "8px 10px" }}>
            {!stats ? (
              <div style={{ fontSize: 10, color: "var(--text-3)" }}>统计中…</div>
            ) : stats.overflow ? (
              <Hint text={`当前视野内 ${stats.scannedCount} 个目标，超出两两比对上限——缩小视野或切换比对对象后再看`} />
            ) : (
              <>
                <StatRow label="参与比对目标数" value={`${stats.scannedCount} 个`} />
                <StatRow label="预警目标对" value={`${stats.pairs.length} 组`} />
                {stats.pairs.length === 0 && <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 4 }}>当前阈值内没有正在收敛的目标对</div>}
                {stats.pairs.map((pair) => (
                  <div key={`${pair.aId}-${pair.bId}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, fontSize: 10, padding: "4px 0", borderTop: "1px solid var(--border-2)" }}>
                    <div style={{ minWidth: 0, overflow: "hidden" }}>
                      <div style={{ color: "var(--text-1)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{pair.aLabel} ↔ {pair.bLabel}</div>
                      <div style={{ color: "var(--text-3)", fontFamily: "var(--font-mono)", marginTop: 1 }}>
                        {fmtCpa(pair.cpaMeters)} · {Math.round(pair.tcpaSeconds / 60)} 分钟后
                      </div>
                    </div>
                    <button onClick={() => map?.flyTo({ center: pair.midpoint, zoom: Math.max(map.getZoom(), 8), duration: 800 })}
                      style={{ ...segBtn(false), flex: "none", padding: "3px 6px" }}>定位</button>
                  </div>
                ))}
              </>
            )}
          </div>
          <Hint text="基于当前航向/航速线性外推，不代表真实避让意图或未来机动；仅供态势参考，不构成飞行/航行安全建议。" />
        </>
      )}
    </div>
  );
}

function fmtCpa(meters: number): string {
  return meters >= 1000 ? `${(meters / 1000).toFixed(2)} km` : `${meters.toFixed(0)} m`;
}

const VIEWSHED_PRECISION: Record<ViewshedPrecision, { label: string; rays: number; samples: number }> = {
  low: { label: "低", rays: 36, samples: 16 },
  medium: { label: "中", rays: 72, samples: 24 },
  high: { label: "高", rays: 108, samples: 26 },
};

function ViewshedSection() {
  const map = useMap();
  const enabled = useAnalysisStore((s) => s.viewshedEnabled);
  const precision = useAnalysisStore((s) => s.viewshedPrecision);
  const radiusKm = useAnalysisStore((s) => s.viewshedRadiusKm);
  const observerHeightM = useAnalysisStore((s) => s.viewshedObserverHeightM);
  const targetHeightM = useAnalysisStore((s) => s.viewshedTargetHeightM);
  const result = useAnalysisStore((s) => s.viewshedResult);
  const loading = useAnalysisStore((s) => s.viewshedLoading);
  const error = useAnalysisStore((s) => s.viewshedError);
  const setEnabled = useAnalysisStore((s) => s.setViewshedEnabled);
  const setPrecision = useAnalysisStore((s) => s.setViewshedPrecision);
  const setRadiusKm = useAnalysisStore((s) => s.setViewshedRadiusKm);
  const setObserverHeightM = useAnalysisStore((s) => s.setViewshedObserverHeightM);
  const setTargetHeightM = useAnalysisStore((s) => s.setViewshedTargetHeightM);
  const setResult = useAnalysisStore((s) => s.setViewshedResult);
  const setLoading = useAnalysisStore((s) => s.setViewshedLoading);
  const setError = useAnalysisStore((s) => s.setViewshedError);

  const run = async () => {
    if (!map) { setError("地图尚未就绪"); return; }
    const { lng, lat } = map.getCenter();
    const { rays, samples } = VIEWSHED_PRECISION[precision];
    setLoading(true); setError("");
    try {
      const { data } = await apiClient.get("/osint/viewshed", {
        params: {
          lat, lon: lng, radius_km: radiusKm, rays, samples_per_ray: samples,
          observer_height_m: observerHeightM, target_height_m: targetHeightM,
        },
        timeout: 40000,
      });
      setResult(data);
    } catch (err: any) {
      setResult(null);
      setError(err?.response?.status >= 500 ? "高程信源暂不可达，未把空结果当作无视线遮挡。" : "参数无效或采样密度过高，请调低精度或半径。");
    } finally { setLoading(false); }
  };

  const visibleCount = result?.features.filter((f) => (f.properties as any)?.visible).length ?? 0;

  return (
    <div style={{ marginTop: 20 }}>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}><Eye size={12} strokeWidth={1.8} />通视/视域分析</div>
      <Toggle label="显示视域分析图层" sub="以当前地图中心为观察点，判定周边地形通视范围" checked={enabled} onChange={setEnabled} />

      {enabled && (
        <>
          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, marginBottom: 3 }}>采样精度</div>
          <div style={{ display: "flex", gap: 1, marginBottom: 8 }}>
            {(Object.keys(VIEWSHED_PRECISION) as ViewshedPrecision[]).map((id) => (
              <button key={id} onClick={() => setPrecision(id)} style={segBtn(precision === id)}>{VIEWSHED_PRECISION[id].label}</button>
            ))}
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>
            <span>分析半径</span>
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{radiusKm} km</span>
          </div>
          <input type="range" min={1} max={50} step={1} value={radiusKm}
            onChange={(e) => setRadiusKm(Number(e.target.value))}
            style={{ width: "100%", accentColor: "var(--accent, #44ff88)", marginBottom: 8 }} />

          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>
            <span>观察者高度（地面以上）</span>
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{observerHeightM} m</span>
          </div>
          <input type="range" min={0} max={100} step={0.1} value={observerHeightM}
            onChange={(e) => setObserverHeightM(Number(e.target.value))}
            style={{ width: "100%", accentColor: "var(--accent, #44ff88)", marginBottom: 8 }} />

          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>
            <span>目标高度（地面以上）</span>
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{targetHeightM} m</span>
          </div>
          <input type="range" min={0} max={100} step={0.1} value={targetHeightM}
            onChange={(e) => setTargetHeightM(Number(e.target.value))}
            style={{ width: "100%", accentColor: "var(--accent, #44ff88)", marginBottom: 8 }} />

          <button onClick={run} disabled={loading} style={{ ...segBtn(false), width: "100%", marginBottom: 5 }}>
            {loading ? "正在计算通视范围…" : "以地图中心为观察点运行分析"}
          </button>
          {error && <Hint text={error} />}

          {result && (
            <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "8px 10px", marginTop: 5 }}>
              <StatRow label="观察点地面高程" value={result.meta.observer.ground_elevation != null ? `${result.meta.observer.ground_elevation.toFixed(0)} m` : "—"} />
              <StatRow label="观察点视点高程" value={`${result.meta.observer.eye_elevation.toFixed(1)} m`} />
              <StatRow label="采样点总数" value={`${result.meta.count} 个`} />
              <StatRow label="可见采样点" value={`${visibleCount} 个（${result.meta.count ? Math.round((visibleCount / result.meta.count) * 100) : 0}%）`} />
              <StatRow label="分析半径" value={`${result.meta.radius_km} km`} />
            </div>
          )}
          <Hint text="纯地形几何视线判定(含地球曲率/大气折射修正)，不考虑建筑物、植被或大气能见度遮挡；仅显示逐点可见判定结果，不是封闭轮廓——翻过近处山脊后更远处重新可见的地形会单独标出。" />
        </>
      )}
    </div>
  );
}

function OoniKpis({ counts, countryCount, asnCount }: { counts: OoniCounts; countryCount?: number; asnCount?: number }) {
  const rate = counts.anomaly_rate == null ? "—" : `${(counts.anomaly_rate * 100).toFixed(1)}%`;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", border: "1px solid var(--border-2)", background: "var(--bg-2)", marginTop: 8 }}>
      {[
        [countryCount != null ? countryCount.toLocaleString() : counts.valid_count.toLocaleString(), countryCount != null ? "有数据国家" : "有效测量"],
        [asnCount != null ? asnCount.toLocaleString() : (counts.anomaly_count + counts.confirmed_count).toLocaleString(), asnCount != null ? "覆盖 ASN" : "异常测量"],
        [rate, "异常率"],
      ].map(([value, label], index) => (
        <div key={label} style={{ padding: "7px 6px", borderRight: index < 2 ? "1px solid var(--border-2)" : "none", minWidth: 0 }}>
          <div style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)", fontSize: 14, fontWeight: 700 }}>{value}</div>
          <div style={{ color: "var(--text-3)", fontSize: 8, marginTop: 2 }}>{label}</div>
        </div>
      ))}
    </div>
  );
}

const OONI_CATEGORY: [OoniCategory, string][] = [["web", "网站"], ["im", "即时通信"], ["circumvention", "规避工具"]];
const OONI_WINDOW: [OoniWindow, string][] = [["24h", "24小时"], ["7d", "7天"], ["30d", "30天"]];
const OONI_TABS: [OoniDetailTab, string][] = [["asn", "ASN"], ["tests", "测试类型"], ["domains", "受影响域名"]];

function rankRows<T extends OoniCounts>(rows: T[]) {
  return [...rows].sort((a, b) => (b.anomaly_rate ?? -1) - (a.anomaly_rate ?? -1) || b.valid_count - a.valid_count);
}

function OoniSection() {
  const active = useMapStore((s) => s.activeLayerIds.has("osint-ooni"));
  const toggleLayer = useMapStore((s) => s.toggleLayer);
  const window = useAnalysisStore((s) => s.ooniWindow);
  const category = useAnalysisStore((s) => s.ooniCategory);
  const selected = useAnalysisStore((s) => s.ooniSelectedCountry);
  const tab = useAnalysisStore((s) => s.ooniActiveDetailTab);
  const overview = useAnalysisStore((s) => s.ooniCountries);
  const detail = useAnalysisStore((s) => s.ooniCountryDetail);
  const loading = useAnalysisStore((s) => s.ooniLoading);
  const detailLoading = useAnalysisStore((s) => s.ooniDetailLoading);
  const error = useAnalysisStore((s) => s.ooniError);
  const detailError = useAnalysisStore((s) => s.ooniDetailError);
  const setWindow = useAnalysisStore((s) => s.setOoniWindow);
  const setCategory = useAnalysisStore((s) => s.setOoniCategory);
  const setSelected = useAnalysisStore((s) => s.setOoniSelectedCountry);
  const setTab = useAnalysisStore((s) => s.setOoniActiveDetailTab);

  const tableRows = detail ? tab === "asn" ? rankRows(detail.asns) : tab === "tests" ? rankRows(detail.tests) : rankRows(detail.domains.items) : [];
  const rowName = (row: any) => tab === "asn" ? `AS${row.probe_asn}` : tab === "tests" ? row.test_name : row.domain;

  return (
    <div style={{ marginTop: 20 }}>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}><Network size={12} strokeWidth={1.8} />网络干预分析</div>
      <Toggle label="显示 OONI 国家聚合" sub="国家级公开测量；异常不等于已确认封锁" checked={active} onChange={() => toggleLayer("osint-ooni")} />
      {active && <>
        <div style={{ display: "flex", gap: 1, marginTop: 8 }}>
          {OONI_WINDOW.map(([id, label]) => <button key={id} onClick={() => setWindow(id)} style={segBtn(window === id)}>{label}</button>)}
        </div>
        <div style={{ display: "flex", gap: 1, marginTop: 6 }}>
          {OONI_CATEGORY.map(([id, label]) => <button key={id} onClick={() => setCategory(id)} style={segBtn(category === id)}>{label}</button>)}
        </div>

        {loading && !overview ? <div style={{ fontSize: 10, color: "var(--text-3)", padding: "10px 0" }}>正在聚合 OONI 测量…</div> : null}
        {error ? <Hint text={error} /> : null}
        {overview ? <>
          {overview.meta.stale && <Hint text="OONI 上游暂不可用，当前展示最近一次缓存数据" />}
          {!selected && <>
            <OoniKpis counts={overview.totals} countryCount={overview.totals.country_count} />
            <div style={{ fontSize: 9, color: "var(--text-3)", lineHeight: 1.55, marginTop: 7 }}>
              点击地图国家面查看 ASN、测试类型与趋势。{overview.totals.low_sample_country_count} 个国家样本不足，不参与风险着色。
            </div>
          </>}
        </> : null}

        {selected && <div style={{ marginTop: 9 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--text-1)", fontWeight: 700 }}>{selected} · 国家下钻</span>
            <button onClick={() => setSelected(null)} style={{ border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-3)", cursor: "pointer", fontSize: 9, padding: "3px 6px" }}>返回全球</button>
          </div>
          {detailLoading && !detail ? <div style={{ fontSize: 10, color: "var(--text-3)", padding: "10px 0" }}>正在加载国家详情…</div> : null}
          {detailError ? <Hint text={detailError} /> : null}
          {detail ? <>
            <OoniKpis counts={detail.totals} asnCount={detail.asns.length} />
            <OoniTrendChart rows={detail.daily} />
            <div style={{ display: "flex", gap: 1, marginTop: 8 }}>
              {OONI_TABS.map(([id, label]) => <button key={id} onClick={() => setTab(id)} style={segBtn(tab === id)}>{label}</button>)}
            </div>
            {tab === "domains" && !detail.domains.available ? <Hint text={detail.domains.reason || "当前没有可用的域名聚合"} /> :
              <div style={{ border: "1px solid var(--border-2)", marginTop: 6, maxHeight: 160, overflowY: "auto" }} role="table" aria-label={`OONI ${OONI_TABS.find(([id]) => id === tab)?.[1]}排名`}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 58px 48px", gap: 5, padding: "5px 6px", fontSize: 8, color: "var(--text-3)", borderBottom: "1px solid var(--border-2)" }}><span>项目</span><span>有效</span><span>异常率</span></div>
                {tableRows.slice(0, 20).map((row: any) => <div key={rowName(row)} style={{ display: "grid", gridTemplateColumns: "1fr 58px 48px", gap: 5, padding: "5px 6px", fontSize: 9, borderBottom: "1px solid var(--border)" }}>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "var(--text-2)" }} title={rowName(row)}>{rowName(row)}</span>
                  <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-3)" }}>{row.valid_count.toLocaleString()}</span>
                  <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)" }}>{row.anomaly_rate == null ? "—" : `${(row.anomaly_rate * 100).toFixed(1)}%`}</span>
                </div>)}
              </div>}
          </> : null}
        </div>}

        <div style={{ fontSize: 9, lineHeight: 1.55, color: "var(--text-3)", marginTop: 9, paddingTop: 7, borderTop: "1px solid var(--border)" }}>
          异常可能由网络故障、探针环境或测量误差造成；“已确认”仅采用 OONI 数据状态，GGIP 不自行归因。
          <div style={{ marginTop: 4 }}><a href="https://ooni.org/data/" target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent-hi)" }}>数据：OONI</a> · <a href="https://github.com/ooni/license/tree/master/data" target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent-hi)" }}>CC BY-NC-SA 4.0</a></div>
        </div>
      </>}
    </div>
  );
}

export default function AnalysisPanel() {
  return (
    <div>
      <DensitySection />
      <CoverageSection />
      <ConflictSection />
      <ViewshedSection />
      <OoniSection />
      <Sentinel2Section />
      <Cbers4aSection />
      <VantorSection />
      <TransitSection />
      <TransportSection />
      <AviationWeatherSection />
      <AstroSection />
      <UrbanThermalSection />
      <BiodiversitySection />
      <HydrologySection />
      <PopulationSection />
      <GadmSection />
      <UcdpSection />
      <OpenAQSection />
      <OpenCageSection />
      <GeoNamesSection />
    </div>
  );
}
