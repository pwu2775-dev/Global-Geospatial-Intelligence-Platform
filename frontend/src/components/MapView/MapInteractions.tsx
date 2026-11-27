import { useDisplayedAircraft, useDisplayedShips } from "../../hooks/useDisplayedTargets";
/**
 * 地图交互中枢：
 *  - 点击路由：测量模式 → 加测点；否则点中飞机/船 → 选中（右侧详情面板），点空白 → 该点天气。
 *  - 选中实体时绘制历史航迹线。
 *  - Google Earth 风格测量工具：距离 / 面积。
 *
 * 多语言：测量读数据条、模式标签、手势提示、密度档位、出行方式与按钮文案全部走
 * MAP_INTERACTIONS_TEXT 三语目录；取词发生在渲染期（useCatalog / useI18n），点击处理器
 * 读 ref 里的最新值，模块顶层零翻译调用。距离 / 面积 / 时长 / 人数一律走 Intl。
 */

import { thermalClickClaimed } from "../../utils/urbanThermal/clickGuard";
import { historyTyphoonClickClaimed } from "../../utils/globalClimate/typhoonClickGuard";
import { useEffect, useRef, useState, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap, AC_LAYER } from "./MapView";
import { SHIP_LAYER_MOVING, SHIP_LAYER_STOPPED } from "./ShipLayer";
import { AP_LAYERS } from "./AirportsLayer";
import { PORT_LAYERS } from "./PortsLayer";
import { POWER_PICK_LAYERS } from "./PowerGridLayer";
import { CONFLICT_PICK_LAYERS } from "./ConflictLayer";
import { WXALERT_FILL } from "./WeatherAlertsLayer";
import { INFRA_EXTRA_PICK_LAYERS } from "./InfraExtraLayers";
import { OVERPASS_PICK_LAYERS } from "./OverpassLayer";
import { RADIO_LAYER, RADIO_PICK_LAYERS } from "./RadioStationLayer";
import { HF_LAYER, HF_PICK_LAYERS } from "./HFReceiverLayer";
import { HUM_PICK_LAYERS } from "./HumanitarianLayers";
import { TIDE_PICK_LAYERS } from "./TideLayer";
import { ALL_FEATURE_LAYER_IDS } from "./FeatureLayers";
import { OONI_PICK_LAYERS } from "./OoniCountryLayer";
import { useThematicStore } from "../../store/thematicStore";
import { DISASTER_PICK_LAYERS } from "./DisasterLayers";
import { TRANSPORT_PICK_LAYERS } from "./TransportLayers";
import { NAV_PICK_LAYERS } from "./NavaidsLayer";
import { WP_PT } from "./WaypointsLayer";
import { MAPILLARY_PICK_LAYERS } from "./MapillaryLayer";
import { MODELS3D_PICK_LAYERS } from "./ModelRepoLayer";
import { POWER_LIVE_PICK_LAYERS } from "./PowerLiveLayer";
import { RECON_DOT, RECON_RING } from "./ReconLayers";
import { FIRMS_LYR } from "./FirmsLayer";
import { useBroadcastStore } from "../../store/broadcastStore";
import RoutePanel, { type RouteData } from "./RoutePanel";
import TerrainProfileChart from "./TerrainProfileChart";
import { satPick } from "./Satellites3DLayer";
import { acPick } from "./Aircraft3DLayer";
import { useDataStore } from "../../store/dataStore";
import { useMapStore } from "../../store/mapStore";
import { useSimulationStore } from "../../store/simulationStore";
import { useEarthquakeStore } from "../../store/earthquakeStore";
import { useFloodStore } from "../../store/floodStore";
import { useTsunamiStore } from "../../store/tsunamiStore";
import { useWildfireStore } from "../../store/wildfireStore";
import { useStormStore } from "../../store/stormStore";
import { useEvacuationStore } from "../../store/evacuationStore";
import { useUtilityStore } from "../../store/utilityStore";
import { useAsteroidStore } from "../../store/asteroidStore";
import { usePlotStore } from "../../store/plotStore";
import { measureToPlot } from "../../utils/measureToPlot";
import { usePlotUiStore } from "../../store/plotUiStore";
import { PLOT_PICK_LAYERS } from "./PlotLayer";
import { ADIZ_PICK_LAYERS } from "./TaiwanAdizLayer";
import { SUBSOLAR_PICK_LAYERS } from "./SubsolarLayer";
import { useMosaicStore } from "../../store/mosaicStore";
import { useRegionExportStore } from "../../store/regionExportStore";
import { fetchAircraftTrack } from "../../api/aircraft";
import { fetchShipTrack } from "../../api/ships";
import { styleReady } from "../../utils/styleReady";
import { createHoverQuery, groupHoverLayers } from "../../utils/hoverQuery";
import { useCatalog } from "../../i18n/catalog";
import { formatDecimal, formatNumber, useI18n, type Language } from "../../i18n";
import { MAP_INTERACTIONS_TEXT } from "../../i18n/catalogs/mapInteractionsUi";

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

const TRACK_SRC = "ggip-track";
const TRACK_LINE = "ggip-track-line";
const TRACK_PRED = "ggip-track-pred";
const SEL_SRC = "ggip-sel";
const SEL_GLOW = "ggip-sel-glow";
const SEL_RING = "ggip-sel-ring";
const SAT_LAYER = "ggip-sats-layer";

// 全部可交互矢量图层（用于命中容差与避免误判为天气点）。
// FeatureLayers 的 22 个图层此前只手动列了 12 个字面量——遗漏的 10 个
// （风电/光伏/火电/科考站/射电望远镜/天文台/油田/海上平台/战略地下设施/海缆）
// 点击时虽然会正常弹出自己的详情弹窗，但同时会被误判为"点了空白处"，
// 顺带把右侧天气面板也切换掉。改为直接复用 FeatureLayers 导出的完整清单，
// 不再手动罗列，避免两处列表将来继续走偏。
const INTERACTIVE = [
  ...PLOT_PICK_LAYERS, ...ADIZ_PICK_LAYERS, ...SUBSOLAR_PICK_LAYERS, AC_LAYER, "ggip-mil-ac-layer", SHIP_LAYER_MOVING, SHIP_LAYER_STOPPED, SAT_LAYER,
  ...AP_LAYERS, ...PORT_LAYERS, ...POWER_PICK_LAYERS, ...CONFLICT_PICK_LAYERS,
  "ggip-quakes-layer", "ggip-cyc-center", "ggip-cyc-pt", WXALERT_FILL, "ggip-chokepoint-dot",
  ...INFRA_EXTRA_PICK_LAYERS, ...OVERPASS_PICK_LAYERS, ...RADIO_PICK_LAYERS, ...TIDE_PICK_LAYERS,
  ...HF_PICK_LAYERS, ...HUM_PICK_LAYERS, ...ALL_FEATURE_LAYER_IDS, ...OONI_PICK_LAYERS,
  ...DISASTER_PICK_LAYERS, ...TRANSPORT_PICK_LAYERS, ...MAPILLARY_PICK_LAYERS,
  ...MODELS3D_PICK_LAYERS, ...POWER_LIVE_PICK_LAYERS,
  RECON_DOT, RECON_RING, FIRMS_LYR,
  "astro-sun-dot", "astro-moon-dot",
  // 导航台/航点与推演快照的航空器/船舶点：各自已有弹窗，命中时不得落入
  // "点空白 → 位置检查器"的回退（否则点航标会顺带拉起右侧详情面板）
  ...NAV_PICK_LAYERS, WP_PT, "ggip-asteroid-aircraft", "ggip-asteroid-ship",
];

const boxAround = (p: maplibregl.Point, pad: number): [maplibregl.PointLike, maplibregl.PointLike] =>
  [[p.x - pad, p.y - pad], [p.x + pad, p.y + pad]];

// 鼠标停留后再检测。Firefox + 73 业务图层一次全量悬停查询约 140 ms；
// 按源分帧执行并允许新手势取消，不能用固定节流继续制造长任务。
const HOVER_DELAY_MS = 80;

function nearestFeature(map: maplibregl.Map, feats: maplibregl.MapGeoJSONFeature[], p: maplibregl.Point) {
  let best: maplibregl.MapGeoJSONFeature | null = null, bd = Infinity;
  for (const f of feats) {
    if (f.geometry.type !== "Point") { if (!best) best = f; continue; }
    const c = map.project((f.geometry as GeoJSON.Point).coordinates as [number, number]);
    const d = Math.hypot(c.x - p.x, c.y - p.y);
    if (d < bd) { bd = d; best = f; }
  }
  return best ?? feats[0] ?? null;
}

// 大圆推算（用于预测航迹）
function destPoint(lat: number, lon: number, bearingDeg: number, distM: number): number[] {
  const R = 6371000, br = (bearingDeg * Math.PI) / 180, dr = distM / R;
  const la1 = (lat * Math.PI) / 180, lo1 = (lon * Math.PI) / 180;
  const la2 = Math.asin(Math.sin(la1) * Math.cos(dr) + Math.cos(la1) * Math.sin(dr) * Math.cos(br));
  const lo2 = lo1 + Math.atan2(Math.sin(br) * Math.sin(dr) * Math.cos(la1), Math.cos(dr) - Math.sin(la1) * Math.sin(la2));
  return [(lo2 * 180) / Math.PI, (la2 * 180) / Math.PI];
}
function predictPath(lat: number, lon: number, bearing: number, speedMps: number, minutes: number, steps = 12): number[][] {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || speedMps <= 0) return [];
  const total = speedMps * minutes * 60;
  const pts: number[][] = [];
  for (let i = 0; i <= steps; i++) pts.push(destPoint(lat, lon, bearing, (total * i) / steps));
  return pts;
}
const MEAS_SRC = "ggip-measure";
const MEAS_LINE = "ggip-measure-line";
const MEAS_FILL = "ggip-measure-fill";
const MEAS_PT = "ggip-measure-pt";
const MEAS_ROUTE_CASING = "ggip-measure-route-casing";
const MEAS_ROUTE = "ggip-measure-route";
const MEAS_HALO = "ggip-measure-halo";
const MEAS_VTX0 = "ggip-measure-vtx0";
const MEAS_LABEL = "ggip-measure-label";

// ── 测量计算 ──────────────────────────────────────────────────────────────────
const toRad = (x: number) => (x * Math.PI) / 180;

function haversine(a: number[], b: number[]): number {
  const R = 6371000;
  const dLat = toRad(b[1] - a[1]); const dLng = toRad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function pathLength(pts: number[][]): number {
  let d = 0;
  for (let i = 1; i < pts.length; i++) d += haversine(pts[i - 1], pts[i]);
  return d;
}
function ringArea(pts: number[][]): number {
  if (pts.length < 3) return 0;
  const R = 6378137;
  let total = 0;
  for (let i = 0; i < pts.length; i++) {
    const [lng1, lat1] = pts[i];
    const [lng2, lat2] = pts[(i + 1) % pts.length];
    total += toRad(lng2 - lng1) * (2 + Math.sin(toRad(lat1)) + Math.sin(toRad(lat2)));
  }
  return Math.abs((total * R * R) / 2);
}
function fmtDist(m: number, lang: Language): string {
  return m < 1000 ? `${formatDecimal(m, lang, 0)} m` : `${formatDecimal(m / 1000, lang, 2)} km`;
}
function fmtArea(m2: number, lang: Language): string {
  return m2 < 1e6 ? `${formatDecimal(m2, lang, 0)} m²` : `${formatDecimal(m2 / 1e6, lang, 2)} km²`;
}

/** 与 useCatalog 返回值同签名；只在渲染期 / 事件里调用，模块顶层不调用。 */
type MeasureText = (id: string, values?: Record<string, string | number>) => string;

function fmtDuration(s: number, lang: Language, t: MeasureText): string {
  const m = Math.round(s / 60);
  if (m < 60) return t("durationMinutes", { m: formatNumber(m, lang) });
  return t("durationHoursMinutes", { h: formatNumber(Math.floor(m / 60), lang), m: formatNumber(m % 60, lang) });
}
// 人数：中文 / 日文按「万」分级，英文用千分位整读（都由 Intl 产出，不手写数字）
function fmtPeople(n: number, lang: Language, t: MeasureText): string {
  if (lang !== "en" && n >= 10000) return t("peopleTenThousand", { v: formatDecimal(n / 10000, lang, 1) });
  return t("peopleCount", { v: formatNumber(Math.round(n), lang) });
}
function centroid(pts: number[][]): number[] {
  let x = 0, y = 0;
  for (const p of pts) { x += p[0]; y += p[1]; }
  return [x / pts.length, y / pts.length];
}

export default function MapInteractions() {
  const map = useMap();
  const setSelected = useDataStore((s) => s.setSelected);
  const selected = useDataStore((s) => s.selected);
  const measureMode = useMapStore((s) => s.measureMode);
  // 读数与提示在渲染期取词：语言变化时 useCatalog 重新给出 tx，点击处理器读 ref 里的最新值。
  const tx = useCatalog(MAP_INTERACTIONS_TEXT, "mapInteractions");
  const { language } = useI18n();
  const ctxRef = useRef({ t: tx, lang: language });
  ctxRef.current = { t: tx, lang: language };

  const queryMode = useMapStore((s) => s.queryMode);
  const [vertices, setVertices] = useState<number[][]>([]);
  const [cursor, setCursor] = useState<number[] | null>(null);   // 实时光标(橡皮筋预览)
  const [finished, setFinished] = useState(false);               // 双击完成后停止预览
  const [density, setDensity] = useState(1);        // 人群密度(人/m²)：稀疏0.25/适中1/密集3（均匀密度的粗略估算，非实测）
  // 圈定区域后拉取的 OSM 聚落人口参考（地域性辅助，与密度档位估算并列、不混算）
  const [popNearby, setPopNearby] = useState<{ total: number; any_estimated: boolean; count: number } | null>(null);
  const [popNearbyError, setPopNearbyError] = useState(false);
  const [profile, setProfile] = useState<"driving" | "walking" | "cycling">("driving");
  const [route, setRoute] = useState<RouteData | null>(null);
  const [elevProfile, setElevProfile] = useState<{ profile: { d: number; e: number }[]; distance: number; min: number; max: number; gain: number; loss: number } | null>(null);
  const measureRef = useRef(measureMode);
  measureRef.current = measureMode;
  const queryRef = useRef(queryMode);
  queryRef.current = queryMode;
  // 核推演爆心取点：与 measure/query 同样的"让位"机制——用 ref 而不是把
  // pickMode 加进点击 effect 的依赖，避免每次开关都重新绑定这条热路径
  const nukePickMode = useSimulationStore((s) => s.pickMode);
  // 5 个新灾害推演各自的取点模式，与核推演同样的"让位"机制——任一开启都要
  // 把点击让给对应的 XxxLayer 处理，不参与 measure/query/普通点击路由
  const eqPickMode = useEarthquakeStore((s) => s.pickMode);
  const floodPickMode = useFloodStore((s) => s.pickMode);
  const tsunamiPickMode = useTsunamiStore((s) => s.pickMode);
  const wildfirePickMode = useWildfireStore((s) => s.pickMode);
  const stormPickMode = useStormStore((s) => s.pickMode);
  const evacPickMode = useEvacuationStore((s) => s.pickMode);
  // 供水供电推演的框选模式（拖拽画 bbox）与点选取点同属"让位"机制
  const utilityDrawMode = useUtilityStore((s) => s.drawMode);
  const asteroidPickMode = useAsteroidStore((s) => s.pickMode);
  const anyDisasterPick = nukePickMode || eqPickMode || floodPickMode || tsunamiPickMode || wildfirePickMode || stormPickMode || evacPickMode || utilityDrawMode || asteroidPickMode;
  const nukePickRef = useRef(anyDisasterPick);
  nukePickRef.current = anyDisasterPick;
  // 高分影像拼接工具的拖拽框选，同样的"让位"机制——由 SatelliteMosaicTool 自己处理点击
  const mosaicDrawMode = useMosaicStore((s) => s.drawMode);
  const mosaicRef = useRef(mosaicDrawMode !== "off");
  mosaicRef.current = mosaicDrawMode !== "off";
  // 区域数据导出（高程/路网/行政区划）的拖拽框选，同样的"让位"机制
  const regionExportDrawMode = useRegionExportStore((s) => s.drawMode);
  const plotTool = usePlotUiStore((s) => s.tool);
  const plotRef = useRef(plotTool !== "off");
  plotRef.current = plotTool !== "off";
  const regionExportRef = useRef(regionExportDrawMode !== "off");
  regionExportRef.current = regionExportDrawMode !== "off";

  // ── 点击路由 ────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!map) return;

    const onClick = (e: maplibregl.MapMouseEvent) => {
      if (thermalClickClaimed(e.lngLat)) return; // 城市热环境的选点/画线/点选格网由 UrbanThermalLayer 处理
      if (historyTyphoonClickClaimed(e.lngLat)) return; // 历史台风路径点由 HistoricalTyphoonLayer 弹窗
      if (queryRef.current !== "off") return;   // 空间查询模式由 SpatialQuery 处理
      if (nukePickRef.current) return;          // 灾害推演作用点取点由对应的 XxxLayer 处理
      if (mosaicRef.current) return;            // 高分影像拼接的框选由 SatelliteMosaicTool 处理
      if (regionExportRef.current) return;      // 区域数据导出的框选由 RegionExportTool 处理
      if (plotRef.current) return;              // 标绘绘制由 PlotLayer 处理
      if (measureRef.current !== "off") {
        const c = [e.lngLat.lng, e.lngLat.lat];
        setFinished(false);
        setVertices((v) => {
          const last = v[v.length - 1];
          if (last && Math.abs(last[0] - c[0]) + Math.abs(last[1] - c[1]) < 1e-9) return v;
          return [...v, c];
        });
        return;
      }
      if (useThematicStore.getState().active) {
        const thematicLayers = ['ggip-economic-thematic-circle', 'ggip-economic-thematic-fill'].filter(id => map.getLayer(id));
        if (thematicLayers.length && map.queryRenderedFeatures(e.point, { layers: thematicLayers }).some(f => f.properties?.code)) return;
      }
      const layers = INTERACTIVE.filter((id) => map.getLayer(id));
      const feats = layers.length ? map.queryRenderedFeatures(boxAround(e.point, 6), { layers }) : [];
      let f = feats.length ? nearestFeature(map, feats, e.point) : null;
      if (!f) {
        // 点在机场场区(跑道/滑行道/机坪)上 → 选中该场区所属最近机场
        const aero = ["ggip-aero-runway", "ggip-aero-taxi", "ggip-aero-apron"].filter((id) => map.getLayer(id));
        const onAero = aero.length && map.queryRenderedFeatures(boxAround(e.point, 6), { layers: aero }).length > 0;
        const apLayers = AP_LAYERS.filter((id) => map.getLayer(id));
        if (onAero && apLayers.length) {
          const aps = map.queryRenderedFeatures({ layers: apLayers });
          f = aps.length ? nearestFeature(map, aps, e.point) : null;
        }
      }
      // 三维地球上刚点中了自定义 WebGL 图层里的航天器/航空器 → 让位，不要覆盖为天气
      if (!f && (Date.now() - satPick.t < 350 || Date.now() - acPick.t < 350)) return;
      if (!f) {
        // 三维地球模式下，点在球体轮廓之外的星空背景上时，MapLibre 仍会给
        // e.lngLat 算出一个（并不真实存在的）经纬度——不做这个判断就会把点
        // 击星空当成点了地表某处，弹出位置检查器（2026-09-03 用户反馈）。
        // isPointOnMapSurface 是 MapLibre 官方提供的"这个屏幕点是否真的落在
        // 地图/地球表面"判断，globe 模式下落在球体外、或俯仰视角下点在地平线
        // 以上时都会返回 false，两种情况都不该弹出位置检查器。
        try {
          if (!map.transform.isPointOnMapSurface(e.point)) return;
        } catch { /* 判断本身失败时不影响原有行为，继续按点位置处理 */ }
        // 空白处统一进入位置检查器，由用户显式选择要查什么，
        // 不再因 broadcast-radio 图层是否开启而产生不同结果。
        setSelected({ kind: "location", lat: e.lngLat.lat, lon: e.lngLat.lng });
        return;
      }
      const id = f.layer.id;
      const c = (f.geometry as GeoJSON.Point).coordinates;
      if (id === AC_LAYER) {
        setSelected({ kind: "aircraft", props: { ...(f.properties as Record<string, unknown>), _lon: c[0], _lat: c[1] } });
      } else if (id === SHIP_LAYER_MOVING || id === SHIP_LAYER_STOPPED) {
        setSelected({ kind: "ship", mmsi: Number((f.properties as any).mmsi), local: String((f.properties as any).source || "").startsWith("local-ais") });
      } else if (id === SAT_LAYER) {
        const p = f.properties as any;
        setSelected({ kind: "satellite", norad: String(p.norad), name: String(p.name) });
      } else if (AP_LAYERS.includes(id)) {
        setSelected({ kind: "airport", props: { ...(f.properties as Record<string, unknown>), _lon: c[0], _lat: c[1] } });
      } else if (PORT_LAYERS.includes(id)) {
        setSelected({ kind: "port", props: { ...(f.properties as Record<string, unknown>), _lon: c[0], _lat: c[1] } });
      } else if (id === RADIO_LAYER) {
        // 点击地图电台点 → 直接收听
        const p = f.properties as any;
        useBroadcastStore.getState().play({
          kind: "radio", name: String(p.name || ctxRef.current.t("radioFallback")), url: String(p.url),
          needsResolve: !!Number(p.needs_resolve), favicon: p.favicon || null, homepage: p.homepage || null,
          meta: [p.country, p.codec, p.bitrate ? `${p.bitrate}kbps` : null].filter(Boolean).join(" · ") || null,
        });
      } else if (id === HF_LAYER) {
        // 短波接收站 → 右侧详情（含按频率调谐的直达链接）
        setSelected({ kind: "hfsdr", props: { ...(f.properties as Record<string, unknown>) } });
      }
      // 其余可交互图层（军机/火山/数据中心/气旋…）由各自弹窗处理，这里不再覆盖为天气
    };

    // 可交互图层清单只随图层增删变化，缓存下来；否则每次 mousemove 都要
    // 重建 ~80 元素数组并逐个 getLayer。
    let pickGroups: string[][] | null = null;
    let hoverTimer: ReturnType<typeof setTimeout> | null = null;
    const canHover = () => !thermalClickClaimed()
      && measureRef.current === "off" && queryRef.current === "off"
      && !nukePickRef.current && !mosaicRef.current && !regionExportRef.current && !plotRef.current
      && !map.isMoving() && !map.isZooming() && !map.isRotating();
    const hover = createHoverQuery(
      (point, layers) => canHover() && map.queryRenderedFeatures([point.x, point.y], { layers }).length > 0,
      (hit) => { if (canHover()) map.getCanvas().style.cursor = hit ? "pointer" : ""; },
    );
    const cancelHover = () => {
      if (hoverTimer !== null) clearTimeout(hoverTimer);
      hoverTimer = null;
      hover.cancel();
    };
    const invalidatePick = () => { cancelHover(); pickGroups = null; };
    const getPickGroups = () => pickGroups ??= groupHoverLayers(
      [...INTERACTIVE, "ggip-aero-runway", "ggip-aero-taxi", "ggip-aero-apron"],
      (id) => {
        const layer = map.getLayer(id);
        return layer ? { source: layer.source, visibility: map.getLayoutProperty(id, "visibility") } : undefined;
      },
    );
    const onMove = (e: maplibregl.MapMouseEvent) => {
      cancelHover();
      if (thermalClickClaimed()) { map.getCanvas().style.cursor = "crosshair"; return; }
      if (measureRef.current !== "off" || queryRef.current !== "off" || nukePickRef.current || mosaicRef.current || regionExportRef.current || plotRef.current) { map.getCanvas().style.cursor = "crosshair"; return; }
      // 拖拽/缩放过程中不做命中查询（queryRenderedFeatures 在平移时开销大 → 卡顿）
      if (map.isMoving() || map.isZooming() || map.isRotating()) return;
      const point = { x: e.point.x, y: e.point.y };
      hoverTimer = setTimeout(() => {
        hoverTimer = null;
        if (!map.isMoving() && !map.isZooming() && !map.isRotating()) hover.request(point, getPickGroups());
      }, HOVER_DELAY_MS);
    };

    map.on("click", onClick);
    map.on("mousemove", onMove);
    map.on("movestart", cancelHover);
    map.on("mouseout", cancelHover);
    map.on("styledata", invalidatePick);
    return () => {
      cancelHover();
      map.off("click", onClick);
      map.off("mousemove", onMove);
      map.off("movestart", cancelHover);
      map.off("mouseout", cancelHover);
      map.off("styledata", invalidatePick);
    };
  }, [map, setSelected]);

  // ── 切换测量模式时清空测点 ───────────────────────────────────────────────────
  useEffect(() => { setVertices([]); setCursor(null); setFinished(false); }, [measureMode]);

  // ── 测量交互增强：橡皮筋预览 / 右键撤销 / 双击完成 / Esc 取消 ───────────────────
  useEffect(() => {
    if (!map || measureMode === "off") return;
    map.doubleClickZoom.disable();
    let last = 0;
    const onMv = (e: maplibregl.MapMouseEvent) => {
      const now = performance.now(); if (now - last < 45) return; last = now;
      setCursor([e.lngLat.lng, e.lngLat.lat]);
    };
    const onCtx = (e: maplibregl.MapMouseEvent) => { e.preventDefault(); setFinished(false); setVertices((v) => v.slice(0, -1)); };
    const onDbl = (e: maplibregl.MapMouseEvent) => {
      e.preventDefault();
      // dblclick 前的两次 click 会各落一个顶点（第二次几乎与第一次重合），
      // 去掉重复的那一个，只保留真正的终点（同 PlotLayer 的语义）。
      setVertices((v) => {
        if (v.length >= 2) {
          const a = v[v.length - 2], b = v[v.length - 1];
          if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) < 1e-6) return v.slice(0, -1);
        }
        return v;
      });
      setFinished(true);
      setCursor(null);
    };
    const onKey = (ev: KeyboardEvent) => { if (ev.key === "Escape") { setVertices([]); setCursor(null); setFinished(false); } };
    map.on("mousemove", onMv); map.on("contextmenu", onCtx); map.on("dblclick", onDbl);
    window.addEventListener("keydown", onKey);
    return () => {
      map.off("mousemove", onMv); map.off("contextmenu", onCtx); map.off("dblclick", onDbl);
      window.removeEventListener("keydown", onKey);
      try { map.doubleClickZoom.enable(); } catch { /* */ }
      setCursor(null);
    };
  }, [map, measureMode]);

  // ── 路线规划：≥2 航点时请求 OSRM（FacilMap 式导航）───────────────────────────
  useEffect(() => {
    if (measureMode !== "route" || vertices.length < 2) { setRoute(null); return; }
    const coords = vertices.map((v) => `${v[0]},${v[1]}`).join(";");
    let cancelled = false;
    fetch(`${API}/osint/route?coords=${encodeURIComponent(coords)}&profile=${profile}`)
      .then((r) => r.json())
      .then((d) => { if (!cancelled) setRoute(d.geometry ? { geometry: d.geometry, distance: d.distance, duration: d.duration, profile: d.profile, steps: d.steps } : null); })
      .catch(() => { if (!cancelled) setRoute(null); });
    return () => { cancelled = true; };
  }, [measureMode, vertices, profile]);

  // ── 人群估算地域参考：圈定（双击完成）后拉取 bbox 内的 OSM 聚落人口 ─────────────
  useEffect(() => {
    if (measureMode !== "crowd" || !finished || vertices.length < 3) {
      setPopNearby(null);
      setPopNearbyError(false);
      return;
    }
    const lons = vertices.map((v) => v[0]), lats = vertices.map((v) => v[1]);
    const w = Math.min(...lons), e = Math.max(...lons), s = Math.min(...lats), n = Math.max(...lats);
    if (e - w > 3 || n - s > 3) { setPopNearby(null); setPopNearbyError(true); return; }
    let cancelled = false;
    fetch(`${API}/osint/population-nearby?bbox=${[w, s, e, n].join(",")}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => { if (!cancelled) { setPopNearby({ total: d.total, any_estimated: d.any_estimated, count: d.count }); setPopNearbyError(false); } })
      .catch(() => { if (!cancelled) { setPopNearby(null); setPopNearbyError(true); } });
    return () => { cancelled = true; };
  }, [measureMode, finished, vertices]);

  // ── 地形剖面：沿折线采样高程（专业地理/地质分析）─────────────────────────────
  useEffect(() => {
    if (measureMode !== "profile" || vertices.length < 2) { setElevProfile(null); return; }
    const path = vertices.map((v) => `${v[0]},${v[1]}`).join(";");
    let cancelled = false;
    fetch(`${API}/osint/elevation?path=${encodeURIComponent(path)}&samples=90`)
      .then((r) => r.json())
      .then((d) => { if (!cancelled) setElevProfile(d.profile && d.profile.length ? d : null); })
      .catch(() => { if (!cancelled) setElevProfile(null); });
    return () => { cancelled = true; };
  }, [measureMode, vertices]);

  // ── 测量图层渲染 ─────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!map) return;
    const ensure = () => {
      if (!styleReady(map)) return;
      if (!map.getSource(MEAS_SRC)) {
        map.addSource(MEAS_SRC, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addLayer({
          id: MEAS_FILL, type: "fill", source: MEAS_SRC,
          filter: ["==", ["geometry-type"], "Polygon"],
          paint: { "fill-color": "#44ff88", "fill-opacity": 0.14 },
        });
        // 导航路线：深色描边 + 亮蓝主线
        map.addLayer({
          id: MEAS_ROUTE_CASING, type: "line", source: MEAS_SRC,
          filter: ["==", ["get", "role"], "route"],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": "#0a1830", "line-width": 7, "line-opacity": 0.9 },
        });
        map.addLayer({
          id: MEAS_ROUTE, type: "line", source: MEAS_SRC,
          filter: ["==", ["get", "role"], "route"],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": "#3aa0ff", "line-width": 4, "line-opacity": 0.95 },
        });
        // 测量线：深色描边 + 亮绿主线（实线，清晰）
        const measLineFilter: any = ["all", ["==", ["geometry-type"], "LineString"], ["!=", ["get", "role"], "route"]];
        map.addLayer({
          id: MEAS_HALO, type: "line", source: MEAS_SRC, filter: measLineFilter,
          layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": "#06140c", "line-width": 5, "line-opacity": 0.55 },
        });
        map.addLayer({
          id: MEAS_LINE, type: "line", source: MEAS_SRC, filter: measLineFilter,
          layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": "#44ff88", "line-width": 2.2, "line-opacity": 0.95 },
        });
        map.addLayer({
          id: MEAS_PT, type: "circle", source: MEAS_SRC,
          filter: ["==", ["get", "role"], "vtx"],
          paint: { "circle-radius": 4, "circle-color": "#0a0a0a", "circle-stroke-color": "#44ff88", "circle-stroke-width": 1.6 },
        });
        map.addLayer({
          id: MEAS_VTX0, type: "circle", source: MEAS_SRC,
          filter: ["==", ["get", "role"], "vtx0"],
          paint: { "circle-radius": 5.5, "circle-color": "#44ff88", "circle-stroke-color": "#06140c", "circle-stroke-width": 1.8 },
        });
        map.addLayer({
          id: MEAS_LABEL, type: "symbol", source: MEAS_SRC,
          filter: ["==", ["get", "role"], "label"],
          layout: {
            "text-field": ["get", "label"], "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"],
            "text-size": 11, "text-anchor": "bottom", "text-offset": [0, -0.5], "text-allow-overlap": true,
          },
          paint: { "text-color": "#d8ffe8", "text-halo-color": "#06140c", "text-halo-width": 1.8 },
        });
      }
      const src = map.getSource(MEAS_SRC) as maplibregl.GeoJSONSource;
      const drawing = measureMode !== "off" && !finished && !!cursor && vertices.length >= 1;
      const pts = drawing ? [...vertices, cursor as number[]] : vertices;
      const feats: GeoJSON.Feature[] = [];
      // 已落点（首点高亮）
      vertices.forEach((c, i) => feats.push({ type: "Feature", geometry: { type: "Point", coordinates: c }, properties: { role: i === 0 ? "vtx0" : "vtx" } }));
      const label = (coord: number[], text: string) => feats.push({ type: "Feature", geometry: { type: "Point", coordinates: coord }, properties: { role: "label", label: text } });

      if (measureMode === "distance" || measureMode === "profile") {
        if (pts.length >= 2) {
          feats.push({ type: "Feature", geometry: { type: "LineString", coordinates: pts }, properties: {} });
          if (measureMode === "distance") {
            for (let i = 1; i < pts.length; i++) label([(pts[i - 1][0] + pts[i][0]) / 2, (pts[i - 1][1] + pts[i][1]) / 2], fmtDist(haversine(pts[i - 1], pts[i]), language));
            label(pts[pts.length - 1], "Σ " + fmtDist(pathLength(pts), language));
          }
        }
      } else if (measureMode === "area" || measureMode === "crowd") {
        if (pts.length >= 3) {
          feats.push({ type: "Feature", geometry: { type: "Polygon", coordinates: [[...pts, pts[0]]] }, properties: {} });
          const ar = ringArea(pts);
          label(centroid(pts), measureMode === "crowd"
            ? tx("crowdLabelShort", { area: fmtArea(ar, language), people: fmtPeople(ar * density, language, tx) })
            : fmtArea(ar, language));
        } else if (pts.length === 2) {
          feats.push({ type: "Feature", geometry: { type: "LineString", coordinates: pts }, properties: {} });
        }
      } else if (measureMode === "route" && route) {
        feats.push({ type: "Feature", geometry: route.geometry, properties: { role: "route" } });
      }
      src.setData({ type: "FeatureCollection", features: feats });
    };
    ensure();
    map.on("styledata", ensure);
    return () => { map.off("styledata", ensure); };
  }, [map, vertices, measureMode, route, cursor, finished, density, language, tx]);

  // ── 选中实体 → 航迹（历史累积 + 预测）+ 发光 + 图表数据 ───────────────────────
  const aircraft = useDisplayedAircraft();
  const ships = useDisplayedShips();
  const setSelectedTrack = useDataStore((s) => s.setSelectedTrack);

  const selRef = useRef(selected); selRef.current = selected;
  const acRef = useRef(aircraft); acRef.current = aircraft;
  const shRef = useRef(ships); shRef.current = ships;
  // 累积轨迹：coords[lon,lat]、alt(m)、spd(km/h 或 kn)、t(ms)
  const accRef = useRef<{ id: string; coords: number[][]; alt: number[]; spd: number[]; t: number[] }>(
    { id: "", coords: [], alt: [], spd: [], t: [] });

  const removeTrack = useCallback(() => {
    if (!map) return;
    for (const id of [TRACK_PRED, TRACK_LINE, SEL_RING, SEL_GLOW]) if (map.getLayer(id)) map.removeLayer(id);
    for (const id of [TRACK_SRC, SEL_SRC]) if (map.getSource(id)) map.removeSource(id);
  }, [map]);

  // 当前选中实体的实时状态
  const currentEntity = useCallback(() => {
    const sel = selRef.current;
    if (sel?.kind === "aircraft") {
      const icao = String((sel.props as any).icao24 || "");
      const a = acRef.current.find((x) => x.icao24 === icao);
      if (a && a.longitude != null) return { lon: a.longitude, lat: a.latitude, alt: a.altitude ?? 0, spd: (a.velocity ?? 0) * 3.6, hdg: a.heading ?? 0, predMin: 15, predSpd: a.velocity ?? 0 };
      if (String(sel.props.source || "").startsWith("local-sdr")) return null;
      const p = sel.props as any;
      return { lon: Number(p._lon), lat: Number(p._lat), alt: Number(p.altitude) || 0, spd: (Number(p.velocity) || 0) * 3.6, hdg: Number(p.heading) || 0, predMin: 15, predSpd: Number(p.velocity) || 0 };
    }
    if (sel?.kind === "ship") {
      const s = shRef.current.find((x) => x.mmsi === sel.mmsi);
      if (s && s.longitude != null) return { lon: s.longitude, lat: s.latitude, alt: 0, spd: s.sog ?? 0, hdg: s.cog ?? 0, predMin: 30, predSpd: (s.sog ?? 0) * 0.514444 };
    }
    return null;
  }, [map]);

  const redraw = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const sel = selRef.current;
    if (!sel || sel.kind === "weather") { removeTrack(); return; }
    const acc = accRef.current;
    const e = currentEntity();
    const pred = e && e.predSpd > 0.3 ? predictPath(e.lat, e.lon, e.hdg, e.predSpd, e.predMin) : [];
    const head = e ? [e.lon, e.lat] : (acc.coords[acc.coords.length - 1] || null);

    // 轨迹源
    const feats: GeoJSON.Feature[] = [];
    if (acc.coords.length > 1) feats.push({ type: "Feature", properties: { kind: "hist" }, geometry: { type: "LineString", coordinates: acc.coords } });
    if (pred.length > 1) feats.push({ type: "Feature", properties: { kind: "pred" }, geometry: { type: "LineString", coordinates: pred } });
    const trackFC: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: feats };
    const tsrc = map.getSource(TRACK_SRC) as maplibregl.GeoJSONSource | undefined;
    if (tsrc) tsrc.setData(trackFC);
    else {
      map.addSource(TRACK_SRC, { type: "geojson", data: trackFC });
      map.addLayer({ id: TRACK_LINE, type: "line", source: TRACK_SRC, filter: ["==", ["get", "kind"], "hist"], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#28a0c8", "line-width": 2, "line-opacity": 0.9, "line-blur": 0.3 } });
      map.addLayer({ id: TRACK_PRED, type: "line", source: TRACK_SRC, filter: ["==", ["get", "kind"], "pred"], layout: { "line-cap": "round" }, paint: { "line-color": "#ffaa00", "line-width": 1.6, "line-dasharray": [2, 2], "line-opacity": 0.85 } });
    }

    // 发光头标
    if (head && Number.isFinite(head[0])) {
      const gfc: GeoJSON.Feature = { type: "Feature", geometry: { type: "Point", coordinates: head }, properties: {} };
      const gsrc = map.getSource(SEL_SRC) as maplibregl.GeoJSONSource | undefined;
      if (gsrc) gsrc.setData(gfc as any);
      else {
        map.addSource(SEL_SRC, { type: "geojson", data: gfc as any });
        map.addLayer({ id: SEL_GLOW, type: "circle", source: SEL_SRC, paint: { "circle-radius": 22, "circle-color": "#28a0c8", "circle-opacity": 0.18, "circle-blur": 1 } });
        map.addLayer({ id: SEL_RING, type: "circle", source: SEL_SRC, paint: { "circle-radius": 9, "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": "#7fdfff", "circle-stroke-width": 2, "circle-stroke-opacity": 0.95 } });
      }
    }
  }, [map, currentEntity, removeTrack]);

  const appendPoint = useCallback(() => {
    const e = currentEntity();
    if (!e || !Number.isFinite(e.lon)) return;
    const acc = accRef.current;
    const last = acc.coords[acc.coords.length - 1];
    if (last && Math.abs(last[0] - e.lon) + Math.abs(last[1] - e.lat) < 0.0003) return; // 未明显移动
    acc.coords.push([e.lon, e.lat]); acc.alt.push(e.alt); acc.spd.push(e.spd); acc.t.push(Date.now());
    if (acc.coords.length > 400) { acc.coords.shift(); acc.alt.shift(); acc.spd.shift(); acc.t.shift(); }
    setSelectedTrack({ coords: [...acc.coords], alt: [...acc.alt], spd: [...acc.spd], t: [...acc.t] });
  }, [currentEntity, setSelectedTrack]);

  // 选中变化：重置并按历史种子初始化
  useEffect(() => {
    if (!map) return;
    accRef.current = { id: "", coords: [], alt: [], spd: [], t: [] };
    setSelectedTrack(null);
    removeTrack();
    if (!selected || selected.kind === "weather") return;

    let cancelled = false;
    const seed = (coords: number[][]) => {
      if (cancelled) return;
      accRef.current.coords = coords.map((c) => [c[0], c[1]]);
      accRef.current.alt = coords.map((c) => c[2] ?? 0);
      accRef.current.spd = coords.map(() => 0);
      accRef.current.t = coords.map(() => 0);
      appendPoint();
      redraw();
      setSelectedTrack({ ...accRef.current, coords: [...accRef.current.coords], alt: [...accRef.current.alt], spd: [...accRef.current.spd], t: [...accRef.current.t] });
    };

    if (selected.kind === "aircraft") {
      const icao = String((selected.props as any).icao24 || "");
      if (icao && !String(selected.props.source || "").startsWith("local-sdr")) fetchAircraftTrack(icao).then((t) => seed(t.coordinates)).catch(() => seed([]));
      else seed([]);
    } else if (selected.kind === "ship") {
      if (!selected.local) fetchShipTrack(selected.mmsi).then((c) => seed(c)).catch(() => seed([]));
      else seed([]);
    }
    return () => { cancelled = true; };
  }, [map, selected, appendPoint, redraw, removeTrack, setSelectedTrack]);

  // 实时数据更新 → 追加轨迹点并重绘
  useEffect(() => { appendPoint(); redraw(); }, [aircraft, ships, appendPoint, redraw]);

  // 稳定订阅：仅样式变化(切底图)时补绘；不监听 idle（redraw 会 setData，监听 idle 会触发刷新死循环）
  useEffect(() => {
    if (!map) return;
    map.on("styledata", redraw);
    return () => { map.off("styledata", redraw); removeTrack(); };
  }, [map, redraw, removeTrack]);

  // ── 测量读数浮窗 ─────────────────────────────────────────────────────────────
  if (measureMode === "off") return null;
  const LABEL = {
    distance: tx("measureDistance"), area: tx("measureArea"), crowd: tx("measureCrowd"),
    route: tx("measureRoute"), profile: tx("measureProfile"),
  }[measureMode];
  // 预览顶点（含光标橡皮筋）——读数随光标实时变化
  const pv = (!finished && cursor && vertices.length >= 1) ? [...vertices, cursor] : vertices;
  let readout = "";
  if (measureMode === "distance")
    readout = pv.length >= 2
      ? tx("readoutTotalDistance", { v: fmtDist(pathLength(pv), language) })
      : tx("hintDistance");
  else if (measureMode === "area")
    readout = pv.length >= 3
      ? tx("readoutAreaPerimeter", {
          area: fmtArea(ringArea(pv), language),
          perimeter: fmtDist(pathLength([...pv, pv[0]]), language),
        })
      : tx("hintArea");
  else if (measureMode === "crowd")
    readout = pv.length >= 3
      ? tx("readoutCrowdEstimate", {
          area: fmtArea(ringArea(pv), language),
          people: fmtPeople(ringArea(pv) * density, language, tx),
        }) + (popNearby && popNearby.total != null
          ? tx("readoutLocalReference", {
              people: fmtPeople(popNearby.total, language, tx),
              note: popNearby.any_estimated ? tx("localReferenceEstimated") : "",
            })
          : popNearbyError ? tx("localReferenceUnavailable") : "")
      : tx("hintCrowd");
  else if (measureMode === "route")
    readout = route
      ? tx("readoutRoute", {
          distance: fmtDist(route.distance, language),
          duration: fmtDuration(route.duration, language, tx),
        })
      : (vertices.length < 2 ? tx("hintRoute") : tx("hintRoutePlanning"));
  else
    readout = elevProfile
      ? tx("readoutProfile", {
          distance: fmtDist(elevProfile.distance, language),
          max: formatDecimal(elevProfile.max, language, 0),
          min: formatDecimal(elevProfile.min, language, 0),
        })
      : (vertices.length < 2 ? tx("hintProfile") : tx("hintProfileSampling"));

  const chip = (active: boolean): React.CSSProperties => ({
    border: `1px solid ${active ? "var(--accent)" : "var(--border-2)"}`,
    background: active ? "var(--accent-dim)" : "transparent",
    color: active ? "var(--accent-hi)" : "var(--text-3)",
    fontSize: 10, padding: "2px 7px", cursor: "pointer", fontFamily: "var(--font-mono)",
  });

  return (
    <>
    <div style={{
      position: "absolute", top: "calc(var(--header-h) + 10px)", left: "50%", transform: "translateX(-50%)",
      zIndex: 25,
      background: "var(--bg-1)", border: "1px solid var(--border-strong)",
      backdropFilter: "blur(20px)", padding: "7px 14px",
      fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--text)",
      display: "flex", alignItems: "center", gap: 12, whiteSpace: "nowrap",
      // 英 / 日文案比中文长，单行条最宽只占视口；超出部分由读数与手势提示各自
      // text-overflow: ellipsis 收尾，整条不再把地图挤出横向滚动。
      maxWidth: "calc(calc(100 * var(--zvw)) - 24px)", overflow: "hidden",
    }}>
      <span style={{ color: "var(--live)", fontWeight: 700, flexShrink: 0 }}>{LABEL}</span>
      <span title={readout} style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{readout}</span>
      <span
        title={tx("gestureHint")}
        style={{
          fontSize: 9, color: "var(--text-3)", borderLeft: "1px solid var(--border-2)", paddingLeft: 10,
          minWidth: 0, overflow: "hidden", textOverflow: "ellipsis",
        }}
      >
        {tx("gestureHint")}
      </span>

      {measureMode === "crowd" && (
        <span style={{ display: "flex", gap: 4, flexShrink: 0 }}>
          {([["densitySparse", 0.25], ["densityMedium", 1], ["densityDense", 3]] as [string, number][]).map(([key, d]) => (
            <button
              key={d}
              onClick={() => setDensity(d)}
              style={chip(density === d)}
              title={tx("densityTitle", { n: tx(key), v: formatNumber(d, language) })}
            >{tx(key)}</button>
          ))}
        </span>
      )}
      {measureMode === "route" && (
        <span style={{ display: "flex", gap: 4, flexShrink: 0 }}>
          {([["profileDriving", "driving"], ["profileWalking", "walking"], ["profileCycling", "cycling"]] as [string, typeof profile][]).map(([key, p]) => (
            <button key={p} onClick={() => setProfile(p)} style={chip(profile === p)}>{tx(key)}</button>
          ))}
        </span>
      )}

      {(() => {
        const draft = measureToPlot(measureMode, vertices, route, {
          distance: `Σ ${fmtDist(pathLength(vertices), language)}`,
          area: fmtArea(ringArea(vertices), language),
        });
        return draft ? (
          <button
            title={tx("saveAsPlotTitle")}
            onClick={() => {
              const st = usePlotStore.getState();
              if (draft.kind === "line") st.addLine(draft.coords, { label: draft.label, color: draft.color });
              else st.addPolygon(draft.coords, { label: draft.label, color: draft.color });
              usePlotUiStore.getState().setPanelOpen(true);
              setVertices([]); setCursor(null); setFinished(false);
              useMapStore.getState().setMeasureMode("off");
            }}
            style={{
              border: "1px solid var(--live)", background: "var(--accent-dim)", color: "var(--live)",
              fontSize: 11, padding: "2px 8px", cursor: "pointer", fontFamily: "var(--font-mono)",
              flexShrink: 0,
            }}
          >{tx("saveAsPlot")}</button>
        ) : null;
      })()}

      {vertices.length > 0 && (
        <button
          onClick={() => setVertices([])}
          style={{
            border: "1px solid var(--border-strong)", background: "transparent",
            color: "var(--text-dim)", fontSize: 11, padding: "2px 8px", cursor: "pointer",
            fontFamily: "var(--font-mono)", flexShrink: 0,
          }}
        >{tx("clear")}</button>
      )}
    </div>

    {measureMode === "route" && route && (
      <RoutePanel route={route} onClear={() => setVertices([])} />
    )}

    {measureMode === "profile" && elevProfile && (
      <div style={{
        position: "absolute", bottom: "calc(var(--status-h) + 10px)", left: "50%", transform: "translateX(-50%)",
        zIndex: 25, maxWidth: "calc(90 * var(--zvw))",
      }}>
        <TerrainProfileChart profile={elevProfile} />
      </div>
    )}
    </>
  );
}
