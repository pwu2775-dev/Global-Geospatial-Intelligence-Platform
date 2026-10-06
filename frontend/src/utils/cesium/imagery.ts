/**
 * Cesium 底图映射：mapStore.activeBasemapId -> 栅格瓦片 URL 模板与参数（纯函数，便于测试）。
 * 只覆盖能直接以 {z}/{x}/{y} 栅格瓦片访问的底图；矢量样式底图（MapLibre style.json）
 * 在 Cesium 里用对应的栅格底图近似（见 SPECS 上方注释），未知 id 一律回退 carto-dark 的近似。
 */

export interface CesiumImagerySpec {
  /** 实际采用的底图 id（未知 id 回退后的值） */
  id: string;
  url: string;
  /** 子域名（URL 含 {s} 时使用） */
  subdomains?: string[];
  maximumLevel: number;
  attribution: string;
}

const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services";
const ESRI_SAT = `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`;
const ESRI_CANVAS_ATTR = "Esri, HERE, Garmin, © OpenStreetMap contributors";

// 矢量底图在三维里的栅格近似：不用 CARTO 栅格瓦片——basemaps.cartocdn.com 的 dark_all/light_all/voyager
// 实测（2026-10-06）对任何层级都只返回一张印着 "API KEY REQUIRED" 的占位图（各层级字节数完全相同）。
// 改用免密钥的 Esri Canvas 深/浅灰底图与 World Street Map；Canvas 只到 z16，再深是占位图。
const SPECS: Record<string, Omit<CesiumImagerySpec, "id">> = {
  "carto-dark": {
    url: `${ESRI}/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`,
    maximumLevel: 16, attribution: ESRI_CANVAS_ATTR,
  },
  "carto-positron": {
    url: `${ESRI}/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}`,
    maximumLevel: 16, attribution: ESRI_CANVAS_ATTR,
  },
  "carto-voyager": {
    url: `${ESRI}/World_Street_Map/MapServer/tile/{z}/{y}/{x}`,
    maximumLevel: 19, attribution: ESRI_CANVAS_ATTR,
  },
  "esri-satellite": { url: ESRI_SAT, maximumLevel: 19, attribution: "© Esri" },
  // MapTiler 卫星需密钥且是矢量混合样式，三维原型统一用免密钥的 Esri 影像
  "maptiler-satellite": { url: ESRI_SAT, maximumLevel: 19, attribution: "© Esri" },
  "osm-standard": {
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    maximumLevel: 19, attribution: "© OpenStreetMap contributors",
  },
};

export const DEFAULT_CESIUM_BASEMAP = "carto-dark";

export function cesiumImageryFor(activeBasemapId: string): CesiumImagerySpec {
  const id = SPECS[activeBasemapId] ? activeBasemapId : DEFAULT_CESIUM_BASEMAP;
  return { id, ...SPECS[id] };
}
