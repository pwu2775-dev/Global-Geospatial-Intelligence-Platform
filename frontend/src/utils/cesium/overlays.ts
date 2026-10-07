/**
 * Cesium 三维里的叠加影像与点要素图层的定义和样式（纯函数）。
 * 图层 id 与二维（MapLibre）一致，所以两边共用 mapStore.activeLayerIds 的开关状态；
 * 数据全部复用二维已有的后端接口/公开瓦片，不新增数据源。
 */

import { NORMALIZE_LON_LAT } from "./overlaysShared";

// ── 叠加影像 ───────────────────────────────────────────────────────────────────

export const daysAgoIso = (n: number, nowMs = Date.now()) => new Date(nowMs - n * 86400_000).toISOString().slice(0, 10);

export const gibsUrl = (layer: string, ext: string, level: number, date: string) =>
  `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${layer}/default/${date}/GoogleMapsCompatible_Level${level}/{z}/{y}/{x}.${ext}`;

export interface ImageryOverlay {
  id: string; label: string;
  url: (nowMs: number) => string;
  maximumLevel: number; alpha: number; credit: string;
}

export const IMAGERY_OVERLAYS: ImageryOverlay[] = [
  {
    // WMS 放开 CORS；Cesium 的 UrlTemplate 在 Web Mercator 方案下支持 {westProjected} 等投影范围占位符
    id: "admin-eez", label: "海上边界（EEZ）", maximumLevel: 12, alpha: 0.9,
    credit: "Marine Regions (VLIZ) · Maritime Boundaries, CC BY 4.0",
    url: () => "https://geo.vliz.be/geoserver/MarineRegions/wms?service=WMS&version=1.1.1&request=GetMap&layers=eez_boundaries&styles=&format=image%2Fpng&transparent=true&srs=EPSG:3857&width=256&height=256&bbox={westProjected},{southProjected},{eastProjected},{northProjected}",
  },
  {
    id: "osint-fires", label: "活动火点（VIIRS）", maximumLevel: 8, alpha: 0.9, credit: "NASA GIBS / VIIRS",
    url: (now) => gibsUrl("VIIRS_SNPP_Thermal_Anomalies_375m_All", "png", 8, daysAgoIso(1, now)),
  },
  {
    id: "night-lights", label: "夜光（黑色大理石）", maximumLevel: 8, alpha: 0.9, credit: "NASA GIBS / VIIRS Black Marble",
    url: () => gibsUrl("VIIRS_Black_Marble", "png", 8, "2016-01-01"),
  },
  {
    id: "weather-sea-ice", label: "海冰浓度", maximumLevel: 6, alpha: 0.85, credit: "NASA GIBS / AMSR2 Sea Ice",
    url: (now) => gibsUrl("AMSRU2_Sea_Ice_Concentration_12km", "png", 6, daysAgoIso(2, now)),
  },
];

// ── 点要素 ─────────────────────────────────────────────────────────────────────

export interface PointDef {
  id: string; label: string; endpoint: string; params?: Record<string, string | number>;
  /** 点的基础颜色（CSS） */ color: string; outline: string;
  size: (p: Record<string, unknown>) => number;
  info: (p: Record<string, unknown>) => { title: string; rows: [string, string][] };
  /** 点击后交给详情面板（机场）而不是信息卡 */ selectKind?: "airport";
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const rows = (...pairs: [string, string | null][]): [string, string][] => pairs.filter((p): p is [string, string] => p[1] != null);

/** 按阈值表分档：值不小于某阈值就取该档大小；缺失取最小档。 */
const tier = (v: number | null, table: [number, number][]) => {
  let s = table[0][1];
  if (v == null) return s;
  for (const [min, size] of table) if (v >= min) s = size;
  return s;
};

const accident = (id: string, label: string, kind: string, color: string, outline: string): PointDef => ({
  id, label, endpoint: `/osint/accidents/${kind}`, color, outline,
  size: (p) => tier(num(p.deaths), [[0, 5], [1, 6], [20, 8], [100, 11], [500, 15]]),
  info: (p) => ({ title: str(p.name) ?? "—", rows: rows(["日期", str(p.date)], ["遇难人数", num(p.deaths) != null ? `${num(p.deaths)} 人` : "未记载"]) }),
});

export const POINT_LAYERS: PointDef[] = [
  accident("osint-air-accidents", "航空事故记录", "aviation", "#ff8a5c", "#ffd2bf"),
  accident("osint-marine-casualties", "海难记录", "maritime", "#4fc3d9", "#bdeef7"),
  {
    id: "osint-quakes", label: "地震（24 小时 M2.5+）", endpoint: "/osint/earthquakes", params: { period: "day", min_mag: 2.5 },
    color: "#ffb02e", outline: "#fff0c2",
    size: (p) => tier(num(p.mag), [[0, 4], [3, 5], [4.5, 8], [6, 12], [7, 17]]),
    info: (p) => ({
      title: `M ${(num(p.mag) ?? 0).toFixed(1)} 地震`,
      rows: rows(["位置", str(p.place)], ["时间", num(p.time) != null ? new Date(num(p.time) as number).toLocaleString("zh-CN", { hour12: false }) : null],
        ["震源深度", num(p.depth) != null ? `${(num(p.depth) as number).toFixed(0)} km` : null]),
    }),
  },
  {
    id: "osint-volcanoes", label: "全新世火山", endpoint: "/osint/volcanoes", color: "#e0533a", outline: "#ffc24d",
    size: () => 6,
    info: (p) => ({ title: str(p.Volcano_Name) ?? "火山", rows: rows(["类型", str(p.Primary_Volcano_Type)], ["国家", str(p.Country)],
      ["末次喷发", p.Last_Eruption_Year != null ? String(p.Last_Eruption_Year) : null], ["海拔", num(p.Elevation) != null ? `${p.Elevation} m` : null]) }),
  },
  {
    id: "transport-ports", label: "港口在港船舶", endpoint: "/transport/ports/activity", color: "#5cc8a8", outline: "#c5f2e2",
    size: (p) => tier(num(p.vessel_count_total), [[0, 4], [20, 5.5], [100, 8], [400, 11], [1000, 15]]),
    info: (p) => ({ title: str(p.portname) ?? "港口", rows: rows(["国家", str(p.country)],
      ["在港船舶", num(p.vessel_count_total) != null ? `${p.vessel_count_total} 艘` : null], ["其中集装箱船", num(p.vessel_count_container) != null ? `${p.vessel_count_container} 艘` : null]) }),
  },
  {
    id: "infrastructure-airports", label: "机场（大中型）", endpoint: "/places/airports", params: { tier: "major" },
    color: "#9ad0ff", outline: "#e3f3ff", selectKind: "airport",
    size: (p) => tier(num(p.rank), [[0, 3.5], [3, 5], [4, 7]]),
    info: (p) => ({ title: str(p.name) ?? "机场", rows: rows(["ICAO", str(p.ident)], ["IATA", str(p.iata)], ["城市", str(p.city)]) }),
  },
];

export const pointStyle = (def: PointDef, p: Record<string, unknown>) => ({ size: def.size(p), color: def.color, outline: def.outline });
export const infoRows = (def: PointDef, p: Record<string, unknown>) => def.info(p);

export interface PointItem { lon: number; lat: number; props: Record<string, unknown> }

/** GeoJSON → 点列表：丢弃非点/越界的要素。 */
export function normalizeFeatures(_def: PointDef, fc: GeoJSON.FeatureCollection | undefined): PointItem[] {
  const out: PointItem[] = [];
  for (const f of fc?.features ?? []) {
    const g = f.geometry as GeoJSON.Point | null;
    const c = g?.type === "Point" ? g.coordinates : null;
    if (!c || !NORMALIZE_LON_LAT(c[0], c[1])) continue;
    out.push({ lon: c[0], lat: c[1], props: (f.properties ?? {}) as Record<string, unknown> });
  }
  return out;
}
