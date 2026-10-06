/**
 * MapLibre 相机描述 ↔ CesiumJS 相机描述的纯函数换算。
 *
 * MapLibre 用「中心经纬度 + zoom + bearing + pitch（度）」，Cesium 用「地面目标点 + range + heading + pitch（弧度）」。
 * 这里按画布半高对应的地面距离把两边对齐，让引擎切换时画面尺度基本一致。
 * 只依赖 Math，不 import cesium / maplibre-gl。
 */

/** MapLibre 视角：经纬度为度，zoom 为 MapLibre 缩放级别（512px 瓦片约定），bearing/pitch 为度。 */
export interface MapLibreView {
  lon: number;
  lat: number;
  zoom: number;
  bearing: number;
  pitch: number;
}

/**
 * Cesium 视角：lon/lat 为地面目标点（度）；range 为相机到目标点的距离（米）；
 * heading/pitch 为弧度，遵循 Cesium HeadingPitchRange 约定（heading 自北顺时针；pitch 负值=向下看，-π/2=正俯视）。
 */
export interface CesiumView {
  lon: number;
  lat: number;
  range: number;
  heading: number;
  pitch: number;
}

/** 画布尺寸（CSS 像素）。 */
export interface Viewport {
  width: number;
  height: number;
}

/** 地球周长（米，Web 墨卡托赤道周长）。 */
export const EARTH_CIRCUMFERENCE_M = 40075016.686;
/** Cesium 透视相机默认视场角（度，作用在较长的那条边上）。 */
export const CESIUM_DEFAULT_FOV_DEG = 60;
/** MapLibre 允许的最大 pitch（度）。 */
export const MAPLIBRE_MAX_PITCH = 85;
/** MapLibre 最小 zoom。 */
export const MAPLIBRE_MIN_ZOOM = 0;
/** MapLibre 最大 zoom。 */
export const MAPLIBRE_MAX_ZOOM = 22;
/** Web 墨卡托可用的最大纬度（度）。 */
export const MAPLIBRE_MAX_LAT = 85.051129;

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const TWO_PI = Math.PI * 2;
/** 高纬度 cos 趋近 0，取下限避免除零和对数溢出。 */
const MIN_COS = 1e-6;

/** 钳制到 [min, max]。 */
function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** 非有限数退回默认值，保证输出永远是有限数（无 NaN / Infinity）。 */
function finite(v: number, fallback = 0): number {
  return Number.isFinite(v) ? v : fallback;
}

/** 视口边长：非有限或小于 1 时按 1 处理，避免除零和 NaN。 */
function safeDim(v: number): number {
  return Number.isFinite(v) ? Math.max(v, 1) : 1;
}

/** 经度归一化到 [-180, 180)。 */
function normalizeLonDeg(lon: number): number {
  if (!Number.isFinite(lon)) return 0;
  return ((((lon + 180) % 360) + 360) % 360) - 180;
}

/** 弧度归一化到 [0, 2π)。 */
function normalizeRadians(rad: number): number {
  if (!Number.isFinite(rad)) return 0;
  return ((rad % TWO_PI) + TWO_PI) % TWO_PI;
}

/** 航向角（度）归一化到 (-180, 180]（180 与 -180 同向时保留 180）。 */
function normalizeBearingDeg(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  const t = ((((deg + 180) % 360) + 360) % 360) - 180;
  return t === -180 ? 180 : t;
}

/** 每像素对应的地面距离（米）：512px 瓦片约定下 zoom 0 赤道约 78271.517 m/px。 */
export function metersPerPixel(lat: number, zoom: number): number {
  const cosLat = Math.cos(finite(lat) * DEG2RAD);
  const safeCos = Number.isFinite(cosLat) ? Math.max(cosLat, MIN_COS) : MIN_COS;
  const scale = Math.pow(2, finite(zoom));
  return (EARTH_CIRCUMFERENCE_M * safeCos) / (512 * scale);
}

/** Cesium PerspectiveFrustum 的垂直视场角（弧度）：fov 作用在较长的那条边上。 */
export function cesiumFovy(viewport: Viewport, fovDeg: number = CESIUM_DEFAULT_FOV_DEG): number {
  const w = safeDim(viewport.width);
  const h = safeDim(viewport.height);
  const aspect = w / h;
  const fov = finite(fovDeg, CESIUM_DEFAULT_FOV_DEG) * DEG2RAD;
  return aspect >= 1 ? 2 * Math.atan(Math.tan(fov / 2) / aspect) : fov;
}

/** MapLibre 视角 → Cesium 视角：画布半高的地面距离换算成 range，bearing/pitch 换算成弧度。 */
export function maplibreToCesium(
  view: MapLibreView,
  viewport: Viewport,
  fovDeg: number = CESIUM_DEFAULT_FOV_DEG,
): CesiumView {
  const lat = finite(view.lat);
  const zoom = finite(view.zoom);
  // MapLibre pitch 被夹到 [0, 85]，0 表示正俯视
  const pitchDeg = clamp(finite(view.pitch), 0, MAPLIBRE_MAX_PITCH);
  const h = safeDim(viewport.height);
  const fovy = cesiumFovy(viewport, fovDeg);
  // 画布半高对应的地面米数 ÷ 半视场角正切 = 相机到目标点距离
  const rangeRaw = ((h / 2) * metersPerPixel(lat, zoom)) / Math.tan(fovy / 2);
  return {
    lon: normalizeLonDeg(view.lon),
    lat: clamp(lat, -90, 90),
    range: finite(rangeRaw),
    heading: normalizeRadians(finite(view.bearing) * DEG2RAD),
    pitch: (pitchDeg - 90) * DEG2RAD,
  };
}

/** Cesium 视角 → MapLibre 视角：range 反推每像素米数，再反推 zoom，弧度换算回度。 */
export function cesiumToMaplibre(
  view: CesiumView,
  viewport: Viewport,
  fovDeg: number = CESIUM_DEFAULT_FOV_DEG,
): MapLibreView {
  const h = safeDim(viewport.height);
  const fovy = cesiumFovy(viewport, fovDeg);
  // range ≤ 0 或非有限数时直接给最大缩放
  const range = finite(view.range, 0);
  const lat = clamp(finite(view.lat), -MAPLIBRE_MAX_LAT, MAPLIBRE_MAX_LAT);
  let zoom = MAPLIBRE_MAX_ZOOM;
  if (range > 0) {
    const mpp = (2 * range * Math.tan(fovy / 2)) / h;
    if (mpp > 0) {
      const cosLat = Math.max(Math.cos(lat * DEG2RAD), MIN_COS);
      zoom = Math.log2((EARTH_CIRCUMFERENCE_M * cosLat) / (512 * mpp));
    }
  }
  if (Number.isNaN(zoom)) zoom = MAPLIBRE_MAX_ZOOM;
  return {
    lon: normalizeLonDeg(view.lon),
    lat,
    zoom: clamp(zoom, MAPLIBRE_MIN_ZOOM, MAPLIBRE_MAX_ZOOM),
    bearing: normalizeBearingDeg(finite(view.heading) * RAD2DEG),
    pitch: clamp(finite(view.pitch) * RAD2DEG + 90, 0, MAPLIBRE_MAX_PITCH),
  };
}

/** 三维状态栏采用的视角字段。 */
export function cesiumViewport(view: CesiumView, viewport: Viewport) {
  const m = cesiumToMaplibre(view, viewport);
  return {longitude: m.lon, latitude: clamp(finite(view.lat), -90, 90), zoom: m.zoom, bearing: m.bearing, pitch: m.pitch};
}
