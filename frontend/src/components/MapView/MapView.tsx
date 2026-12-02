import { aircraftProvenance } from "../../utils/localTargets";
import { useCatalog, textOf, fill } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_MAP_LAYERS } from "../../i18n/catalogs/p6aMapLayers";
import { useDisplayedAircraft } from "../../hooks/useDisplayedTargets";
/** 地图主组件 — 底图 + GPU 渲染的飞机符号图层（GeoJSON，高性能不卡顿）。 */

import { useEffect, useRef, useState, useCallback, createContext, useContext } from "react";
import { isDemo } from "../../demo";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useMapStore } from "../../store/mapStore";
import type { AircraftPosition } from "../../types";
import { useReconcile } from "../../hooks/useReconcile";
import { disposeMap } from "../../utils/mapLifecycle";
import { skyForProjection } from "../../utils/mapSky";
import { activeMaptilerKey, advanceMaptilerKey } from "../../utils/maptilerKeys";
import {
  registerProtomapsProtocol, isProtomapsBasemap, buildProtomapsStyle,
  ensureProtomapsSourceUrl, PROTOMAPS_FALLBACK_ID, showBasemapNotice, protomapsUrlStale, protomapsSourceUrl,
} from "../../utils/protomaps";
import {
  applyMapLabelLanguage, currentLabelLanguage, resetMapLabelLanguageCache, useResolvedLabelLanguage,
} from "../../utils/mapLabelLanguage";

// PMTiles 协议注册：应用生命周期内一次（pmtiles 官方建议）。放模块作用域保证
// 任何 new Map() 之前就绪——protomaps 源经 pmtiles:// URL 由该协议按 Range 读取。
registerProtomapsProtocol();
import { styleReady } from "../../utils/styleReady";
import { installMapDragNavigation } from "../../utils/mapDragNavigation";
import { GLOBAL_SATELLITE_ID, globalSatelliteStyle } from "../../utils/globalSatellite";
import { RASTER_TILE_CONFIGS, basemapOverlayParts } from "../../utils/basemapTiles";
import { installGestureCoalescing } from "../../utils/cameraGesture";
import HistoricalTimeline from "./HistoricalTimeline";
import { filterHistoricalStyle, OHM_BASEMAP_ID, OHM_STYLE_URL, OHM_SOURCE_URL, setHistoricalYear } from "../../utils/openHistoricalMap";

export const MapContext = createContext<maplibregl.Map | null>(null);
export const useMap = () => useContext(MapContext);

const txAt = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6A_MAP_LAYERS[id], "p6aMapLayers", id);
  return v ? fill(s, v) : s;
};

const DEFAULT_STYLE = "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";
const MAPTILER_RASTER_FALLBACK: Record<string, string> = {
  "maptiler-satellite": "esri-satellite",
  "maptiler-terrain": "esri-terrain",
};

/**
 * 每次调用都现算，而不是模块加载时算一次固定死——密钥可能在运行时被
 * advanceMaptilerKey() 轮换（见下方 error 监听），必须让下一次取值反映最新密钥。
 */
function buildStyleUrls(): Record<string, string> {
  const key = activeMaptilerKey();
  const urls: Record<string, string> = {
    [OHM_BASEMAP_ID]: OHM_STYLE_URL,
    "carto-dark":    "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json",
    "carto-positron":"https://basemaps.cartocdn.com/gl/positron-gl-style/style.json",
    "carto-voyager": "https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json",
  };
  if (key) {
    urls["maptiler-satellite"] = `https://api.maptiler.com/maps/hybrid/style.json?key=${key}`;
    urls["maptiler-terrain"]   = `https://api.maptiler.com/maps/outdoor-v2/style.json?key=${key}`;
    // CartoDB 的免费矢量底图（basemaps.cartocdn.com）不保证路网/POI 随 OSM 同步刷新——
    // 官方定位是低流量演示用途，实测滞后可达数月。有密钥时改用 MapTiler：数据同样来自
    // OSM，但矢量瓦片按周级节奏重新构建，路网明显更新。id 和面板文案不变，只换数据源。
    urls["carto-dark"]     = `https://api.maptiler.com/maps/streets-v2-dark/style.json?key=${key}`;
    urls["carto-positron"] = `https://api.maptiler.com/maps/streets-v2-light/style.json?key=${key}`;
    urls["carto-voyager"]  = `https://api.maptiler.com/maps/voyager-v2/style.json?key=${key}`;
  }
  return urls;
}

const RASTER_CONFIGS = RASTER_TILE_CONFIGS as Record<string, { tiles: string[]; attribution: string; maxzoom?: number }>;

// Esri World Imagery Wayback：按发布批次的历史高清影像（部分区域亚米级）。
// 瓦片 URL 里的批次号是运行时状态（用户选的日期），不能塞进静态 RASTER_CONFIGS，
// 单独处理。26334 只是列表加载完成前的兜底批次（2026-08-05 发布，永久可访问，
// 并不是"过期就失效"，纯粹为了首帧不空白）。
// 底图缩放上限：19 是 Esri 系栅格（卫星影像/Wayback）真实存在瓦片的最深等级——
// 实测 z20 起服务端只返回占位空白图，此前写死 18 会在到达这一级真实分辨率前
// 就把用户卡住，白白损失一整级已有数据。「启用更大缩放等级」开关放宽到 22，
// 供用户在没有更细瓦片时仍能继续数字放大（会模糊，是可接受的取舍，非默认行为）。
const BASE_MAX_ZOOM = 19;
const EXTENDED_MAX_ZOOM = 22;

const WAYBACK_ID = "esri-wayback";
const WAYBACK_FALLBACK_RELEASE = 26334;
const WAYBACK_ATTRIBUTION = "Esri, Maxar, Earthstar Geographics (Wayback)";

function isRasterBasemap(id: string): boolean {
  return id === GLOBAL_SATELLITE_ID || id === WAYBACK_ID || !!RASTER_CONFIGS[id];
}

function buildRasterStyle(id: string, waybackReleaseNum?: number | null): maplibregl.StyleSpecification {
  if (id === GLOBAL_SATELLITE_ID) return globalSatelliteStyle();
  const cfg = id === WAYBACK_ID
    ? {
        tiles: [`https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/${waybackReleaseNum ?? WAYBACK_FALLBACK_RELEASE}/{z}/{y}/{x}`],
        attribution: WAYBACK_ATTRIBUTION,
        maxzoom: 19,
      }
    : RASTER_CONFIGS[id];
  return {
    version: 8,
    sources: { rt: { type: "raster", tiles: cfg.tiles, tileSize: 256, attribution: cfg.attribution, maxzoom: cfg.maxzoom ?? 19 } },
    layers: [{ id: "rt", type: "raster", source: "rt" }],
  };
}

// ── 飞机图标（按高度分级生成彩色 SDF-free 图标，addImage 一次，GPU 复用）──────

const AC_SRC   = "ggip-aircraft";
export const AC_LAYER = "ggip-aircraft-layer";

const AC_BANDS: { id: string; color: string }[] = [
  { id: "ac-ground", color: "#d05030" },
  { id: "ac-low",    color: "#d87030" },
  { id: "ac-mid",    color: "#d8a840" },
  { id: "ac-high",   color: "#38b888" },
  { id: "ac-vhigh",  color: "#48a8d8" },
];

function bandFor(a: AircraftPosition): string {
  if (a.on_ground) return "ac-ground";
  const alt = a.altitude ?? 0;
  if (alt > 10000) return "ac-vhigh";
  if (alt >  5000) return "ac-high";
  if (alt >  2000) return "ac-mid";
  return "ac-low";
}

/** 高度分级配色（三维地球下的 Aircraft3DLayer 复用同一套，保证两种投影观感一致）。 */
export function aircraftBandColor(altitude: number | null | undefined, onGround?: boolean): string {
  return AC_BANDS.find((b) => b.id === bandFor({ altitude, on_ground: onGround } as AircraftPosition))!.color;
}

/** 用 canvas 画一个朝北的飞机轮廓，返回 ImageData 供 map.addImage 使用。 */
function makePlaneIcon(color: string, dpr = 2): ImageData {
  const S = 24;                       // 逻辑尺寸
  const w = S * dpr, h = S * dpr;
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const ctx = cv.getContext("2d")!;
  ctx.scale(dpr, dpr);
  ctx.translate(S / 2, S / 2);
  const k = 1.35;                     // 路径缩放（原 viewBox 约 ±8）
  ctx.scale(k, k);
  ctx.beginPath();
  ctx.moveTo(0, -7);
  ctx.lineTo(1.5, -2.5); ctx.lineTo(7, 2); ctx.lineTo(7, 3.5); ctx.lineTo(1.5, 2.5);
  ctx.lineTo(2.5, 6.5);  ctx.lineTo(0, 6); ctx.lineTo(-2.5, 6.5); ctx.lineTo(-1.5, 2.5);
  ctx.lineTo(-7, 3.5);   ctx.lineTo(-7, 2); ctx.lineTo(-1.5, -2.5);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 0.7;
  ctx.strokeStyle = "rgba(0,0,0,0.7)";
  ctx.stroke();
  return ctx.getImageData(0, 0, w, h);
}

function aircraftToGeoJSON(list: AircraftPosition[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: list
      .filter((a) => a.longitude != null && a.latitude != null &&
                     Math.abs(a.longitude) <= 180 && Math.abs(a.latitude) <= 90)
      .map((a) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [a.longitude, a.latitude] },
        properties: {
          ...aircraftProvenance(a),
          icao24: a.icao24,
          callsign: a.callsign?.trim() || a.icao24.toUpperCase(),
          country: a.origin_country || txAt("mapUnknownCountry"),
          altitude: a.altitude ?? null,
          velocity: a.velocity ?? null,
          heading: a.heading ?? 0,
          vertical_rate: a.vertical_rate ?? null,
          squawk: a.squawk || "—",
          on_ground: a.on_ground ? 1 : 0,
          icon: bandFor(a),
        },
      })),
  };
}

// ── 组件 ──────────────────────────────────────────────────────────────────────

interface MapViewProps { onMapReady?: (map: maplibregl.Map | null) => void; }

export default function MapView({ onMapReady }: MapViewProps) {
  const tx = useCatalog(P6A_MAP_LAYERS, "p6aMapLayers");
  const containerRef = useRef<HTMLDivElement>(null);
  const [mapObj, setMapObj] = useState<maplibregl.Map | null>(null);
  const mapRef    = useRef<maplibregl.Map | null>(null);
  const cleanupNavRef = useRef<(() => void) | null>(null);


  const preferredBasemapId = useMapStore((s) => s.activeBasemapId);
  // 服务故障时只替换当前 MapLibre 实例的底图，保持用户保存的选择。
  const [fallback, setFallback] = useState<{ preferred: string; shown: string } | null>(null);
  const rasterFallback = MAPTILER_RASTER_FALLBACK[preferredBasemapId];
  const activeBasemapId = fallback?.preferred === preferredBasemapId
    ? fallback.shown
    : rasterFallback && !activeMaptilerKey() ? rasterFallback : preferredBasemapId;
  useEffect(() => { setFallback(null); }, [preferredBasemapId]);
  // 首次构造也必须使用持久化的底图；否则加载默认样式后却将它标记为用户底图，
  // 底图切换 effect 会跳过纠正，卫星模式也会留下整套矢量图层与地形渲染开销。
  const currentBM = useRef(activeBasemapId);
  const activeLayerIds = useMapStore((s) => s.activeLayerIds);
  const setViewport = useMapStore((s) => s.setViewport);
  const flyTarget = useMapStore((s) => s.flyTarget);
  const projection = useMapStore((s) => s.projection);
  const waybackReleaseNum = useMapStore((s) => s.waybackReleaseNum);
  const maxZoomExtended = useMapStore((s) => s.maxZoomExtended);
  const aircraft = useDisplayedAircraft();
  const showAircraft = (activeLayerIds.has("aircraft") || activeLayerIds.has("aircraft-local"));
  const labelLang = useResolvedLabelLanguage();
  const basemapLayerIds = useRef<Set<string> | null>(null);

  // 飞向目标（搜索、点击气旋列表等触发）
  useEffect(() => {
    if (flyTarget && mapRef.current) {
      mapRef.current.flyTo({ center: [flyTarget.lon, flyTarget.lat], zoom: flyTarget.zoom, duration: 1600, essential: true });
    }
  }, [flyTarget]);

  // 初始化地图
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    let style: string | maplibregl.StyleSpecification = buildStyleUrls()[currentBM.current] || DEFAULT_STYLE;
    if (isRasterBasemap(currentBM.current)) style = buildRasterStyle(currentBM.current, waybackReleaseNum);
    // Protomaps：样式对象。首次使用且 build URL 还没缓存时为 null——先落默认
    // 样式，地图创建后异步解析，解析成功且用户仍停在 protomaps 上再切过去。
    if (isProtomapsBasemap(currentBM.current)) style = buildProtomapsStyle(currentBM.current, currentLabelLanguage()) || DEFAULT_STYLE;

    // sky 属于样式：必须随样式注入且任何 setStyle 都要重新带上。若留空，
    // 球面投影下 MapLibre 内置默认大气的地平线梯度在高倾角下会出现水平
    // 条纹伪影（且事后 setSky 补偿会被 isStyleLoaded() 门饿死——栅格瓦片
    // 流式加载期间该门长期为 false）
    if (typeof style !== "string") (style as any).sky = skyForProjection(useMapStore.getState().projection);

    const m = new maplibregl.Map({
      container: containerRef.current,
      style,
      center: [useMapStore.getState().longitude, useMapStore.getState().latitude],
      zoom: useMapStore.getState().zoom,
      // 方位/俯仰也要恢复：从 Cesium 三维工作区切回、或刷新页面时，否则总是回到正北俯视
      bearing: useMapStore.getState().bearing,
      pitch: useMapStore.getState().pitch,
      minZoom: 1,
      maxZoom: maxZoomExtended ? EXTENDED_MAX_ZOOM : BASE_MAX_ZOOM,
      maxPitch: 85,               // 放平到接近地平线（谷歌地球式低空贴地观察；默认仅 60）
      renderWorldCopies: false,
      attributionControl: false,
      // 演示站没有后端：MapLibre 直接拉的 /api/v1/... 改走演示协议读快照（见 demo/runtime.ts installMapProtocol）
      transformRequest: isDemo ? (url: string) => (/^(https?:\/\/[^/]+)?\/api\/v1\//.test(url) && !url.includes("/map/protomaps/") ? { url: `ggipdemo://${url}` } : undefined) : undefined,
      fadeDuration: 0,            // 减少图层淡入计算，提升流畅度
      // ── 谷歌地球式导航（左键平移 / 右键拖拽缩放 / 中键拖拽调角度）──
      dragRotate: false,         // 关掉默认“右键旋转”，右键改作缩放
      touchPitch: true,          // 双指上下推 = 俯仰（触屏）
      dragPan: { inertia: true } as any, // 左键拖拽平移 + 惯性滑行
    });
    const onHistoricalStyleLoad = () => filterHistoricalStyle(m, useMapStore.getState().historicalMapYear);
    m.on("style.load", onHistoricalStyleLoad);
    const unsubscribeHistoricalYear = useMapStore.subscribe((state, previous) => {
      if (state.historicalMapYear !== previous.historicalMapYear) setHistoricalYear(m, state.historicalMapYear);
    });
    // 初始投影（平面 / 三维地球）
    try { m.setProjection({ type: useMapStore.getState().projection } as any); } catch { /* */ }
    // URL 样式无法内联 sky：构造后立即尝试设置（样式未就绪时可能抛错，
    // 由 GlobeFX 的调度器兜底重试）；内联样式已带 sky，此处幂等
    try { m.setSky(skyForProjection(useMapStore.getState().projection) as any); } catch { /* */ }

    // 滚轮缩放朝向光标、平滑连续（谷歌地球式）
    try { m.scrollZoom.setZoomRate(1 / 200); m.scrollZoom.setWheelZoomRate(1 / 200); } catch { /* */ }

    // ── 谷歌地球式自定义拖拽：右键=缩放（上下），中键(按住滚轮)=旋转+俯仰 ──
    let customDragging = false;
    // 自定义拖拽每帧 jumpTo 会逐帧发 movestart/moveend：合并成一次手势（OPT-002，见 utils/cameraGesture）
    const gesture = installGestureCoalescing(m);
    cleanupNavRef.current = installMapDragNavigation(m,
      () => {
        const st = useMapStore.getState();
        return st.measureMode !== "off" || st.queryMode !== "off";
      },
      (active) => {
        customDragging = active;
        if (active) gesture.begin();
        // 手势结束补发的 moveend 会触发 persistViewport（相机没动过则无 moveend，也无需持久化）
        else gesture.end();
      },
    );

    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
    m.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");
    // 比例尺改用右下角自绘的专业比例尺组件 <ScaleBar />（兼容平面/球体投影）

    // 节流视口写回 store（避免每帧 setState 触发 React 重渲染 → 卡顿）
    const store = useMapStore.getState();
    const writeCameraAltitude = () => {
      const c = m.getCenter();
      const z = m.getZoom();
      // 相机视点海拔（米）：cameraToCenterDistance(px) × 米/像素 × cos(俯仰)
      const mpp = (156543.03392804097 * Math.cos((c.lat * Math.PI) / 180)) / Math.pow(2, z);
      const h = m.getCanvas().clientHeight || m.getContainer().clientHeight || 600;
      const distPx = 1.5 * h; // 0.5 / tan(fov/2)，默认 fov≈36.87° → 1.5
      const alt = distPx * mpp * Math.cos((m.getPitch() * Math.PI) / 180);
      useMapStore.getState().setCameraAltitude(Number.isFinite(alt) ? alt : 0);
    };
    const persistViewport = () => {
      // jumpTo 每次都会发 moveend，自定义拖动中不能把每帧误当成手势结束。
      if (customDragging) return;
      const c = m.getCenter();
      setViewport({
        longitude: c.lng,
        latitude: c.lat,
        zoom: m.getZoom(),
        bearing: m.getBearing(),
        pitch: m.getPitch(),
      });
    };
    // 视高读数限频 ~10Hz（OPT-001）：此前每次 move 帧都写 store（StatusBar 重渲染）
    let lastAltAt = 0;
    const onMapMove = () => {
      const now = performance.now();
      if (now - lastAltAt < 100) return;
      lastAltAt = now;
      writeCameraAltitude();
    };
    // 光标坐标限频 ~12Hz（OPT-001）：readout 不需要 60Hz；此前每 mousemove 一帧
    // 都写 store 并重渲染 Header 的 CursorReadout，拖拽期是固定的每帧开销。
    // 时间闸门而非 rAF：间隔内的 mousemove 直接丢弃（下一次移动自然更新）。
    let lastCursorAt = 0;
    const onMouseMove = (e: maplibregl.MapMouseEvent) => {
      const now = performance.now();
      if (now - lastCursorAt < 80) return;
      lastCursorAt = now;
      // 三维地球外的太空背景、平面地图地平线以上的天空：unproject 仍会给出一个"坐标"，
      // 但那不是地表上的点，显示出来是错的——落在地表之外就清空读数
      let onSurface = true;
      try { onSurface = m.transform.isPointOnMapSurface(e.point); } catch { /* 旧版本无此方法：按在地表处理 */ }
      store.setCursor(onSurface ? [e.lngLat.lng, e.lngLat.lat] : null);
    };
    const onMouseOut = () => store.setCursor(null);

    // ── MapTiler 密钥自动轮询：底图样式(style.json)本身请求失败(401/403)时，
    // 说明当前密钥失效/超额，换下一个密钥重建样式；全部密钥都试过后
    // buildStyleUrls() 自然回退到免密钥的 CARTO 瓦片，而不是让底图整体报废。
    // 只处理"底图样式"这一类失败——地形/等高线/机场细节等次要图层各自的
    // MapTiler 请求失败时，只是那个可选图层退化，不牵连整个底图，不在此处理。
    let retryingKey: string | null = null;
    let protomapsFallbackDone = false;
    const onMapError = (e: any) => {
      const raw = e?.error instanceof Error ? e.error.message : String(e?.error ?? "");
      // ── CARTO 免费矢量底图 401/403/429 → 落到 Protomaps 兜底 ──────────────
      // （MapTiler 密钥全部耗尽时矢量底图会自动落到 CARTO；CARTO 再失败说明
      // 外部矢量底图整体不可用，此时切到本地/远程 PMTiles——零密钥零额度。）
      // 粘性：本会话只自动切一次，之后用户可手动选择；切到 protomaps 自身
      // 出错不再循环触发。
      const preferred = useMapStore.getState().activeBasemapId;
      const current = currentBM.current;
      if (preferred !== current) return; // 底图已切换，或当前正在显示备用底图
      if (!protomapsFallbackDone
        && /basemaps\.cartocdn\.com|tiles\.cartocdn\.com/.test(raw)
        && /\((401|403|429)\)/.test(raw)
        && /^carto-(dark|positron|voyager)$/.test(current)) {
        protomapsFallbackDone = true;
        setFallback({ preferred, shown: PROTOMAPS_FALLBACK_ID });
        showBasemapNotice(txAt("mapCartoSuspended"));
        return;
      }
      if (!/api\.maptiler\.com/.test(raw)) return;
      if (!/\((401|403)\)/.test(raw)) return;
      // 只有当前底图样式的失败才能换密钥，避免地形和叠加图层触发底图切换。
      const styleUrl = buildStyleUrls()[current];
      if (!styleUrl?.startsWith("https://api.maptiler.com/") || !raw.includes(styleUrl.split("?")[0])) return;
      const failedKey = raw.match(/[?&]key=([^&"\s]+)/)?.[1] ?? null;
      // 底图之外的图层(地形/等高线/机场)也会用同一个密钥打同一个域名，
      // 它们的失败不该重复触发换密钥——用"失败的 key 是否还是当前 key"去重。
      if (failedKey && failedKey !== activeMaptilerKey()) return;
      if (failedKey && failedKey === retryingKey) return; // 同一个密钥的并发失败只处理一次
      retryingKey = failedKey;
      advanceMaptilerKey();
      const nextUrl = buildStyleUrls()[currentBM.current];
      if (nextUrl) {
        mapRef.current?.setStyle(nextUrl, { diff: false });
      } else {
        // 密钥已全部耗尽，且当前底图(卫星/地形)只有 MapTiler 一种来源、没有免密钥
        // 的矢量替代——切到对应的免费栅格底图(Esri)，而不是留在一个报废的样式上。
        const fallbackId = MAPTILER_RASTER_FALLBACK[current];
        if (fallbackId) {
          setFallback({ preferred, shown: fallbackId });
          showBasemapNotice(txAt("mapMaptilerSuspended"));
        }
      }
    };
    m.on("error", onMapError);

    m.on("move", onMapMove);
    m.on("moveend", persistViewport);
    m.on("mousemove", onMouseMove);
    m.on("mouseout", onMouseOut);
    writeCameraAltitude();

    mapRef.current = m;
    setMapObj(m);
    currentBM.current = activeBasemapId;

    // Protomaps build URL 后台解析：首次使用无缓存时样式暂落默认底图；缓存已过期（>24h，
    // 旧 daily build 可能已被删除）时先用旧地址画，同时探测新 build。解析出新地址且用户仍停在
    // protomaps 上则立即应用
    if (isProtomapsBasemap(currentBM.current) && (typeof style === "string" || protomapsUrlStale())) {
      const usedUrl = typeof style === "string" ? null : protomapsSourceUrl();
      void ensureProtomapsSourceUrl().then((url) => {
        if (!url || url === usedUrl || mapRef.current !== m) return;
        if (useMapStore.getState().activeBasemapId !== currentBM.current) return;
        const spec = buildProtomapsStyle(currentBM.current, currentLabelLanguage());
        if (spec) {
          (spec as any).sky = skyForProjection(useMapStore.getState().projection);
          mapRef.current.setStyle(spec, { diff: false });
        }
      });
    }
    // 调试句柄：控制台可直接检查图层/源状态（如图层开关开了却看不到数据时，
    // __ggipMap.getSource(id)/getLayer(id)/querySourceFeatures 可一查到底）
    (window as unknown as Record<string, unknown>).__ggipMap = m;
    onMapReady?.(m);

    return () => {
      cleanupNavRef.current?.();
      cleanupNavRef.current = null;
      m.off("error", onMapError);
      m.off("style.load", onHistoricalStyleLoad);
      unsubscribeHistoricalYear();
      m.off("move", onMapMove);
      m.off("moveend", persistViewport);
      m.off("mousemove", onMouseMove);
      m.off("mouseout", onMouseOut);
      disposeMap(m);
      onMapReady?.(null);
      mapRef.current = null;
      (window as unknown as Record<string, unknown>).__ggipMap = null;
      // React 不保证父子/兄弟 effect cleanup 的先后。等当前卸载调用栈结束，
      // 让所有仍持有 map 的 cleanup 在 style 尚有效时完成，再唯一销毁实例。
      queueMicrotask(() => m.remove());
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // 底图切换
  useEffect(() => {
    if (!mapRef.current || activeBasemapId === currentBM.current) return;
    currentBM.current = activeBasemapId;
    if (isRasterBasemap(activeBasemapId)) {
      // 各栅格源的 maxzoom 不同（Esri 19 / Sentinel-2 15 / GIBS 9），
      // source 的 maxzoom 只在创建时生效、setTiles() 不会更新它，
      // 故栅格间切换一律整体重建样式，避免越界请求导致瓦片 404。
      const spec = buildRasterStyle(activeBasemapId, waybackReleaseNum);
      // setStyle 会清掉 sky（条纹伪影根因，见 utils/mapSky.ts 头注），随 spec 重新注入
      (spec as any).sky = skyForProjection(useMapStore.getState().projection);
      mapRef.current.setStyle(spec, { diff: false });
    } else if (isProtomapsBasemap(activeBasemapId)) {
      // Protomaps 矢量底图：样式对象（含 pmtiles:// 源）。build URL 未缓存时
      // 异步解析后应用，短暂显示默认样式兜底。
      const spec = buildProtomapsStyle(activeBasemapId, labelLang);
      if (spec) {
        (spec as any).sky = skyForProjection(useMapStore.getState().projection);
        mapRef.current.setStyle(spec, { diff: false });
        // 缓存地址过期：后台探测新 build，地址变了就换过去（见 protomapsUrlStale）
        if (protomapsUrlStale()) {
          const map = mapRef.current;
          const usedUrl = protomapsSourceUrl();
          void ensureProtomapsSourceUrl().then((url) => {
            if (!url || url === usedUrl || mapRef.current !== map || currentBM.current !== activeBasemapId) return;
            const s2 = buildProtomapsStyle(activeBasemapId, labelLang);
            if (s2) {
              (s2 as any).sky = skyForProjection(useMapStore.getState().projection);
              map.setStyle(s2, { diff: false });
            }
          });
        }
      } else {
        mapRef.current.setStyle(DEFAULT_STYLE, { diff: false });
        const map = mapRef.current;
        void ensureProtomapsSourceUrl().then((url) => {
          if (!url || mapRef.current !== map || currentBM.current !== activeBasemapId) return;
          const s2 = buildProtomapsStyle(activeBasemapId, labelLang);
          if (s2) {
            (s2 as any).sky = skyForProjection(useMapStore.getState().projection);
            map.setStyle(s2, { diff: false });
          }
        });
      }
    } else {
      mapRef.current.setStyle(buildStyleUrls()[activeBasemapId] || DEFAULT_STYLE, { diff: false });
    }
  }, [activeBasemapId, mapObj]); // eslint-disable-line react-hooks/exhaustive-deps

  // Protomaps 的地名语言在生成样式时写入，换语言要重建样式；MapTiler 等只改 text-field（见下一个 effect），不重载样式。
  const labelLangRef = useRef(labelLang);
  useEffect(() => {
    if (labelLangRef.current === labelLang) return;
    labelLangRef.current = labelLang;
    const map = mapRef.current;
    if (!map || !isProtomapsBasemap(activeBasemapId)) return;
    const spec = buildProtomapsStyle(activeBasemapId, labelLang);
    if (!spec) return;
    (spec as any).sky = skyForProjection(useMapStore.getState().projection);
    map.setStyle(spec, { diff: false });
  }, [labelLang]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    // 底图自带图层 = style.load 那一刻样式里的图层（项目叠加图层都在之后才加）。
    const apply = () => { if (basemapLayerIds.current) applyMapLabelLanguage(map, labelLang, basemapLayerIds.current); };
    const onStyleLoad = () => {
      resetMapLabelLanguageCache(map);
      try { basemapLayerIds.current = new Set((map.getStyle()?.layers ?? []).map((l) => l.id)); } catch { basemapLayerIds.current = null; }
      apply();
    };
    if (!basemapLayerIds.current && styleReady(map)) onStyleLoad(); else apply();
    map.on("style.load", onStyleLoad);
    map.on("styledata", apply);
    return () => {
      map.off("style.load", onStyleLoad);
      map.off("styledata", apply);
    };
  }, [labelLang, mapObj]);

  // ── 多底图叠加层（栅格类底图堆在底层之上，各自不透明度可调） ────────────────────
  // 结构约定：source 与 layer 同名 bmov-<basemapId>-<partIdx>。锚点 = 样式里第一个
  // symbol 图层——矢量底层时叠加层落在路网之上、地名之下；栅格底层（无 symbol）
  // 时追加到栈顶、后加的数据图层照常盖在其上。同一锚点连续插入，后插的在上，
  // 与 basemapOverlays 数组序（自下而上）一致。
  const basemapOverlays = useMapStore((st) => st.basemapOverlays);
  const basemapOpacity = useMapStore((st) => st.basemapOpacity);
  const ensureOverlaysRef = useRef<(() => void) | null>(null);

  // 监听器只注册一次（ensure 读 getState，无过期闭包）；styledata 兜底补建
  // ——setStyle 重建样式后叠加层全部消失，靠这里幂等补齐（不做 isStyleLoaded
  // 门，瓦片流式加载期间该门会饿死重试，教训见 utils/mapSky.ts 头注）。
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const removeOverlay = (ownerId: string) => {
      let style: maplibregl.StyleSpecification | undefined;
      try { style = map.getStyle(); } catch { return; }
      for (const l of style?.layers ?? []) {
        if (l.id.startsWith(`bmov-${ownerId}-`)) { try { map.removeLayer(l.id); } catch { /* */ } }
      }
      for (const sid of Object.keys(style?.sources ?? {})) {
        if (sid.startsWith(`bmov-${ownerId}-`)) { try { map.removeSource(sid); } catch { /* */ } }
      }
    };
    const firstSymbol = (): string | undefined => {
      try {
        for (const l of map.getStyle().layers ?? []) if (l.type === "symbol") return l.id;
      } catch { /* */ }
      return undefined;
    };
    let prevRelease = useMapStore.getState().waybackReleaseNum;

    const ensure = () => {
      const st = useMapStore.getState();
      // Wayback 批次变了：其 tiles 模板创建后不可变，先拆再建
      if (prevRelease !== st.waybackReleaseNum) {
        prevRelease = st.waybackReleaseNum;
        if (st.basemapOverlays.includes(WAYBACK_ID)) removeOverlay(WAYBACK_ID);
      }
      // 清掉不在清单里的叠加层（含已被设为底层的）
      try {
        const owners = new Set<string>();
        for (const l of map.getStyle().layers ?? []) {
          const m2 = /^bmov-([a-z0-9-]+?)-\d+$/.exec(l.id);
          if (m2) owners.add(m2[1]);
        }
        for (const owner of owners) if (owner === currentBM.current || !st.basemapOverlays.includes(owner)) removeOverlay(owner);
      } catch { /* */ }

      for (const id of st.basemapOverlays) {
        if (id === currentBM.current) continue;
        const parts = basemapOverlayParts(id, st.waybackReleaseNum);
        if (!parts) continue;
        const op = st.basemapOpacity[id] ?? 1;
        parts.forEach((spec, i) => {
          const sid = `bmov-${id}-${i}`;
          if (map.getLayer(sid)) {
            try { map.setPaintProperty(sid, "raster-opacity", op); } catch { /* */ }
            return;
          }
          try {
            map.addSource(sid, {
              type: "raster", tiles: spec.tiles, tileSize: 256,
              attribution: spec.attribution,
              ...(spec.maxzoom != null ? { maxzoom: spec.maxzoom } : {}),
              ...(spec.minzoom != null ? { minzoom: spec.minzoom } : {}),
            });
            map.addLayer({
              id: sid, type: "raster", source: sid,
              ...(spec.minzoom != null ? { minzoom: spec.minzoom } : {}),
              paint: { ...(spec.paint as any), "raster-opacity": op },
            }, firstSymbol());
          } catch { /* 样式未就绪：下次 styledata 重试 */ }
        });
      }

      // 底层栅格的不透明度（rt / 全球卫星两段）
      const baseId = currentBM.current;
      const baseOp = st.basemapOpacity[baseId];
      const baseLayerIds = baseId === GLOBAL_SATELLITE_ID
        ? ["global-overview", "global-detail"]
        : baseId === WAYBACK_ID || RASTER_TILE_CONFIGS[baseId] ? ["rt"] : [];
      for (const lid of baseLayerIds) {
        if (!map.getLayer(lid)) continue;
        try { map.setPaintProperty(lid, "raster-opacity", baseOp ?? 1); } catch { /* */ }
      }
    };

    ensureOverlaysRef.current = ensure;
    map.on("styledata", ensure);
    ensure();
    return () => {
      ensureOverlaysRef.current = null;
      map.off("styledata", ensure);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapObj]);

  // 配置变化（叠加清单/不透明度/底层/批次）→ 立即跑一次 ensure（styledata 兜底已就位）
  useEffect(() => { ensureOverlaysRef.current?.(); }, [basemapOverlays, basemapOpacity, activeBasemapId, waybackReleaseNum]);

  // 缩放上限开关实时生效，不需要刷新页面。
  useEffect(() => {
    mapRef.current?.setMaxZoom(maxZoomExtended ? EXTENDED_MAX_ZOOM : BASE_MAX_ZOOM);
  }, [maxZoomExtended, mapObj]);

  // 历史影像批次切换（仍停留在 Wayback 底图上时，选了新日期要重新拉图）——
  // 复用同一套"整体重建样式"逻辑，理由同上（source 创建后 tiles 模板不可变）。
  useEffect(() => {
    if (!mapRef.current || currentBM.current !== WAYBACK_ID) return;
    mapRef.current.setStyle(buildRasterStyle(WAYBACK_ID, waybackReleaseNum), { diff: false });
  }, [waybackReleaseNum]);

  // 投影切换：平面墨卡托 ↔ 三维地球（切底图后样式重载需重新应用）
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => { try { map.setProjection({ type: projection } as any); } catch { /* */ } };
    apply();
    map.on("styledata", apply);
    return () => { map.off("styledata", apply); };
  }, [projection, mapObj]);

  // 飞机图层：GeoJSON 源 + 符号图层（GPU 渲染，数千架不卡）。
  // 结构性、幂等（逐一 hasImage/getSource/getLayer 判空才创建，无 setData），
  // 交给中央调度器统一处理 map 生命周期就绪后的兜底重试。
  const ensureAircraftLayer = useCallback(() => {
    if (!mapObj || !styleReady(mapObj)) return;
    try {
      // 图标（setStyle 会清空，需重加）
      for (const b of AC_BANDS) {
        if (!mapObj.hasImage(b.id)) mapObj.addImage(b.id, makePlaneIcon(b.color), { pixelRatio: 2 });
      }
      if (!mapObj.getSource(AC_SRC)) {
        mapObj.addSource(AC_SRC, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      }
      if (!mapObj.getLayer(AC_LAYER)) {
        mapObj.addLayer({
          id: AC_LAYER, type: "symbol", source: AC_SRC,
          layout: {
            "icon-image": ["get", "icon"],
            "icon-rotate": ["get", "heading"],
            "icon-rotation-alignment": "map",
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
            "icon-size": 0.8,
            // 三维地球下由 Aircraft3DLayer 按真实高度悬浮渲染，
            // 此贴地符号层需让位，否则同一架飞机会画两次。
            visibility: useMapStore.getState().projection === "globe" ? "none" : "visible",
          },
        });
      }
    } catch (e) { console.warn("aircraft layer:", e); }
    // 点击/悬停交互集中在 MapInteractions 处理（含测量优先级）
  }, [mapObj]);

  useReconcile(mapObj, ensureAircraftLayer);

  // 投影切换时同步二维飞机符号层的可见性
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      if (!map.getLayer(AC_LAYER)) return;
      try {
        map.setLayoutProperty(AC_LAYER, "visibility", projection === "globe" ? "none" : "visible");
      } catch { /* */ }
    };
    apply();
    map.on("styledata", apply);
    return () => { map.off("styledata", apply); };
  }, [projection, mapObj]);

  // 更新飞机数据
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource(AC_SRC) as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    src.setData(showAircraft ? aircraftToGeoJSON(aircraft) : { type: "FeatureCollection", features: [] });
  }, [mapObj, showAircraft, aircraft]);

  return <>
    <div ref={containerRef} style={{ position: "absolute", inset: 0 }} />
    <HistoricalTimeline />
    {activeBasemapId === OHM_BASEMAP_ID && <a href={OHM_SOURCE_URL} target="_blank" rel="noopener noreferrer"
      style={{ position: "absolute", right: 36, bottom: 5, zIndex: 1, padding: "2px 5px", fontSize: 10, color: "var(--text-2)", background: "var(--bg-1)" }}>
      © OpenHistoricalMap {tx("mapOhmAttribution")}
    </a>}
  </>;
}
