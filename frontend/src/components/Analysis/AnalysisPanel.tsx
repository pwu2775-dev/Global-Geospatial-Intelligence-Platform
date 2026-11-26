/**
 * 统计分析面板——密度分析 + 设施覆盖分析的控制与实时统计读数。
 * 图层本体（DensityGrid / CoverageBuffers）挂在 MapWorkspace 里持续渲染，
 * 这里只是控制它们的参数并把计算结果如实、完整地念出来。
 */

import { formatDateTime, formatDecimal, formatNumber, useLanguage, type Language } from "../../i18n";
import { useCatalog as usePanelCatalog } from "../../i18n/catalog";
import { ANALYSIS_PANEL_TEXT } from "../../i18n/catalogs/analysisPanelUi";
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
  const tx = usePanelCatalog(ANALYSIS_PANEL_TEXT, "analysisPanelUi");
  const language = useLanguage();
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
    if (!map) { setError("mapUnavailable"); return; }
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
      setError(err?.response?.status >= 500 ? "sentinelUnavailable" : "searchInvalidWithDates");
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
    <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}><Satellite size={12} strokeWidth={1.8} />{tx("postDisasterSentinel2Scene")}</div>
    <div style={{ fontSize: 9, color: "var(--text-3)", lineHeight: 1.55, marginBottom: 7 }}>{tx("searchByAcquisition")}</div>
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}><label style={{ fontSize: 9, color: "var(--text-3)" }}>{tx("start")}<input aria-label={tx("sentinel2StartDate")} type="date" value={start} max={end} onChange={(e) => setStart(e.target.value)} style={{ width: "100%", marginTop: 2 }} /></label><label style={{ fontSize: 9, color: "var(--text-3)" }}>{tx("end")}<input aria-label={tx("sentinel2EndDate")} type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} style={{ width: "100%", marginTop: 2 }} /></label></div>
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", marginTop: 7 }}><span>{tx("maximumCloudCover")}</span><span style={{ fontFamily: "var(--font-mono)", color: "var(--accent-hi)" }}>{formatNumber(maxCloud, language)}%</span></div>
    <input aria-label={tx("sentinel2MaximumCloudCover")} type="range" min={0} max={100} step={5} value={maxCloud} onChange={(e) => setMaxCloud(Number(e.target.value))} style={{ width: "100%", accentColor: "var(--accent-hi)" }} />
    <button onClick={search} disabled={loading} style={{ ...segBtn(false), width: "100%", marginTop: 5 }}>{loading ? tx("searchingSceneCatalog") : tx("searchViewportScenes")}</button>
    {error && <Hint text={tx(error)} />}
    {!loading && !error && scenes.length === 0 && <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 8 }}>{tx("noSearchYet")}</div>}
    {scenes.length > 0 && <div style={{ fontSize: 10, color: "var(--text-2)", marginTop: 8 }}>{tx("sceneHits", { n: formatNumber(scenes.length, language) })}</div>}
    {scenes.length > 0 && <div style={{ maxHeight: 220, overflowY: "auto", marginTop: 6, borderTop: "1px solid var(--border)" }}>{scenes.map((scene) => <div key={scene.id} style={{ display: "grid", gridTemplateColumns: "58px 1fr auto", gap: 7, padding: "7px 0", borderBottom: "1px solid var(--border)", cursor: "pointer" }} onClick={() => choose(scene)}>{scene.thumbnail_url ? <img src={safeUrl(scene.thumbnail_url)} alt={tx("thumbnail", { v1: String(scene.id) })} style={{ width: 58, height: 42, objectFit: "cover", border: "1px solid var(--border)" }} /> : <div style={{ width: 58, height: 42, border: "1px solid var(--border)", color: "var(--text-3)", fontSize: 8, padding: 4 }}>{tx("noThumbnail")}</div>}<div style={{ minWidth: 0 }}><div style={{ color: "var(--text-1)", fontFamily: "var(--font-mono)", fontWeight: 700, fontSize: 10 }}>{formatDateTime(scene.captured_at, language)}</div><div style={{ color: "var(--info)", fontFamily: "var(--font-mono)", fontWeight: 700, marginTop: 3 }}>{tx("cloudCover")} {scene.cloud_cover == null ? tx("unknown") : `${formatDecimal(scene.cloud_cover, language, 1)}%`}</div><div style={{ fontSize: 8, color: "var(--text-3)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{scene.id}</div></div><button onClick={(e) => { e.stopPropagation(); const b = geometryBounds(scene.geometry); if (b && map) map.fitBounds(b, { padding: 60, duration: 600 }); }} style={{ ...segBtn(false), flex: "none", padding: "3px 5px" }}>{tx("location")}</button></div>)}</div>}
    {(before || after) && <div style={{ marginTop: 8, borderTop: "1px solid var(--border)", paddingTop: 7 }}><div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 5 }}>{tx("prePostDisasterThumbnailComparison")}</div><div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>{([["preEvent", before], ["postEvent", after]] as const).map(([label, scene]) => <div key={label} style={{ border: "1px solid var(--border-2)", padding: 5, minWidth: 0 }}><div style={{ fontSize: 9, color: "var(--text-3)" }}>{tx(label)}</div>{scene ? <><div style={{ color: "var(--text-1)", fontFamily: "var(--font-mono)", fontSize: 9, margin: "3px 0" }}>{formatDateTime(scene.captured_at, language, { year: "numeric", month: "2-digit", day: "2-digit" })} {" " + tx("cloudCoverage")} {scene.cloud_cover == null ? tx("unknown") : `${formatDecimal(scene.cloud_cover, language, 1)}%`}</div>{scene.thumbnail_url && <img src={safeUrl(scene.thumbnail_url)} alt={tx("sceneThumbnail", { v1: tx(label) })} style={{ width: "100%", height: 70, objectFit: "cover" }} />}</> : <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 5 }}>{tx("selectSceneCard")}</div>}</div>)}</div></div>}
    <div style={{ fontSize: 8, color: "var(--text-3)", marginTop: 7 }}>{active ? tx("sceneFootprintLayerEnabled") : tx("autoDisplaySceneFootprint")} {" " + tx("copernicusSentinelData")}</div>
  </div>;
}

/**
 * Vantor 事件目录/采集下钻的冷启动耗时可达 40~60 秒，客户端超时（ECONNABORTED）
 * 不等于服务不可达——服务端很可能仍在抓取，重试只会再等一次。若笼统报成
 * "暂不可达" 会误导用户以为后端挂了，参照 [[evacuation-under-hazard]] 里
 * 同类超时误报的修法，这里同样把两者分开说。
 */
function vantorErrorId(err: any, subject: "vantorEvents" | "vantorAcquisitions"): string {
  const timedOut = err?.code === "ECONNABORTED" || /timeout/i.test(err?.message ?? "");
  if (timedOut) return `${subject}.timeout`;
  if (err?.response?.status >= 500) return `${subject}.unavailable`;
  return "searchInvalidViewport";
}

function Cbers4aSection() {
  const tx = usePanelCatalog(ANALYSIS_PANEL_TEXT, "analysisPanelUi");
  const language = useLanguage();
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
    if (!map) { setError("mapUnavailable"); return; }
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
      setError(err?.response?.status >= 500 ? "cbersUnavailable" : "searchInvalidWithDates");
    } finally { setLoading(false); }
  };

  return <div style={{ marginTop: 20 }}>
    <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}><Satellite size={12} strokeWidth={1.8} />{tx("cbers4aWpmScene")}</div>
    <div style={{ fontSize: 9, color: "var(--text-3)", lineHeight: 1.55, marginBottom: 7 }}>{tx("cbers4aWpmSceneCatalog")}</div>
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}><label style={{ fontSize: 9, color: "var(--text-3)" }}>{tx("start")}<input aria-label={tx("cbers4aStartDate")} type="date" value={start} max={end} onChange={(e) => setStart(e.target.value)} style={{ width: "100%", marginTop: 2 }} /></label><label style={{ fontSize: 9, color: "var(--text-3)" }}>{tx("end")}<input aria-label={tx("cbers4aEndDate")} type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} style={{ width: "100%", marginTop: 2 }} /></label></div>
    <button onClick={search} disabled={loading} style={{ ...segBtn(false), width: "100%", marginTop: 5 }}>{loading ? tx("searchingSceneCatalog") : tx("searchViewportScenes")}</button>
    {error && <Hint text={tx(error)} />}
    {!loading && !error && scenes.length === 0 && <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 8 }}>{tx("noSearchResults")}</div>}
    {scenes.length > 0 && <div style={{ fontSize: 10, color: "var(--text-2)", marginTop: 8 }}>{tx("sceneCountFootprint", { n: formatNumber(scenes.length, language) })}</div>}
    {scenes.length > 0 && <div style={{ maxHeight: 220, overflowY: "auto", marginTop: 6, borderTop: "1px solid var(--border)" }}>{scenes.map((scene) => <div key={scene.id} style={{ display: "grid", gridTemplateColumns: "58px 1fr auto", gap: 7, padding: "7px 0", borderBottom: "1px solid var(--border)" }}>{scene.thumbnail_url ? <img src={safeUrl(scene.thumbnail_url)} alt={tx("thumbnail", { v1: String(scene.id) })} style={{ width: 58, height: 42, objectFit: "cover", border: "1px solid var(--border)" }} /> : <div style={{ width: 58, height: 42, border: "1px solid var(--border)", color: "var(--text-3)", fontSize: 8, padding: 4 }}>{tx("noThumbnail")}</div>}<div style={{ minWidth: 0 }}><div style={{ color: "var(--text-1)", fontFamily: "var(--font-mono)", fontWeight: 700, fontSize: 10 }}>{formatDateTime(scene.captured_at, language)}</div><div style={{ color: "var(--normal)", fontFamily: "var(--font-mono)", fontWeight: 700, marginTop: 3 }}>{tx("cloudCover")} {scene.cloud_cover == null ? "—" : `${formatDecimal(scene.cloud_cover, language, 1)}%`} · GSD {scene.gsd_m == null ? "—" : `${formatDecimal(scene.gsd_m, language, 1)} m`}</div><div style={{ fontSize: 8, color: "var(--text-3)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{scene.id}</div></div><button onClick={() => { const b = geometryBounds(scene.geometry); if (b && map) map.fitBounds(b, { padding: 60, duration: 600 }); }} style={{ ...segBtn(false), flex: "none", padding: "3px 5px" }}>{tx("location")}</button></div>)}</div>}
    <div style={{ fontSize: 8, color: "var(--text-3)", marginTop: 7 }}>{active ? tx("sceneFootprintLayerEnabled") : tx("autoDisplaySceneFootprint")} {" " + tx("cbers4aWpmData")}</div>
  </div>;
}

function VantorSection() {
  const tx = usePanelCatalog(ANALYSIS_PANEL_TEXT, "analysisPanelUi");
  const language = useLanguage();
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
    if (!map) { setError("mapUnavailable"); return; }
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
      setError(vantorErrorId(err, "vantorEvents"));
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
      setError(vantorErrorId(err, "vantorAcquisitions"));
    } finally { setLoading(false); }
  };

  return <div style={{ marginTop: 20 }}>
    <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}><Satellite size={12} strokeWidth={1.8} />{tx("vantorOpenData")}</div>
    <div style={{ fontSize: 9, color: "var(--text-3)", lineHeight: 1.55, marginBottom: 7 }}>{tx("vantorOpenDataProgram")}</div>
    <button onClick={search} disabled={loading} style={{ ...segBtn(false), width: "100%" }}>{loading && !selectedEventId ? tx("searchingEventCatalog") : tx("searchViewportEvents")}</button>
    {error && <Hint text={tx(error)} />}
    {!loading && !error && !selectedEventId && events.length === 0 && <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 8 }}>{tx("noViewportEvents")}</div>}
    {!selectedEventId && events.length > 0 && <div style={{ maxHeight: 220, overflowY: "auto", marginTop: 6, borderTop: "1px solid var(--border)" }}>{events.map((event) => <button key={event.id} onClick={() => selectEvent(event)} disabled={loading} style={{ display: "block", width: "100%", padding: "7px 0", border: "none", borderBottom: "1px solid var(--border)", background: "transparent", color: "inherit", cursor: loading ? "wait" : "pointer", textAlign: "left", font: "inherit" }}><div style={{ color: "var(--text-1)", fontWeight: 700, fontSize: 11 }}>{event.title}</div><div style={{ color: "var(--high)", fontFamily: "var(--font-mono)", fontSize: 9, marginTop: 3 }}>{event.date_start} ~ {event.date_end} · {formatNumber(event.acquisition_count, language)} {tx("acquisition")}</div>{event.description && <div style={{ color: "var(--text-3)", fontSize: 9, lineHeight: 1.45, marginTop: 3 }}>{event.description}</div>}</button>)}</div>}
    {selectedEvent && <div style={{ marginTop: 8, borderTop: "1px solid var(--border)", paddingTop: 7 }}><button onClick={() => { setSelectedEventId(null); setError(""); }} style={{ ...segBtn(false), width: "100%" }}>{tx("returnToList")}</button><div style={{ fontSize: 10, color: "var(--text-2)", marginTop: 8 }}>{tx("eventAcquisitions", { title: selectedEvent.title, n: formatNumber(selectedEvent.acquisition_count, language) })}</div>{loading && <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 6 }}>{tx("readingCollectionDirectory")}</div>}{!loading && !error && !!acquisitionsFailedCount && <Hint text={tx("failedAcquisitions", { n: acquisitionsFailedCount })} />}{!loading && !error && <div style={{ maxHeight: 180, overflowY: "auto", marginTop: 6 }}>{acquisitions.map((acquisition) => <div key={acquisition.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "6px 0", borderBottom: "1px solid var(--border)", fontSize: 9 }}><div><div style={{ color: "var(--text-1)", fontFamily: "var(--font-mono)" }}>{acquisition.captured_at}</div><div style={{ color: "var(--text-3)", marginTop: 2 }}>GSD {acquisition.gsd_m == null ? "—" : `${formatDecimal(acquisition.gsd_m, language, 1)} m`}</div></div><a href={acquisition.stac_url} target="_blank" rel="noopener noreferrer" style={{ color: "var(--high)", alignSelf: "center" }}>{tx("viewInStac")}</a></div>)}</div>}</div>}
    <div style={{ fontSize: 8, color: "var(--text-3)", marginTop: 7 }}>{active ? tx("eventCollectionLayerEnabled") : tx("showEventFootprintsAfterSearch")}</div>
  </div>;
}

export function TransitSection() {
  const tx = usePanelCatalog(ANALYSIS_PANEL_TEXT, "analysisPanelUi");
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
    if (!map) { setError("mapUnavailable"); return; }
    const bounds = map.getBounds();
    setLoading(true); setError("");
    try {
      const { data } = await apiClient.get<{ feeds: TransitFeed[]; meta: { configured: boolean } }>(
        "/transport/transit/feeds",
        { params: { south: bounds.getSouth(), west: bounds.getWest(), north: bounds.getNorth(), east: bounds.getEast() } },
      );
      if (data.meta?.configured === false) {
        setFeeds([]);
        setError("keyTransitland");
      } else {
        setFeeds(data.feeds || []);
      }
      setSelectedFeedId(null); setNetwork(null); setStops(null); setNetworkNote(null); setVehicles(null); setHasRealtime(false);
    } catch (err: any) {
      setFeeds([]);
      setError(err?.response?.status >= 500 ? "transitUnavailable" : "searchInvalidViewport");
    } finally { setLoading(false); }
  };

  const selectFeed = async (feed: TransitFeed) => {
    setSelectedFeedId(feed.id);
    setNetworkLoading(true); setError(""); setNetwork(null); setStops(null); setNetworkNote(null); setVehicles(null); setHasRealtime(false);
    try {
      const { data } = await apiClient.get("/transport/transit/network", { params: { feed_id: feed.id }, timeout: 60000 });
      if (data.meta?.configured === false) {
        setError("keyTransitlandShort");
      } else {
        setNetwork(data.routes); setStops(data.stops); setNetworkNote(data.meta?.note ?? null);
        if (!activeNetwork) toggleLayer("transit-network");
        const vr = await apiClient.get("/transport/transit/feed-vehicles", { params: { feed_id: feed.id }, timeout: 30000 });
        const realtime = vr.data?.meta?.has_realtime ?? false;
        setHasRealtime(realtime);
        if (realtime) { setVehicles(vr.data); if (!activeVehicles) toggleLayer("transit-vehicles"); }
      }
    } catch (err: any) {
      setError(err?.response?.status >= 500 ? "networkUnavailable" : "networkFailed");
    } finally { setNetworkLoading(false); }
  };

  return <div style={{ marginTop: 20 }}>
    <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}><TrainFront size={12} strokeWidth={1.8} />{tx("globalPublicTransitNetwork")}</div>
    <div style={{ fontSize: 9, color: "var(--text-3)", lineHeight: 1.55, marginBottom: 7 }}>{tx("transitlandAggregatedGtfsData")}</div>
    <button onClick={search} disabled={loading} style={{ ...segBtn(false), width: "100%" }}>{loading ? tx("fetchingSources") : tx("fetchCurrentViewportSources")}</button>
    {error && <Hint text={tx(error)} />}
    {!loading && !error && !selectedFeedId && feeds.length === 0 && <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 8 }}>{tx("noSourcesFetched")}</div>}
    {!selectedFeedId && feeds.length > 0 && <div style={{ maxHeight: 200, overflowY: "auto", marginTop: 6, borderTop: "1px solid var(--border)" }}>{feeds.map((feed) => <button key={feed.id} onClick={() => selectFeed(feed)} disabled={networkLoading} style={{ display: "block", width: "100%", padding: "7px 0", border: "none", borderBottom: "1px solid var(--border)", background: "transparent", color: "inherit", cursor: networkLoading ? "wait" : "pointer", textAlign: "left", font: "inherit" }}><div style={{ color: "var(--text-1)", fontWeight: 700, fontSize: 11 }}>{feed.name ?? feed.id}</div><div style={{ color: "var(--text-3)", fontSize: 9, marginTop: 2 }}>{feed.country ?? "—"} · {feed.id}</div></button>)}</div>}
    {selectedFeed && <div style={{ marginTop: 8, borderTop: "1px solid var(--border)", paddingTop: 7 }}>
      <button onClick={() => { setSelectedFeedId(null); setNetwork(null); setStops(null); setNetworkNote(null); setVehicles(null); setHasRealtime(false); setError(""); }} style={{ ...segBtn(false), width: "100%" }}>{tx("returnToSourceList")}</button>
      {networkLoading && <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 6 }}>{tx("loadingNetworkData")}</div>}
      {!networkLoading && !error && <div style={{ fontSize: 10, color: "var(--text-2)", marginTop: 8 }}>{tx("feedNetworkStatus", { name: selectedFeed.name ?? selectedFeed.id, status: hasRealtime ? tx("includesRealTimeVehiclePositions") : tx("sourceDoesNotPublishRealTimeVehiclePositions") })}</div>}
      {networkNote && <div style={{ fontSize: 8, color: "var(--text-3)", marginTop: 4 }}>{networkNote}</div>}
    </div>}
  </div>;
}

function DensitySection() {
  const language = useLanguage();
  const tx = usePanelCatalog(ANALYSIS_PANEL_TEXT, "analysisPanelUi");
  const enabled = useAnalysisStore((s) => s.densityEnabled);
  const source = useAnalysisStore((s) => s.densitySource);
  const cellKm = useAnalysisStore((s) => s.densityCellKm);
  const stats = useAnalysisStore((s) => s.densityStats);
  const setEnabled = useAnalysisStore((s) => s.setDensityEnabled);
  const setSource = useAnalysisStore((s) => s.setDensitySource);
  const setCellKm = useAnalysisStore((s) => s.setDensityCellKm);

  return (
    <div>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}><LayoutGrid size={12} strokeWidth={1.8} />{tx("densityAnalysis")}</div>
      <Toggle label={tx("showDensityGrid")} sub={tx("densitySub")} checked={enabled} onChange={setEnabled} />

      {enabled && (
        <>
          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, marginBottom: 3 }}>{tx("dataSource")}</div>
          <div style={{ display: "flex", gap: 1, marginBottom: 8 }}>
            {(["ships", "aircraft", "both"] as DensitySource[]).map((id) => (
              <button key={id} onClick={() => setSource(id)} style={segBtn(source === id)}>{tx(id)}</button>
            ))}
          </div>

          <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>{tx("gridCellLength")}</div>
          <div style={{ display: "flex", gap: 1, marginBottom: 10 }}>
            {[5, 10, 20, 50].map((km) => (
              <button key={km} onClick={() => setCellKm(km)} style={segBtn(cellKm === km)}>{formatNumber(km, language)} km</button>
            ))}
          </div>

          <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "8px 10px" }}>
            {!stats ? (
              <div style={{ fontSize: 10, color: "var(--text-3)" }}>{tx("calculating")}</div>
            ) : stats.overflow ? (
              <Hint text={tx("densityLimit", { km: formatNumber(stats.cellKm, language), n: formatNumber(stats.totalCells, language) })} />
            ) : (
              <>
                <StatRow label={tx("totalTargetsInView")} value={tx("countObjects", { n: formatNumber(stats.totalPoints, language) })} />
                <StatRow label={tx("cellsWithTargets")} value={tx("countCells", { a: formatNumber(stats.cellsWithData, language), b: formatNumber(stats.totalCells, language) })} />
                <StatRow label={tx("highestDensityCell")} value={tx("perCell", { n: formatNumber(stats.maxCount, language) })} />
                <StatRow label={tx("averageDensityCells")} value={tx("perCell", { n: formatDecimal(stats.avgCount, language, 1) })} />
                <StatRow label={tx("gridCellLength")} value={`${formatNumber(stats.cellKm, language)} km`} />
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}



const FACILITY_DEFAULT_RADIUS: Record<CoverageFacility, number> = { substations: 5, telecom: 15 };

function CoverageSection() {
  const language = useLanguage();
  const tx = usePanelCatalog(ANALYSIS_PANEL_TEXT, "analysisPanelUi");
  const enabled = useAnalysisStore((s) => s.coverageEnabled);
  const facility = useAnalysisStore((s) => s.coverageFacility);
  const radiusKm = useAnalysisStore((s) => s.coverageRadiusKm);
  const stats = useAnalysisStore((s) => s.coverageStats);
  const setEnabled = useAnalysisStore((s) => s.setCoverageEnabled);
  const setFacility = useAnalysisStore((s) => s.setCoverageFacility);
  const setRadiusKm = useAnalysisStore((s) => s.setCoverageRadiusKm);

  return (
    <div style={{ marginTop: 20 }}>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}><Radar size={12} strokeWidth={1.8} />{tx("facilityCoverageAnalysis")}</div>
      <Toggle label={tx("displayServiceRadiusBuffer")} sub={tx("coverageSub")} checked={enabled} onChange={setEnabled} />

      {enabled && (
        <>
          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, marginBottom: 3 }}>{tx("facilityType")}</div>
          <div style={{ display: "flex", gap: 1, marginBottom: 8 }}>
            {(["substations", "telecom"] as CoverageFacility[]).map((id) => (
              <button key={id} onClick={() => { setFacility(id); setRadiusKm(FACILITY_DEFAULT_RADIUS[id]); }} style={segBtn(facility === id)}>
                {tx(`fac.${id}`)}
              </button>
            ))}
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>
            <span>{tx("serviceRadius")}</span>
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{formatNumber(radiusKm, language)} km</span>
          </div>
          <input type="range" min={1} max={30} step={1} value={radiusKm}
            onChange={(e) => setRadiusKm(Number(e.target.value))}
            style={{ width: "100%", accentColor: "var(--accent, #44ff88)", marginBottom: 10 }} />

          <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "8px 10px" }}>
            {!stats ? (
              <div style={{ fontSize: 10, color: "var(--text-3)" }}>{tx("calculating")}</div>
            ) : !stats.layerActive ? (
              <Hint text={tx("coverageLayerHelp", { name: tx(`facHelp.${facility}`) })} />
            ) : (
              <>
                <StatRow label={tx("facilitiesInViewCount")} value={tx("countFacilities", { n: formatNumber(stats.facilityCount, language) })} />
                <StatRow label={tx("serviceRadius")} value={`${formatNumber(stats.radiusKm, language)} km`} />
                <StatRow label={tx("bufferTotalArea")} value={`${formatNumber(Math.round(stats.totalAreaKm2), language)} km²`} />
                {stats.facilityCount > 1 && <Hint text={tx("coverageOverlap")} />}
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
  const language = useLanguage();
  const tx = usePanelCatalog(ANALYSIS_PANEL_TEXT, "analysisPanelUi");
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
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}><TriangleAlert size={12} strokeWidth={1.8} />{tx("conflictWarning")}</div>
      <Toggle label={tx("displayCpaTcPaWarning")} sub={tx("cpaSub")} checked={enabled} onChange={setEnabled} />

      {enabled && (
        <>
          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, marginBottom: 3 }}>{tx("comparisonObject")}</div>
          <div style={{ display: "flex", gap: 1, marginBottom: 8 }}>
            {(["aircraft", "ships"] as ConflictDomain[]).map((id) => (
              <button key={id} onClick={() => { setDomain(id); setMaxCpaKm(CONFLICT_DOMAIN_DEFAULT_CPA_KM[id]); }} style={segBtn(domain === id)}>{tx(id)}</button>
            ))}
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>
            <span>{tx("closestPointOfApproachThreshold")}</span>
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{formatDecimal(maxCpaKm, language, 1)} km</span>
          </div>
          <input type="range" min={0.5} max={30} step={0.5} value={maxCpaKm}
            onChange={(e) => setMaxCpaKm(Number(e.target.value))}
            style={{ width: "100%", accentColor: "var(--accent, #44ff88)", marginBottom: 8 }} />

          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>
            <span>{tx("warningTimeWindow")}</span>
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{formatNumber(maxTcpaMin, language)} {tx("minutes")}</span>
          </div>
          <input type="range" min={1} max={60} step={1} value={maxTcpaMin}
            onChange={(e) => setMaxTcpaMin(Number(e.target.value))}
            style={{ width: "100%", accentColor: "var(--accent, #44ff88)", marginBottom: 10 }} />

          <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "8px 10px" }}>
            {!stats ? (
              <div style={{ fontSize: 10, color: "var(--text-3)" }}>{tx("calculating")}</div>
            ) : stats.overflow ? (
              <Hint text={tx("pairLimit", { n: formatNumber(stats.scannedCount, language) })} />
            ) : (
              <>
                <StatRow label={tx("comparisonTargetsCount")} value={tx("countObjects", { n: formatNumber(stats.scannedCount, language) })} />
                <StatRow label={tx("warningTargetPairs")} value={tx("countPairs", { n: formatNumber(stats.pairs.length, language) })} />
                {stats.pairs.length === 0 && <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 4 }}>{tx("noConvergingPairsWithinThreshold")}</div>}
                {stats.pairs.map((pair) => (
                  <div key={`${pair.aId}-${pair.bId}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, fontSize: 10, padding: "4px 0", borderTop: "1px solid var(--border-2)" }}>
                    <div style={{ minWidth: 0, overflow: "hidden" }}>
                      <div style={{ color: "var(--text-1)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{pair.aLabel} ↔ {pair.bLabel}</div>
                      <div style={{ color: "var(--text-3)", fontFamily: "var(--font-mono)", marginTop: 1 }}>
                        {fmtCpa(pair.cpaMeters, language)} · {formatNumber(Math.round(pair.tcpaSeconds / 60), language)} {tx("minutesAfter")}
                      </div>
                    </div>
                    <button onClick={() => map?.flyTo({ center: pair.midpoint, zoom: Math.max(map.getZoom(), 8), duration: 800 })}
                      style={{ ...segBtn(false), flex: "none", padding: "3px 6px" }}>{tx("location")}</button>
                  </div>
                ))}
              </>
            )}
          </div>
          <Hint text={tx("cpaNote")} />
        </>
      )}
    </div>
  );
}

function fmtCpa(meters: number, language: Language): string {
  return meters >= 1000 ? `${formatDecimal(meters / 1000, language, 2)} km` : `${formatDecimal(meters, language, 0)} m`;
}

const VIEWSHED_PRECISION: Record<ViewshedPrecision, { rays: number; samples: number }> = {
  low: { rays: 36, samples: 16 },
  medium: { rays: 72, samples: 24 },
  high: { rays: 108, samples: 26 },
};

function ViewshedSection() {
  const language = useLanguage();
  const tx = usePanelCatalog(ANALYSIS_PANEL_TEXT, "analysisPanelUi");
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
    if (!map) { setError("mapNotReady"); return; }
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
      setError(err?.response?.status >= 500 ? "terrainUnavailable" : "terrainInvalid");
    } finally { setLoading(false); }
  };

  const visibleCount = result?.features.filter((f) => (f.properties as any)?.visible).length ?? 0;

  return (
    <div style={{ marginTop: 20 }}>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}><Eye size={12} strokeWidth={1.8} />{tx("lineOfSightAnalysis")}</div>
      <Toggle label={tx("displayLineOfSightAnalysisLayer")} sub={tx("terrainSub")} checked={enabled} onChange={setEnabled} />

      {enabled && (
        <>
          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, marginBottom: 3 }}>{tx("samplingPrecision")}</div>
          <div style={{ display: "flex", gap: 1, marginBottom: 8 }}>
            {(Object.keys(VIEWSHED_PRECISION) as ViewshedPrecision[]).map((id) => (
              <button key={id} onClick={() => setPrecision(id)} style={segBtn(precision === id)}>{tx(id)}</button>
            ))}
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>
            <span>{tx("analysisRadius")}</span>
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{formatNumber(radiusKm, language)} km</span>
          </div>
          <input type="range" min={1} max={50} step={1} value={radiusKm}
            onChange={(e) => setRadiusKm(Number(e.target.value))}
            style={{ width: "100%", accentColor: "var(--accent, #44ff88)", marginBottom: 8 }} />

          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>
            <span>{tx("observerHeightAboveGround")}</span>
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{formatDecimal(observerHeightM, language, 1)} m</span>
          </div>
          <input type="range" min={0} max={100} step={0.1} value={observerHeightM}
            onChange={(e) => setObserverHeightM(Number(e.target.value))}
            style={{ width: "100%", accentColor: "var(--accent, #44ff88)", marginBottom: 8 }} />

          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>
            <span>{tx("targetHeightAboveGround")}</span>
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{formatDecimal(targetHeightM, language, 1)} m</span>
          </div>
          <input type="range" min={0} max={100} step={0.1} value={targetHeightM}
            onChange={(e) => setTargetHeightM(Number(e.target.value))}
            style={{ width: "100%", accentColor: "var(--accent, #44ff88)", marginBottom: 8 }} />

          <button onClick={run} disabled={loading} style={{ ...segBtn(false), width: "100%", marginBottom: 5 }}>
            {loading ? tx("calculatingLineOfSightRange") : tx("analyzeUsingMapCenterAsObserver")}
          </button>
          {error && <Hint text={tx(error)} />}

          {result && (
            <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "8px 10px", marginTop: 5 }}>
              <StatRow label={tx("observerGroundElevation")} value={result.meta.observer.ground_elevation != null ? `${formatDecimal(result.meta.observer.ground_elevation, language, 0)} m` : "—"} />
              <StatRow label={tx("observationPointViewpointElevation")} value={`${formatDecimal(result.meta.observer.eye_elevation, language, 1)} m`} />
              <StatRow label={tx("samplePointTotal")} value={tx("countObjects", { n: formatNumber(result.meta.count, language) })} />
              <StatRow label={tx("visibleSamplePoints")} value={tx("visibleCount", { n: formatNumber(visibleCount, language), pct: formatNumber(result.meta.count ? Math.round((visibleCount / result.meta.count) * 100) : 0, language) })} />
              <StatRow label={tx("analysisRadius")} value={`${formatNumber(result.meta.radius_km, language)} km`} />
            </div>
          )}
          <Hint text={tx("terrainNote")} />
        </>
      )}
    </div>
  );
}

function OoniKpis({ counts, countryCount, asnCount }: { counts: OoniCounts; countryCount?: number; asnCount?: number }) {
  const tx = usePanelCatalog(ANALYSIS_PANEL_TEXT, "analysisPanelUi");
  const language = useLanguage();
  const rate = counts.anomaly_rate == null ? "—" : `${formatDecimal(counts.anomaly_rate * 100, language, 1)}%`;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", border: "1px solid var(--border-2)", background: "var(--bg-2)", marginTop: 8 }}>
      {[
        [countryCount != null ? formatNumber(countryCount, language) : formatNumber(counts.valid_count, language), countryCount != null ? tx("countriesWithData") : tx("validMeasurements")],
        [asnCount != null ? formatNumber(asnCount, language) : formatNumber(counts.anomaly_count + counts.confirmed_count, language), asnCount != null ? tx("coveredAsn") : tx("anomalousMeasurements")],
        [rate, tx("anomalyRate")],
      ].map(([value, label], index) => (
        <div key={label} style={{ padding: "7px 6px", borderRight: index < 2 ? "1px solid var(--border-2)" : "none", minWidth: 0 }}>
          <div style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)", fontSize: 14, fontWeight: 700 }}>{value}</div>
          <div style={{ color: "var(--text-3)", fontSize: 8, marginTop: 2 }}>{label}</div>
        </div>
      ))}
    </div>
  );
}

const OONI_CATEGORY: OoniCategory[] = ["web", "im", "circumvention"];
const OONI_WINDOW: OoniWindow[] = ["24h", "7d", "30d"];
const OONI_TABS: OoniDetailTab[] = ["asn", "tests", "domains"];

function rankRows<T extends OoniCounts>(rows: T[]) {
  return [...rows].sort((a, b) => (b.anomaly_rate ?? -1) - (a.anomaly_rate ?? -1) || b.valid_count - a.valid_count);
}

function OoniSection() {
  const tx = usePanelCatalog(ANALYSIS_PANEL_TEXT, "analysisPanelUi");
  const language = useLanguage();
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
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}><Network size={12} strokeWidth={1.8} />{tx("networkInterventionAnalysis")}</div>
      <Toggle label={tx("showOoniCountryAggregation")} sub={tx("ooniSub")} checked={active} onChange={() => toggleLayer("osint-ooni")} />
      {active && <>
        <div style={{ display: "flex", gap: 1, marginTop: 8 }}>
          {OONI_WINDOW.map((id) => <button key={id} onClick={() => setWindow(id)} style={segBtn(window === id)}>{tx(`ooni.${id}`)}</button>)}
        </div>
        <div style={{ display: "flex", gap: 1, marginTop: 6 }}>
          {OONI_CATEGORY.map((id) => <button key={id} onClick={() => setCategory(id)} style={segBtn(category === id)}>{tx(`ooni.${id}`)}</button>)}
        </div>

        {loading && !overview ? <div style={{ fontSize: 10, color: "var(--text-3)", padding: "10px 0" }}>{tx("aggregatingOoniMeasurements")}</div> : null}
        {error ? <Hint text={error} /> : null}
        {overview ? <>
          {overview.meta.stale && <Hint text={tx("ooniStale")} />}
          {!selected && <>
            <OoniKpis counts={overview.totals} countryCount={overview.totals.country_count} />
            <div style={{ fontSize: 9, color: "var(--text-3)", lineHeight: 1.55, marginTop: 7 }}>
              {tx("countrySampleNote", { n: formatNumber(overview.totals.low_sample_country_count, language) })}
            </div>
          </>}
        </> : null}

        {selected && <div style={{ marginTop: 9 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--text-1)", fontWeight: 700 }}>{selected} {" " + tx("countryDrillDown")}</span>
            <button onClick={() => setSelected(null)} style={{ border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-3)", cursor: "pointer", fontSize: 9, padding: "3px 6px" }}>{tx("returnToGlobal")}</button>
          </div>
          {detailLoading && !detail ? <div style={{ fontSize: 10, color: "var(--text-3)", padding: "10px 0" }}>{tx("loadingCountryDetails")}</div> : null}
          {detailError ? <Hint text={detailError} /> : null}
          {detail ? <>
            <OoniKpis counts={detail.totals} asnCount={detail.asns.length} />
            <OoniTrendChart rows={detail.daily} />
            <div style={{ display: "flex", gap: 1, marginTop: 8 }}>
              {OONI_TABS.map((id) => <button key={id} onClick={() => setTab(id)} style={segBtn(tab === id)}>{tx(`ooni.${id}`)}</button>)}
            </div>
            {tab === "domains" && !detail.domains.available ? <Hint text={detail.domains.reason || tx("ooniNoDomains")} /> :
              <div style={{ border: "1px solid var(--border-2)", marginTop: 6, maxHeight: 160, overflowY: "auto" }} role="table" aria-label={tx("ooniRanking", { v1: tx(`ooni.${tab}`) })}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 58px 48px", gap: 5, padding: "5px 6px", fontSize: 8, color: "var(--text-3)", borderBottom: "1px solid var(--border-2)" }}><span>{tx("project")}</span><span>{tx("valid")}</span><span>{tx("anomalyRate")}</span></div>
                {tableRows.slice(0, 20).map((row: any) => <div key={rowName(row)} style={{ display: "grid", gridTemplateColumns: "1fr 58px 48px", gap: 5, padding: "5px 6px", fontSize: 9, borderBottom: "1px solid var(--border)" }}>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "var(--text-2)" }} title={rowName(row)}>{rowName(row)}</span>
                  <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-3)" }}>{formatNumber(row.valid_count, language)}</span>
                  <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)" }}>{row.anomaly_rate == null ? "—" : `${formatDecimal(row.anomaly_rate * 100, language, 1)}%`}</span>
                </div>)}
              </div>}
          </> : null}
        </div>}

        <div style={{ fontSize: 9, lineHeight: 1.55, color: "var(--text-3)", marginTop: 9, paddingTop: 7, borderTop: "1px solid var(--border)" }}>
          {tx("anomalyCauses")}
          <div style={{ marginTop: 4 }}><a href="https://ooni.org/data/" target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent-hi)" }}>{tx("dataOoni")}</a> · <a href="https://github.com/ooni/license/tree/master/data" target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent-hi)" }}>{tx("ccByNcSa40")}</a></div>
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
