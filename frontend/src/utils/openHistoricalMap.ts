import type { ExpressionSpecification, FilterSpecification, Map } from "maplibre-gl";

export const OHM_BASEMAP_ID = "openhistoricalmap";
export const OHM_STYLE_URL = "https://www.openhistoricalmap.org/map-styles/main/main.json";
export const OHM_SOURCE_URL = "https://www.openhistoricalmap.org/";
const YEAR_STATE = "ggip-ohm-year";

function dateBound(bound: "start" | "end", fallback: number): ExpressionSpecification {
  const field = `${bound}_date`;
  return ["coalesce", ["get", `${bound}_decdate`], [
    "case", ["has", field],
    ["to-number", ["slice", ["to-string", ["get", field]], 0, 4], fallback],
    fallback,
  ]];
}

export function historicalYearFilter(original?: FilterSpecification): FilterSpecification {
  // Decimal dates retain precision within the year. The year prefix covers
  // features with only a string date, and absent bounds remain open.
  return [
    "all",
    ...(original ? [original] : []),
    ["<", dateBound("start", -99999), ["+", ["number", ["global-state", YEAR_STATE]], 1]],
    [">=", dateBound("end", 99999), ["number", ["global-state", YEAR_STATE]]],
  ] as FilterSpecification;
}

export function setHistoricalYear(map: Map, year: number) {
  if (map.getSource("ohm")) map.setGlobalStateProperty(YEAR_STATE, year);
}

export function filterHistoricalStyle(map: Map, year: number) {
  if (!map.getSource("ohm")) return;
  setHistoricalYear(map, year);
  for (const layer of map.getStyle().layers) {
    if ("source" in layer && layer.source === "ohm") {
      map.setFilter(layer.id, historicalYearFilter(layer.filter));
    }
  }
}

export const OHM_YEAR_MIN = 1;
export const OHM_YEAR_MAX = 2025;
export const OHM_YEAR_PRESETS = [500, 1000, 1500, 1800, 1900, 2000] as const;
/** 滑块刻度数；位置 0..SLIDER_STEPS 与年份之间是非线性映射。 */
export const OHM_SLIDER_STEPS = 1000;

/**
 * 滑块位置 → 年份。OHM 的数据集中在近现代，线性滑块在 1–2025 年上每像素约 5 年，几乎没法精调；
 * 这里用二次曲线，让右端（近现代）分辨率更细，左端（古代）一步跨度更大。
 */
export function sliderToYear(position: number): number {
  const p = Math.min(1, Math.max(0, position / OHM_SLIDER_STEPS));
  return Math.round(OHM_YEAR_MAX - (OHM_YEAR_MAX - OHM_YEAR_MIN) * (1 - p) ** 2);
}

export function yearToSlider(year: number): number {
  const y = Math.min(OHM_YEAR_MAX, Math.max(OHM_YEAR_MIN, year));
  return Math.round((1 - Math.sqrt((OHM_YEAR_MAX - y) / (OHM_YEAR_MAX - OHM_YEAR_MIN))) * OHM_SLIDER_STEPS);
}

/** 从 OHM 的 start_date/end_date 文本（如 "1850-03-02"、"1066"、"~1200"）里取年份；取不到返回 null。 */
export function yearFromOhmDate(text?: string | null): number | null {
  const m = text?.match(/\d{1,4}/);
  if (!m) return null;
  const y = Number(m[0]);
  return y >= OHM_YEAR_MIN && y <= 9999 ? y : null;
}

/** 在 OpenHistoricalMap 官网打开指定位置与年份。 */
export function ohmWebUrl(lon: number, lat: number, year: number, zoom = 12): string {
  const y = String(Math.min(9999, Math.max(1, Math.round(year)))).padStart(4, "0");
  return `https://www.openhistoricalmap.org/#map=${zoom}/${lat.toFixed(5)}/${lon.toFixed(5)}&date=${y}-01-01`;
}
