/** 地图主组件 — 底图 + GPU 渲染的飞机符号图层（GeoJSON，高性能不卡顿）。 */

import { useEffect, useRef, useState, useCallback, createContext, useContext } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useMapStore } from "../../store/mapStore";
import { useDataStore } from "../../store/dataStore";
import type { AircraftPosition } from "../../types";
import { useReconcile } from "../../hooks/useReconcile";
import { disposeMap } from "../../utils/mapLifecycle";
import { skyForProjection } from "../../utils/mapSky";
import { activeMaptilerKey, advanceMaptilerKey } from "../../utils/maptilerKeys";
import { styleReady } from "../../utils/styleReady";

export const MapContext = createContext<maplibregl.Map | null>(null);
export const useMap = () => useContext(MapContext);

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

const DEFAULT_STYLE = "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";

/**
 * 每次调用都现算，而不是模块加载时算一次固定死——密钥可能在运行时被
 * advanceMaptilerKey() 轮换（见下方 error 监听），必须让下一次取值反映最新密钥。
 */
function buildStyleUrls(): Record<string, string> {
  const key = activeMaptilerKey();
  const urls: Record<string, string> = {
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

// GIBS 影像通常次日才就绪，取昨日 UTC 日期
function gibsDate(): string {
  return new Date(Date.now() - 24 * 3600 * 1000).toISOString().slice(0, 10);
}

const RASTER_CONFIGS: Record<string, { tiles: string[]; attribution: string; maxzoom?: number }> = {
  "esri-satellite": {
    tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
    attribution: "© Esri",
  },
  "esri-terrain": {
    tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Terrain_Base/MapServer/tile/{z}/{y}/{x}"],
    attribution: "© Esri",
  },
  // Sentinel-2 全球无云合成影像（~10m 分辨率，逐年更新，非商用免费无需密钥）
  "eox-s2cloudless": {
    tiles: ["https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2025_3857/default/g/{z}/{y}/{x}.jpg"],
    attribution: "© EOX IT Services GmbH · Sentinel-2 cloudless 2025 (含经处理的 Copernicus Sentinel 数据) · 非商用",
    maxzoom: 15,
  },
  // NASA GIBS 近实时真彩卫星影像（含真实云层，逐日更新，免密钥）
  "gibs-truecolor": {
    tiles: [`https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_SNPP_CorrectedReflectance_TrueColor/default/${gibsDate()}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`],
    attribution: `NASA EOSDIS GIBS / VIIRS · ${gibsDate()}`,
    maxzoom: 9,
  },
  // Bing Maps 卫星影像（经后端代理做 quadkey 转换，需 BING_MAPS_API_KEY；未配置时瓦片 404 显示为空白）
  "bing-satellite": {
    tiles: [`${API}/map/tile/bing/{z}/{x}/{y}.jpg`],
    attribution: "© Microsoft / Bing Maps",
    maxzoom: 19,
  },
  "osm-standard": {
    tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
    attribution: "© OpenStreetMap contributors",
  },
  // 日本国土地理院（GSI）瓦片：淡色地図 + 航空写真（免密钥，需署名，日本区域最权威）
  "gsi-pale": {
    tiles: ["https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png"],
    attribution: "© 国土地理院 (GSI Japan)",
    maxzoom: 18,
  },
  "gsi-photo": {
    tiles: ["https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg"],
    attribution: "© 国土地理院 (GSI Japan)",
    maxzoom: 18,
  },
};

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
  return id === WAYBACK_ID || !!RASTER_CONFIGS[id];
}

function buildRasterStyle(id: string, waybackReleaseNum?: number | null): maplibregl.StyleSpecification {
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
          icao24: a.icao24,
          callsign: a.callsign?.trim() || a.icao24.toUpperCase(),
          country: a.origin_country || "未知",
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
  const containerRef = useRef<HTMLDivElement>(null);
  const [mapObj, setMapObj] = useState<maplibregl.Map | null>(null);
  const mapRef    = useRef<maplibregl.Map | null>(null);
  const currentBM = useRef("carto-dark");
  const cleanupNavRef = useRef<(() => void) | null>(null);

  const longitude = useMapStore((s) => s.longitude);
  const latitude = useMapStore((s) => s.latitude);
  const zoom = useMapStore((s) => s.zoom);
  const activeBasemapId = useMapStore((s) => s.activeBasemapId);
  const activeLayerIds = useMapStore((s) => s.activeLayerIds);
  const setViewport = useMapStore((s) => s.setViewport);
  const flyTarget = useMapStore((s) => s.flyTarget);
  const projection = useMapStore((s) => s.projection);
  const waybackReleaseNum = useMapStore((s) => s.waybackReleaseNum);
  const maxZoomExtended = useMapStore((s) => s.maxZoomExtended);
  const aircraft = useDataStore((s) => s.aircraft);
  const showAircraft = activeLayerIds.has("aircraft");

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

    // sky 属于样式：必须随样式注入且任何 setStyle 都要重新带上。若留空，
    // 球面投影下 MapLibre 内置默认大气的地平线梯度在高倾角下会出现水平
    // 条纹伪影（且事后 setSky 补偿会被 isStyleLoaded() 门饿死——栅格瓦片
    // 流式加载期间该门长期为 false）
    if (typeof style !== "string") (style as any).sky = skyForProjection(useMapStore.getState().projection);

    const m = new maplibregl.Map({
      container: containerRef.current,
      style,
      center: [longitude, latitude],
      zoom,
      // 方位/俯仰也要恢复：从 Cesium 三维工作区切回、或刷新页面时，否则总是回到正北俯视
      bearing: useMapStore.getState().bearing,
      pitch: useMapStore.getState().pitch,
      minZoom: 1,
      maxZoom: maxZoomExtended ? EXTENDED_MAX_ZOOM : BASE_MAX_ZOOM,
      maxPitch: 85,               // 放平到接近地平线（谷歌地球式低空贴地观察；默认仅 60）
      renderWorldCopies: false,
      attributionControl: false,
      fadeDuration: 0,            // 减少图层淡入计算，提升流畅度
      // ── 谷歌地球式导航（左键平移 / 右键拖拽缩放 / 中键拖拽调角度）──
      dragRotate: false,         // 关掉默认“右键旋转”，右键改作缩放
      touchPitch: true,          // 双指上下推 = 俯仰（触屏）
      dragPan: { inertia: true } as any, // 左键拖拽平移 + 惯性滑行
    });
    // 初始投影（平面 / 三维地球）
    try { m.setProjection({ type: useMapStore.getState().projection } as any); } catch { /* */ }
    // URL 样式无法内联 sky：构造后立即尝试设置（样式未就绪时可能抛错，
    // 由 GlobeFX 的调度器兜底重试）；内联样式已带 sky，此处幂等
    try { m.setSky(skyForProjection(useMapStore.getState().projection) as any); } catch { /* */ }

    // 滚轮缩放朝向光标、平滑连续（谷歌地球式）
    try { m.scrollZoom.setZoomRate(1 / 200); m.scrollZoom.setWheelZoomRate(1 / 200); } catch { /* */ }

    // ── 谷歌地球式自定义拖拽：右键=缩放（上下），中键(按住滚轮)=旋转+俯仰 ──
    {
      const canvas = m.getCanvas();
      let drag: null | "zoom" | "orbit" = null;
      let lx = 0, ly = 0;
      const onDown = (e: MouseEvent) => {
        const st = useMapStore.getState();
        const inTool = st.measureMode !== "off" || st.queryMode !== "off";
        if (e.button === 2 && !inTool) { drag = "zoom"; ly = e.clientY; e.preventDefault(); }
        else if (e.button === 1) { drag = "orbit"; lx = e.clientX; ly = e.clientY; e.preventDefault(); }
        if (drag) { canvas.style.cursor = drag === "zoom" ? "ns-resize" : "move"; }
      };
      const onMove = (e: MouseEvent) => {
        if (!drag) return;
        if (drag === "zoom") {
          const dy = e.clientY - ly; ly = e.clientY;
          m.setZoom(m.getZoom() - dy * 0.011);            // 上拖放大 / 下拖缩小
        } else {
          const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY;
          m.setBearing(m.getBearing() + dx * 0.4);        // 向左拖=画面向左转 / 向右拖=向右转
          m.setPitch(Math.max(0, Math.min(85, m.getPitch() - dy * 0.4))); // 下拖=俯视(垂直) / 上拖=放平(贴地平线)
        }
      };
      const onUp = () => { if (drag) { drag = null; canvas.style.cursor = ""; } };
      const onCtx = (e: Event) => e.preventDefault();     // 屏蔽右键浏览器菜单（测量撤销走 MapLibre contextmenu 事件，不受影响）
      canvas.addEventListener("mousedown", onDown);
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
      canvas.addEventListener("contextmenu", onCtx);
      cleanupNavRef.current = () => {
        canvas.removeEventListener("mousedown", onDown);
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
        canvas.removeEventListener("contextmenu", onCtx);
      };
    }

    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
    m.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");
    // 比例尺改用右下角自绘的专业比例尺组件 <ScaleBar />（兼容平面/球体投影）

    // 节流视口写回 store（避免每帧 setState 触发 React 重渲染 → 卡顿）
    const store = useMapStore.getState();
    let viewFrame: number | null = null;
    let cursorFrame: number | null = null;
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
      const c = m.getCenter();
      setViewport({
        longitude: c.lng,
        latitude: c.lat,
        zoom: m.getZoom(),
        bearing: m.getBearing(),
        pitch: m.getPitch(),
      });
    };
    const onMapMove = () => {
      if (viewFrame !== null) return;
      viewFrame = requestAnimationFrame(() => { viewFrame = null; writeCameraAltitude(); });
    };
    const onMouseMove = (e: maplibregl.MapMouseEvent) => {
      if (cursorFrame !== null) return;
      cursorFrame = requestAnimationFrame(() => {
        cursorFrame = null;
        // 三维地球外的太空背景、平面地图地平线以上的天空：unproject 仍会给出一个"坐标"，
        // 但那不是地表上的点，显示出来是错的——落在地表之外就清空读数
        let onSurface = true;
        try { onSurface = m.transform.isPointOnMapSurface(e.point); } catch { /* 旧版本无此方法：按在地表处理 */ }
        store.setCursor(onSurface ? [e.lngLat.lng, e.lngLat.lat] : null);
      });
    };
    const onMouseOut = () => store.setCursor(null);

    // ── MapTiler 密钥自动轮询：底图样式(style.json)本身请求失败(401/403)时，
    // 说明当前密钥失效/超额，换下一个密钥重建样式；全部密钥都试过后
    // buildStyleUrls() 自然回退到免密钥的 CARTO 瓦片，而不是让底图整体报废。
    // 只处理"底图样式"这一类失败——地形/等高线/机场细节等次要图层各自的
    // MapTiler 请求失败时，只是那个可选图层退化，不牵连整个底图，不在此处理。
    let retryingKey: string | null = null;
    const onMapError = (e: any) => {
      const raw = e?.error instanceof Error ? e.error.message : String(e?.error ?? "");
      if (!/api\.maptiler\.com/.test(raw)) return;
      if (!/\((401|403)\)/.test(raw)) return;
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
        const FREE_FALLBACK: Record<string, string> = {
          "maptiler-satellite": "esri-satellite",
          "maptiler-terrain": "esri-terrain",
        };
        const fallbackId = FREE_FALLBACK[currentBM.current];
        if (fallbackId) useMapStore.getState().setActiveBasemap(fallbackId);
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
    // 调试句柄：控制台可直接检查图层/源状态（如图层开关开了却看不到数据时，
    // __ggipMap.getSource(id)/getLayer(id)/querySourceFeatures 可一查到底）
    (window as unknown as Record<string, unknown>).__ggipMap = m;
    onMapReady?.(m);

    return () => {
      cleanupNavRef.current?.();
      cleanupNavRef.current = null;
      if (viewFrame !== null) cancelAnimationFrame(viewFrame);
      if (cursorFrame !== null) cancelAnimationFrame(cursorFrame);
      m.off("error", onMapError);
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
    } else {
      mapRef.current.setStyle(buildStyleUrls()[activeBasemapId] || DEFAULT_STYLE, { diff: false });
    }
  }, [activeBasemapId, mapObj]); // eslint-disable-line react-hooks/exhaustive-deps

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

  return <div ref={containerRef} style={{ position: "absolute", inset: 0 }} />;
}
