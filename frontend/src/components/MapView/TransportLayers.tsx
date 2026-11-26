/**
 * 交通基础设施实时状态图层（六个独立开关）：
 *  - transport-ports         全球港口在港船舶数（PortWatch/IMF，卫星 AIS 口径，日级估算）
 *  - transit-nl              荷兰全国列车/地铁/有轨电车/公交车辆实时位置（OVapi GTFS-RT）
 *  - trains-fi               芬兰铁路实时列车位置（Digitraffic/Fintraffic）
 *  - road-tms                芬兰路网 TMS 交通传感器（Digitraffic/Fintraffic，车速/流量）
 *  - transport-disruptions   全球港口运营中断事件区（PortWatch/IMF，气旋/洪水/干旱）
 *  - transport-bikeshare     全球共享单车运营商 + 按需下钻的实时站点（CityBikes 聚合）
 *
 * 结构约定与 RadioStationLayer 同款：取数只写 dataRef，ensure() 幂等建图层交给
 * useReconcile（styledata/idle 兜底），点击处理器与图层创建时机解耦、只注册一次。
 * ensure() 里推送数据必须走 syncGeoJSONData（同一份数据只推一次）：直接 setData 会让
 * setData→data 事件→reconcile→setData 自激成帧率级循环（多图层严重卡顿的根因）。
 * 车辆/传感器类图层用 usePolling 周期刷新（页面不可见时自动停表）。
 *
 * 多语言：弹窗字段名、量词、中断类型与数据来源注记全部走 TRANSPORT_LAYERS_TEXT 三语目录。
 * 弹窗在点击时才拼装，取词发生在渲染期（各子组件 useCatalog 拿 tx、useI18n 拿 language，
 * 点击处理器读 ref 里的最新值），模块顶层零翻译调用。计数 / 车速 / 日期时间一律走 Intl。
 */

import { useCallback, useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import apiClient from "../../api/client";
import { useReconcile } from "../../hooks/useReconcile";
import { syncGeoJSONData } from "../../utils/mapSourceSync";
import { usePolling } from "../../hooks/usePolling";
import { esc, row } from "../../utils/html";
import { showSharedPopup, closeSharedPopup } from "../../utils/sharedPopup";
import { styleReady } from "../../utils/styleReady";
import { useCatalog } from "../../i18n/catalog";
import { formatDateTime, formatDecimal, formatNumber, formatTime, useI18n, type Language } from "../../i18n";
import { DISR_TYPE_KEY, TRANSPORT_LAYERS_TEXT } from "../../i18n/catalogs/transportLayersUi";

export const PORTS_SRC = "transport-ports-src", PORTS_LYR = "transport-ports-flyr";
export const TRANSIT_SRC = "transit-nl-src", TRANSIT_LYR = "transit-nl-flyr";
export const FITRAIN_SRC = "trains-fi-src", FITRAIN_LYR = "trains-fi-flyr";
export const ROAD_SRC = "road-tms-src", ROAD_LYR = "road-tms-flyr";
export const DISR_SRC = "transport-disruptions-src";
export const DISR_FILL = "transport-disruptions-fill", DISR_LINE = "transport-disruptions-line";
export const BIKE_NET_SRC = "transport-bikeshare-networks-src", BIKE_NET_LYR = "transport-bikeshare-networks-flyr";
export const BIKE_STA_SRC = "transport-bikeshare-stations-src", BIKE_STA_LYR = "transport-bikeshare-stations-flyr";
export const TRANSPORT_PICK_LAYERS = [
  PORTS_LYR, TRANSIT_LYR, FITRAIN_LYR, ROAD_LYR, DISR_FILL, DISR_LINE, BIKE_NET_LYR, BIKE_STA_LYR,
];

const OWNER_PORTS = "transport-ports", OWNER_TRANSIT = "transit-nl", OWNER_FITRAIN = "trains-fi";
const OWNER_ROAD = "road-tms", OWNER_DISR = "transport-disruptions", OWNER_BIKE = "transport-bikeshare";
const EMPTY_FC: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

/** 与 useCatalog 返回值同签名；只在渲染期 / 事件里调用，模块顶层不调用。 */
type LayerText = (id: string, values?: Record<string, string | number>) => string;

/** 点击时的取词上下文：语言切换后 ref 指向新的 tx 与 lang。 */
interface PopupCtx {
  t: LayerText;
  lang: Language;
}

function fmtTime(unix: unknown, lang: Language): string {
  const n = Number(unix);
  if (!Number.isFinite(n) || n <= 0) return "—";
  return formatTime(new Date(n * 1000), lang);
}

// 毫秒 epoch → 日期（PortWatch 事件的 fromdate/todate）
function fmtMsDate(ms: unknown, lang: Language): string {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return "—";
  return formatDateTime(new Date(n), lang, { year: "numeric", month: "2-digit", day: "2-digit" });
}

// "82 km/h · 640 kpl/h"，任一方向缺读数则该半边显示 —（单位符号三语通用）
function fmtSpeedFlow(speed: unknown, flow: unknown, c: PopupCtx): string {
  const s = speed != null && Number.isFinite(Number(speed)) ? `${formatDecimal(Number(speed), c.lang, 0)} km/h` : "—";
  const f = flow != null && Number.isFinite(Number(flow)) ? `${formatDecimal(Number(flow), c.lang, 0)} kpl/h` : "—";
  return c.t("speedFlowUnit", { speed: s, flow: f });
}

// 富文本描述（PortWatch htmldescription）→ 纯文本并截断。
// 用 DOMParser 解析（inert document，不触发资源加载/脚本），退化为去标签正则。
function htmlToText(html: unknown, max = 160): string {
  if (html == null) return "";
  let text = "";
  try {
    const doc = new DOMParser().parseFromString(String(html), "text/html");
    text = doc.body?.textContent || "";
  } catch {
    text = String(html).replace(/<[^>]*>/g, " ");
  }
  text = text.replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

// ── 全球港口在港船舶 ──────────────────────────────────────────────────────────

function PortActivityLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has("transport-ports"));
  const dataRef = useRef<GeoJSON.FeatureCollection | null>(null);
  const loadingRef = useRef(false);
  // 弹窗文案在渲染期取词：语言变化时 useCatalog 重新给出 tx，点击时读 ref 里的最新值。
  const tx = useCatalog(TRANSPORT_LAYERS_TEXT, "transportLayers");
  const { language } = useI18n();
  const ctxRef = useRef<PopupCtx>({ t: tx, lang: language });
  ctxRef.current = { t: tx, lang: language };

  const retryRef = useRef<number | null>(null);
  const load = useCallback(async () => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    try {
      // 全量分页拉取 2000+ 港口实测约 60s：默认 15s 超时必掐断（结果有 12h 服务端缓存，仅首次慢）
      const r = await apiClient.get("/transport/ports/activity", { timeout: 120000 });
      dataRef.current = r.data as GeoJSON.FeatureCollection;
      ensureRef.current();
    } catch (err) {
      const status = (err as { response?: { status?: number } } | null)?.response?.status;
      // 5xx/网络错误（上游间歇故障常见）→ 10s 后自动补拉；4xx 是确定性失败不重试
      if (!(status && status < 500)) {
        if (retryRef.current != null) window.clearTimeout(retryRef.current);
        retryRef.current = window.setTimeout(() => loadRef.current(), 10000);
      }
    }
    finally { loadingRef.current = false; }
  }, []);

  const ensure = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const on = useMapStore.getState().activeLayerIds.has("transport-ports");
    if (!on) {
      if (map.getLayer(PORTS_LYR)) map.removeLayer(PORTS_LYR);
      if (map.getSource(PORTS_SRC)) map.removeSource(PORTS_SRC);
      return;
    }
    if (!dataRef.current) return;
    const src = map.getSource(PORTS_SRC) as maplibregl.GeoJSONSource | undefined;
    if (src) { syncGeoJSONData(src, dataRef.current); return; }
    map.addSource(PORTS_SRC, { type: "geojson", data: dataRef.current });
    map.addLayer({
      id: PORTS_LYR, type: "circle", source: PORTS_SRC,
      paint: {
        // 在港船舶越多圈越大
        "circle-radius": ["interpolate", ["linear"], ["get", "vessel_count_total"],
          0, 1.6, 50, 3.5, 200, 6.5, 600, 10, 1500, 14],
        "circle-color": "#40b8f0",
        "circle-opacity": 0.45,
        "circle-stroke-color": "#bfe8ff",
        "circle-stroke-width": 0.8,
        "circle-stroke-opacity": 0.5,
      },
    });
  }, [map]);

  const ensureRef = useRef(ensure);
  ensureRef.current = ensure;
  const loadRef = useRef(load);
  loadRef.current = load;

  useReconcile(map, ensure);
  useEffect(() => {
    if (!map) return;
    if (active) load();
    ensure();
  }, [map, active, load, ensure]);
  useEffect(() => () => {
    if (retryRef.current != null) { window.clearTimeout(retryRef.current); retryRef.current = null; }
  }, []);

  useEffect(() => {
    if (!map) return;
    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      // 取词上下文在点击那一刻读取，语言切换后无需重建监听器
      const c = ctxRef.current;
      showSharedPopup(map, (f.geometry as GeoJSON.Point).coordinates as [number, number],
        `
          <div class="ggip-popup-inner">
            <div class="popup-title">${esc(p.portname)}</div>
            ${row(c.t("country"), p.country)}
            ${row(c.t("portVessels"), c.t("vesselCountUnit", { v: formatNumber(Number(p.vessel_count_total ?? 0), c.lang) }))}
            ${row(c.t("portContainers"), c.t("vesselCountUnit", { v: formatNumber(Number(p.vessel_count_container ?? 0), c.lang) }))}
            <div style="margin-top:5px;font-size:9px;opacity:.55">${esc(c.t("portNote"))}</div>
          </div>`,
        OWNER_PORTS, { offset: 10, maxWidth: "280px" });
    };
    map.on("click", PORTS_LYR, onClick);
    return () => { map.off("click", PORTS_LYR, onClick); closeSharedPopup(OWNER_PORTS); };
  }, [map]);

  return null;
}

// ── 荷兰公交车辆实时位置 ──────────────────────────────────────────────────────

function TransitVehiclesLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has("transit-nl"));
  const dataRef = useRef<GeoJSON.FeatureCollection | null>(null);
  const loadingRef = useRef(false);
  // 弹窗文案在渲染期取词：语言变化时 useCatalog 重新给出 tx，点击时读 ref 里的最新值。
  const tx = useCatalog(TRANSPORT_LAYERS_TEXT, "transportLayers");
  const { language } = useI18n();
  const ctxRef = useRef<PopupCtx>({ t: tx, lang: language });
  ctxRef.current = { t: tx, lang: language };

  const retryRef = useRef<number | null>(null);
  const load = useCallback(async () => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    try {
      const r = await apiClient.get("/transport/transit/vehicles");
      dataRef.current = r.data as GeoJSON.FeatureCollection;
      ensureRef.current();
    } catch (err) {
      const status = (err as { response?: { status?: number } } | null)?.response?.status;
      if (!(status && status < 500)) {
        if (retryRef.current != null) window.clearTimeout(retryRef.current);
        retryRef.current = window.setTimeout(() => loadRef.current(), 10000);
      }
    }
    finally { loadingRef.current = false; }
  }, []);

  const ensure = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const on = useMapStore.getState().activeLayerIds.has("transit-nl");
    if (!on) {
      if (map.getLayer(TRANSIT_LYR)) map.removeLayer(TRANSIT_LYR);
      if (map.getSource(TRANSIT_SRC)) map.removeSource(TRANSIT_SRC);
      return;
    }
    if (!dataRef.current) return;
    const src = map.getSource(TRANSIT_SRC) as maplibregl.GeoJSONSource | undefined;
    if (src) { syncGeoJSONData(src, dataRef.current); return; }
    map.addSource(TRANSIT_SRC, { type: "geojson", data: dataRef.current });
    map.addLayer({
      id: TRANSIT_LYR, type: "circle", source: TRANSIT_SRC,
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, 2, 8, 3.5, 12, 5.5],
        "circle-color": "#ffb040",
        "circle-opacity": 0.85,
        "circle-stroke-color": "#3a2408",
        "circle-stroke-width": 0.8,
      },
    });
  }, [map]);

  const ensureRef = useRef(ensure);
  ensureRef.current = ensure;
  const loadRef = useRef(load);
  loadRef.current = load;

  useReconcile(map, ensure);
  useEffect(() => {
    if (!map) return;
    if (active) load();
    ensure();
  }, [map, active, load, ensure]);

  // 车辆在移动：30 秒刷新一次（后台标签页自动停表），且不打扰未激活状态
  usePolling(load, 30000, { enabled: active, immediate: false });
  useEffect(() => () => {
    if (retryRef.current != null) { window.clearTimeout(retryRef.current); retryRef.current = null; }
  }, []);

  useEffect(() => {
    if (!map) return;
    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      // 取词上下文在点击那一刻读取，语言切换后无需重建监听器
      const c = ctxRef.current;
      showSharedPopup(map, (f.geometry as GeoJSON.Point).coordinates as [number, number],
        `
          <div class="ggip-popup-inner">
            <div class="popup-title">${esc(p.operator || c.t("vehicleFallback"))}</div>
            ${p.vehicle_type ? row(c.t("vehicleType"), p.vehicle_type) : ""}
            ${p.headsign ? row(c.t("destination"), p.headsign) : ""}
            ${p.bearing != null ? row(c.t("bearing"), `${formatDecimal(Number(p.bearing), c.lang, 0)}°`) : ""}
            ${row(c.t("updated"), fmtTime(p.ts, c.lang))}
            <div style="margin-top:5px;font-size:9px;opacity:.55">${esc(c.t("transitNote"))}</div>
          </div>`,
        OWNER_TRANSIT, { offset: 10, maxWidth: "280px" });
    };
    map.on("click", TRANSIT_LYR, onClick);
    return () => { map.off("click", TRANSIT_LYR, onClick); closeSharedPopup(OWNER_TRANSIT); };
  }, [map]);

  return null;
}

// ── 芬兰铁路列车实时位置 ──────────────────────────────────────────────────────

function FinlandTrainsLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has("trains-fi"));
  const dataRef = useRef<GeoJSON.FeatureCollection | null>(null);
  const loadingRef = useRef(false);
  // 弹窗文案在渲染期取词：语言变化时 useCatalog 重新给出 tx，点击时读 ref 里的最新值。
  const tx = useCatalog(TRANSPORT_LAYERS_TEXT, "transportLayers");
  const { language } = useI18n();
  const ctxRef = useRef<PopupCtx>({ t: tx, lang: language });
  ctxRef.current = { t: tx, lang: language };

  const retryRef = useRef<number | null>(null);
  const load = useCallback(async () => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    try {
      const r = await apiClient.get("/transport/trains/finland");
      dataRef.current = r.data as GeoJSON.FeatureCollection;
      ensureRef.current();
    } catch (err) {
      const status = (err as { response?: { status?: number } } | null)?.response?.status;
      if (!(status && status < 500)) {
        if (retryRef.current != null) window.clearTimeout(retryRef.current);
        retryRef.current = window.setTimeout(() => loadRef.current(), 10000);
      }
    }
    finally { loadingRef.current = false; }
  }, []);

  const ensure = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const on = useMapStore.getState().activeLayerIds.has("trains-fi");
    if (!on) {
      if (map.getLayer(FITRAIN_LYR)) map.removeLayer(FITRAIN_LYR);
      if (map.getSource(FITRAIN_SRC)) map.removeSource(FITRAIN_SRC);
      return;
    }
    if (!dataRef.current) return;
    const src = map.getSource(FITRAIN_SRC) as maplibregl.GeoJSONSource | undefined;
    if (src) { syncGeoJSONData(src, dataRef.current); return; }
    map.addSource(FITRAIN_SRC, { type: "geojson", data: dataRef.current });
    map.addLayer({
      id: FITRAIN_LYR, type: "circle", source: FITRAIN_SRC,
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 2.5, 8, 4.5, 12, 7],
        "circle-color": "#48e0a0",
        "circle-opacity": 0.9,
        "circle-stroke-color": "#062a1c",
        "circle-stroke-width": 1,
      },
    });
  }, [map]);

  const ensureRef = useRef(ensure);
  ensureRef.current = ensure;
  const loadRef = useRef(load);
  loadRef.current = load;

  useReconcile(map, ensure);
  useEffect(() => {
    if (!map) return;
    if (active) load();
    ensure();
  }, [map, active, load, ensure]);

  usePolling(load, 30000, { enabled: active, immediate: false });
  useEffect(() => () => {
    if (retryRef.current != null) { window.clearTimeout(retryRef.current); retryRef.current = null; }
  }, []);

  useEffect(() => {
    if (!map) return;
    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      // 取词上下文在点击那一刻读取，语言切换后无需重建监听器
      const c = ctxRef.current;
      showSharedPopup(map, (f.geometry as GeoJSON.Point).coordinates as [number, number],
        `
          <div class="ggip-popup-inner">
            <div class="popup-title">${esc(c.t("trainTitle", { n: String(p.train_number ?? "—") }))}</div>
            ${row(c.t("operatingDay"), p.departure_date)}
            ${p.speed != null ? row(c.t("speed"), c.t("kmhUnit", { v: formatDecimal(Number(p.speed), c.lang, 0) })) : ""}
            ${row(c.t("updated"), p.ts)}
            <div style="margin-top:5px;font-size:9px;opacity:.55">${esc(c.t("trainNote"))}</div>
          </div>`,
        OWNER_FITRAIN, { offset: 10, maxWidth: "280px" });
    };
    map.on("click", FITRAIN_LYR, onClick);
    return () => { map.off("click", FITRAIN_LYR, onClick); closeSharedPopup(OWNER_FITRAIN); };
  }, [map]);

  return null;
}

// ── 芬兰路网 TMS 交通传感器 ────────────────────────────────────────────────────
// Digitraffic (Fintraffic) 路侧传感器：每个测站两个方向的车速(km/h)/流量(kpl/h)。
// 无自由流速度参考，按平均车速绝对分档着色（<40 拥堵红 → >100 畅通绿）。

function RoadTmsLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has("road-tms"));
  const dataRef = useRef<GeoJSON.FeatureCollection | null>(null);
  const loadingRef = useRef(false);
  // 弹窗文案在渲染期取词：语言变化时 useCatalog 重新给出 tx，点击时读 ref 里的最新值。
  const tx = useCatalog(TRANSPORT_LAYERS_TEXT, "transportLayers");
  const { language } = useI18n();
  const ctxRef = useRef<PopupCtx>({ t: tx, lang: language });
  ctxRef.current = { t: tx, lang: language };

  const retryRef = useRef<number | null>(null);
  const load = useCallback(async () => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    try {
      const r = await apiClient.get("/transport/road/tms");
      const fc = r.data as GeoJSON.FeatureCollection;
      // speed_avg 取数侧补算（双方向均值，缺一侧用另一侧；双缺不给该属性），
      // 供 circle-color 的 interpolate 表达式读取，避免在表达式里做除法判空
      for (const f of fc.features) {
        const p = (f.properties ?? {}) as any;
        const s1 = p.speed1 != null && Number.isFinite(Number(p.speed1)) ? Number(p.speed1) : null;
        const s2 = p.speed2 != null && Number.isFinite(Number(p.speed2)) ? Number(p.speed2) : null;
        const avg = s1 != null && s2 != null ? (s1 + s2) / 2 : (s1 ?? s2);
        if (avg != null) p.speed_avg = avg; else delete p.speed_avg;
        f.properties = p;
      }
      dataRef.current = fc;
      ensureRef.current();
    } catch (err) {
      const status = (err as { response?: { status?: number } } | null)?.response?.status;
      if (!(status && status < 500)) {
        if (retryRef.current != null) window.clearTimeout(retryRef.current);
        retryRef.current = window.setTimeout(() => loadRef.current(), 10000);
      }
    }
    finally { loadingRef.current = false; }
  }, []);

  const ensure = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const on = useMapStore.getState().activeLayerIds.has("road-tms");
    if (!on) {
      if (map.getLayer(ROAD_LYR)) map.removeLayer(ROAD_LYR);
      if (map.getSource(ROAD_SRC)) map.removeSource(ROAD_SRC);
      return;
    }
    if (!dataRef.current) return;
    const src = map.getSource(ROAD_SRC) as maplibregl.GeoJSONSource | undefined;
    if (src) { syncGeoJSONData(src, dataRef.current); return; }
    map.addSource(ROAD_SRC, { type: "geojson", data: dataRef.current });
    map.addLayer({
      id: ROAD_LYR, type: "circle", source: ROAD_SRC, minzoom: 6,
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, 2.5, 12, 5],
        // 平均车速分档：0 红 / 40 橙 / 70 黄 / 100 绿；双方向均无读数给中性灰，
        // 用 case+has 包住 interpolate —— get 到 null 会让 interpolate 表达式报错刷屏
        "circle-color": [
          "case", ["has", "speed_avg"],
          ["interpolate", ["linear"], ["get", "speed_avg"], 0, "#ff3b30", 40, "#ff9500", 70, "#ffd60a", 100, "#30d158"],
          "#5a6470",
        ],
        "circle-opacity": 0.8,
        "circle-stroke-color": "#0a0f14",
        "circle-stroke-width": 0.7,
      },
    } as any);
  }, [map]);

  const ensureRef = useRef(ensure);
  ensureRef.current = ensure;
  const loadRef = useRef(load);
  loadRef.current = load;

  useReconcile(map, ensure);
  useEffect(() => {
    if (!map) return;
    if (active) load();
    ensure();
  }, [map, active, load, ensure]);

  // 后端缓存 120s、传感器约 1 分钟级更新：2 分钟轮询足够
  usePolling(load, 120000, { enabled: active, immediate: false });
  useEffect(() => () => {
    if (retryRef.current != null) { window.clearTimeout(retryRef.current); retryRef.current = null; }
  }, []);

  useEffect(() => {
    if (!map) return;
    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      // 取词上下文在点击那一刻读取，语言切换后无需重建监听器
      const c = ctxRef.current;
      const title = p.name || (p.tmsNumber != null ? `TMS ${p.tmsNumber}` : c.t("tmsFallback"));
      showSharedPopup(map, (f.geometry as GeoJSON.Point).coordinates as [number, number],
        `
          <div class="ggip-popup-inner">
            <div class="popup-title">${esc(title)}</div>
            ${p.tmsNumber != null ? row(c.t("tmsStationNo"), p.tmsNumber) : ""}
            ${row(c.t("tmsDirection1"), fmtSpeedFlow(p.speed1, p.flow1, c))}
            ${row(c.t("tmsDirection2"), fmtSpeedFlow(p.speed2, p.flow2, c))}
            ${row(c.t("updated"), p.dataUpdatedTime)}
            <div style="margin-top:5px;font-size:9px;opacity:.55">${esc(c.t("roadNote"))}</div>
          </div>`,
        OWNER_ROAD, { offset: 10, maxWidth: "280px" });
    };
    map.on("click", ROAD_LYR, onClick);
    return () => { map.off("click", ROAD_LYR, onClick); closeSharedPopup(OWNER_ROAD); };
  }, [map]);

  return null;
}

// ── 港口运营中断事件区（PortWatch/IMF）────────────────────────────────────────
// 气旋(TC)/洪水(FL)/干旱(DR) 影响范围多边形，按警报级别着色；几何为 Polygon 或
// MultiPolygon —— filter 必须同时含两者（历史教训：只写 Polygon 会把
// MultiPolygon 整层滤空，表现为"开关开了却什么都没有"）。

const DISR_COLOR: any = ["match", ["get", "alertlevel"], "RED", "#ff453a", "ORANGE", "#ff9500", "#ffd60a"];

function DisruptionsLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has("transport-disruptions"));
  const dataRef = useRef<GeoJSON.FeatureCollection | null>(null);
  const loadingRef = useRef(false);
  // 弹窗文案在渲染期取词：语言变化时 useCatalog 重新给出 tx，点击时读 ref 里的最新值。
  const tx = useCatalog(TRANSPORT_LAYERS_TEXT, "transportLayers");
  const { language } = useI18n();
  const ctxRef = useRef<PopupCtx>({ t: tx, lang: language });
  ctxRef.current = { t: tx, lang: language };

  const retryRef = useRef<number | null>(null);
  const load = useCallback(async () => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    try {
      // PortWatch 事件聚合首次可能较慢：放宽到 60s（结果有 6h 服务端缓存）
      const r = await apiClient.get("/transport/ports/disruptions", { timeout: 60000 });
      dataRef.current = r.data as GeoJSON.FeatureCollection;
      ensureRef.current();
    } catch (err) {
      const status = (err as { response?: { status?: number } } | null)?.response?.status;
      if (!(status && status < 500)) {
        if (retryRef.current != null) window.clearTimeout(retryRef.current);
        retryRef.current = window.setTimeout(() => loadRef.current(), 10000);
      }
    }
    finally { loadingRef.current = false; }
  }, []);

  const ensure = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const on = useMapStore.getState().activeLayerIds.has("transport-disruptions");
    if (!on) {
      for (const id of [DISR_FILL, DISR_LINE]) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(DISR_SRC)) map.removeSource(DISR_SRC);
      return;
    }
    if (!dataRef.current) return;
    const src = map.getSource(DISR_SRC) as maplibregl.GeoJSONSource | undefined;
    if (src) { syncGeoJSONData(src, dataRef.current); return; }
    map.addSource(DISR_SRC, { type: "geojson", data: dataRef.current });
    const geomFilter: any = ["in", ["geometry-type"], ["literal", ["Polygon", "MultiPolygon"]]];
    map.addLayer({
      id: DISR_FILL, type: "fill", source: DISR_SRC, filter: geomFilter,
      paint: { "fill-color": DISR_COLOR, "fill-opacity": 0.18 },
    } as any);
    map.addLayer({
      id: DISR_LINE, type: "line", source: DISR_SRC, filter: geomFilter,
      paint: { "line-color": DISR_COLOR, "line-width": 1.5, "line-opacity": 0.9 },
    } as any);
  }, [map]);

  const ensureRef = useRef(ensure);
  ensureRef.current = ensure;
  const loadRef = useRef(load);
  loadRef.current = load;

  useReconcile(map, ensure);
  useEffect(() => {
    if (!map) return;
    if (active) load();
    ensure();
  }, [map, active, load, ensure]);
  useEffect(() => () => {
    if (retryRef.current != null) { window.clearTimeout(retryRef.current); retryRef.current = null; }
  }, []);

  useEffect(() => {
    if (!map) return;
    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      // 取词上下文在点击那一刻读取，语言切换后无需重建监听器
      const c = ctxRef.current;
      // 面要素没有单点坐标：弹窗锚在点击处
      const nPorts = p.n_affectedports ?? (Array.isArray(p.affectedports) ? p.affectedports.length : null);
      const desc = htmlToText(p.htmldescription);
      const typeKey = DISR_TYPE_KEY[String(p.eventtype)];
      const typeText = typeKey ? c.t(typeKey) : p.eventtype;
      showSharedPopup(map, e.lngLat,
        `
          <div class="ggip-popup-inner">
            <div class="popup-title">${esc(p.eventname || p.eventtype)}</div>
            ${row(c.t("typeLabel"), typeText)}
            ${row(c.t("alertLevel"), p.alertlevel)}
            ${p.severitytext ? row(c.t("severity"), p.severitytext) : ""}
            ${p.country ? row(c.t("countryRegion"), p.country) : ""}
            ${row(c.t("dateRange"), `${fmtMsDate(p.fromdate, c.lang)} ~ ${fmtMsDate(p.todate, c.lang)}`)}
            ${nPorts != null ? row(c.t("affectedPorts"), c.t("portCountUnit", { v: formatNumber(Number(nPorts), c.lang) })) : ""}
            ${desc ? `<div style="margin-top:4px;font-size:10px;line-height:1.5;opacity:.8">${esc(desc)}</div>` : ""}
            <div style="margin-top:5px;font-size:9px;opacity:.55">${esc(c.t("disrNote"))}</div>
          </div>`,
        OWNER_DISR, { offset: 10, maxWidth: "280px" });
    };
    map.on("click", DISR_FILL, onClick);
    map.on("click", DISR_LINE, onClick);
    return () => {
      map.off("click", DISR_FILL, onClick);
      map.off("click", DISR_LINE, onClick);
      closeSharedPopup(OWNER_DISR);
    };
  }, [map]);

  return null;
}

// ── 全球共享单车（CityBikes 聚合 800+ 运营商） ─────────────────────────────────
// 两级下钻：运营商中心点一次性加载（变化很慢，命中后端 6h 缓存）；点击某个运营商
// 才按需拉取它的实时站点（车辆/空位），单独一层展示——不会一次性拉取全部
// 800+ 家运营商的站点明细，那既没必要也会把上游打崩。

function bikeStationRatio(ratio: unknown, lang: Language): string {
  if (ratio == null) return "—";
  return `${formatDecimal(Number(ratio) * 100, lang, 0)}%`;
}

function BikeshareLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has("transport-bikeshare"));
  const networksRef = useRef<GeoJSON.FeatureCollection | null>(null);
  const loadingRef = useRef(false);
  const retryRef = useRef<number | null>(null);
  const stationsAbortRef = useRef<AbortController | null>(null);
  const [selected, setSelected] = useState<{ id: string; name: string } | null>(null);
  // 弹窗文案在渲染期取词：语言变化时 useCatalog 重新给出 tx，点击时读 ref 里的最新值。
  const tx = useCatalog(TRANSPORT_LAYERS_TEXT, "transportLayers");
  const { language } = useI18n();
  const ctxRef = useRef<PopupCtx>({ t: tx, lang: language });
  ctxRef.current = { t: tx, lang: language };

  const load = useCallback(async () => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    try {
      const r = await apiClient.get("/transport/bikeshare/networks", { timeout: 30000 });
      networksRef.current = r.data as GeoJSON.FeatureCollection;
      ensureRef.current();
    } catch (err) {
      const status = (err as { response?: { status?: number } } | null)?.response?.status;
      if (!(status && status < 500)) {
        if (retryRef.current != null) window.clearTimeout(retryRef.current);
        retryRef.current = window.setTimeout(() => loadRef.current(), 10000);
      }
    } finally { loadingRef.current = false; }
  }, []);

  const ensure = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const on = useMapStore.getState().activeLayerIds.has("transport-bikeshare");
    if (!on) {
      for (const id of [BIKE_STA_LYR, BIKE_NET_LYR]) if (map.getLayer(id)) map.removeLayer(id);
      for (const id of [BIKE_STA_SRC, BIKE_NET_SRC]) if (map.getSource(id)) map.removeSource(id);
      return;
    }
    if (!map.getSource(BIKE_NET_SRC)) {
      map.addSource(BIKE_NET_SRC, { type: "geojson", data: networksRef.current || EMPTY_FC });
      map.addLayer({
        id: BIKE_NET_LYR, type: "circle", source: BIKE_NET_SRC,
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 3, 8, 6, 14, 9],
          "circle-color": "#30d67a",
          "circle-opacity": 0.55,
          "circle-stroke-color": "#0c3a20",
          "circle-stroke-width": 1,
        },
      });
    } else if (networksRef.current) {
      syncGeoJSONData(map.getSource(BIKE_NET_SRC) as maplibregl.GeoJSONSource, networksRef.current);
    }
    if (!map.getSource(BIKE_STA_SRC)) {
      map.addSource(BIKE_STA_SRC, { type: "geojson", data: EMPTY_FC });
      map.addLayer({
        id: BIKE_STA_LYR, type: "circle", source: BIKE_STA_SRC,
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 3.5, 16, 8],
          // 可用车辆占比：0 红(空)→ 0.4 黄 → 1 绿(满)，无法判断容量给中性灰
          "circle-color": [
            "case", ["==", ["get", "ratio"], null], "#5a6470",
            ["interpolate", ["linear"], ["get", "ratio"], 0, "#ff453a", 0.4, "#ffd60a", 1, "#30d67a"],
          ],
          "circle-opacity": 0.9,
          "circle-stroke-color": "#0a1f12",
          "circle-stroke-width": 0.8,
        },
      } as any);
    }
  }, [map]);

  const ensureRef = useRef(ensure);
  ensureRef.current = ensure;
  const loadRef = useRef(load);
  loadRef.current = load;

  useReconcile(map, ensure);
  useEffect(() => {
    if (!map) return;
    if (active) load();
    else setSelected(null);
    ensure();
  }, [map, active, load, ensure]);
  useEffect(() => () => {
    if (retryRef.current != null) { window.clearTimeout(retryRef.current); retryRef.current = null; }
    stationsAbortRef.current?.abort();
  }, []);

  // 站点级数据只对"当前选中的运营商"按需拉取，5xx 会话内静默(popup 已在点击处报过错)，
  // 无需再挂 5xx 自动重试——用户会再次点击或等下一轮轮询。
  const fetchStations = useCallback(async (id: string): Promise<GeoJSON.FeatureCollection | null> => {
    stationsAbortRef.current?.abort();
    const controller = new AbortController();
    stationsAbortRef.current = controller;
    try {
      const r = await apiClient.get("/transport/bikeshare/stations", {
        params: { network: id }, signal: controller.signal, timeout: 20000,
      });
      return r.data as GeoJSON.FeatureCollection;
    } catch (err: any) {
      if (controller.signal.aborted || err?.code === "ERR_CANCELED") return null;
      return null;
    }
  }, []);

  // 已选运营商时 60s 静默刷新站点可用性(GBFS 通常分钟级更新)，不重开弹窗打扰用户
  usePolling(async () => {
    if (!selected || !map) return;
    const fc = await fetchStations(selected.id);
    if (!fc) return;
    (map.getSource(BIKE_STA_SRC) as maplibregl.GeoJSONSource | undefined)?.setData(fc);
  }, 60000, { enabled: active && !!selected, immediate: false });

  useEffect(() => {
    if (!map) return;
    const onClickNetwork = async (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      // 取词上下文在点击那一刻读取，语言切换后无需重建监听器
      const c = ctxRef.current;
      const coord = (f.geometry as GeoJSON.Point).coordinates as [number, number];
      const id = String(p.id), name = String(p.name ?? id);
      const head = `<div class="ggip-popup-inner"><div class="popup-title">${esc(name)}</div>` +
        `${row(c.t("city"), p.city)}${row(c.t("company"), p.company)}`;
      setSelected({ id, name });
      showSharedPopup(map, coord,
        `${head}<div style="margin-top:6px;font-size:10px;color:var(--text-2)">${esc(c.t("bikeshareLoading"))}</div></div>`,
        OWNER_BIKE, { offset: 10, maxWidth: "260px" });
      const fc = await fetchStations(id);
      const src = map.getSource(BIKE_STA_SRC) as maplibregl.GeoJSONSource | undefined;
      if (!fc) {
        src?.setData(EMPTY_FC);
        showSharedPopup(map, coord,
          `${head}<div style="margin-top:6px;font-size:10px;color:var(--red)">${esc(c.t("bikeshareUnavailable"))}</div></div>`,
          OWNER_BIKE, { offset: 10, maxWidth: "260px" });
        return;
      }
      src?.setData(fc);
      const total = fc.features.length;
      const bikes = fc.features.reduce((s, ft) => s + (Number((ft.properties as any)?.free_bikes) || 0), 0);
      showSharedPopup(map, coord,
        `${head}${row(c.t("stationCount"), formatNumber(total, c.lang))}` +
        `${row(c.t("freeBikesNow"), c.t("bikesApproxUnit", { v: formatNumber(bikes, c.lang) }))}` +
        `<div style="margin-top:5px;font-size:9px;opacity:.55">${esc(c.t("bikeshareNote"))}</div></div>`,
        OWNER_BIKE, { offset: 10, maxWidth: "260px" });
    };
    const onClickStation = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      const c = ctxRef.current;
      showSharedPopup(map, (f.geometry as GeoJSON.Point).coordinates as [number, number],
        `
          <div class="ggip-popup-inner">
            <div class="popup-title">${esc(p.name || c.t("stationFallback"))}</div>
            ${row(c.t("availableBikes"), p.free_bikes ?? "—")}
            ${row(c.t("emptySlots"), p.empty_slots ?? "—")}
            ${row(c.t("availabilityRatio"), bikeStationRatio(p.ratio, c.lang))}
            <div style="margin-top:5px;font-size:9px;opacity:.55">${esc(c.t("stationNote"))}</div>
          </div>`,
        OWNER_BIKE, { offset: 10, maxWidth: "240px" });
    };
    map.on("click", BIKE_NET_LYR, onClickNetwork);
    map.on("click", BIKE_STA_LYR, onClickStation);
    return () => {
      map.off("click", BIKE_NET_LYR, onClickNetwork);
      map.off("click", BIKE_STA_LYR, onClickStation);
      closeSharedPopup(OWNER_BIKE);
    };
  }, [map, fetchStations]);

  return null;
}

export default function TransportLayers() {
  return (
    <>
      <PortActivityLayer />
      <TransitVehiclesLayer />
      <FinlandTrainsLayer />
      <RoadTmsLayer />
      <DisruptionsLayer />
      <BikeshareLayer />
    </>
  );
}
