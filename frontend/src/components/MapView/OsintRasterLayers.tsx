/**
 * OSINT 栅格信源叠加（可开关 + 透明度设置）：
 *  - NASA GIBS 真彩卫星 / 活动火点
 *  - RainViewer 全球降水雷达（近实时，经后端取最新帧）
 *  - OpenRailwayMap 铁路 / OpenSeaMap 航海标记
 * 全部为免费数据源；多数无需密钥。
 */

import { useEffect, useState, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import apiClient from "../../api/client";
import { usePolling } from "../../hooks/usePolling";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";
import { textOf, fill } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_MAP_SMALL } from "../../i18n/catalogs/p6aMapSmall";

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

const TIANDITU_ATTR = "__p6a_tianditu_attribution__";

const tx = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6A_MAP_SMALL[id], "p6aMapSmall", id);
  return v ? fill(s, v) : s;
};

const attributionOf = (def: RasterDef): string =>
  def.attribution === TIANDITU_ATTR ? tx("tiandituAttribution") : def.attribution;

// 昨日 UTC（GIBS 当天影像常未就绪）
function gibsDate(): string {
  const d = new Date(Date.now() - 24 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

interface RasterDef {
  id: string;
  tiles: (ctx: { radarHost?: string; radarPath?: string }) => string[] | null;
  defaultOpacity: number;
  maxzoom?: number;
  attribution: string;
  /** [起, 止] 缩放级：超出源有效级别后位图被放大会发糊，从"起"到"止"渐隐，交给矢量图层接手 */
  fadeOut?: [number, number];
  /** 额外的栅格绘制属性（如抬高暗部亮度） */
  paint?: Record<string, number>;
}

const DATE = gibsDate();
const GIBS = (layer: string, ext: string, level: number) =>
  `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${layer}/default/${DATE}/GoogleMapsCompatible_Level${level}/{z}/{y}/{x}.${ext}`;

// 海冰浓度(AMSR2)更新有延迟，取 2 天前更稳
const SEA_ICE_DATE = new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString().slice(0, 10);

// NDVI 是 8 天合成产品，处理发布本身有延迟，往前多退几天避免刚好落在"还没发布"的窗口
const NDVI_DATE = new Date(Date.now() - 16 * 24 * 3600 * 1000).toISOString().slice(0, 10);

const RASTERS: RasterDef[] = [
  { id: "osint-satellite", defaultOpacity: 1.0, maxzoom: 9, attribution: "NASA GIBS",
    tiles: () => [GIBS("MODIS_Terra_CorrectedReflectance_TrueColor", "jpg", 9)] },
  { id: "osint-fires", defaultOpacity: 0.9, maxzoom: 8, attribution: "NASA GIBS / VIIRS",
    tiles: () => [GIBS("VIIRS_SNPP_Thermal_Anomalies_375m_All", "png", 8)] },
  { id: "osint-radar", defaultOpacity: 0.7, maxzoom: 18, attribution: "RainViewer",
    tiles: (c) => (c.radarHost && c.radarPath ? [`${c.radarHost}${c.radarPath}/256/{z}/{x}/{y}/2/1_1.png`] : null) },
  { id: "infrastructure-railways", defaultOpacity: 0.85, maxzoom: 19, attribution: "OpenRailwayMap",
    tiles: () => ["https://tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png"] },
  { id: "infrastructure-seamarks", defaultOpacity: 0.9, maxzoom: 18, attribution: "OpenSeaMap",
    tiles: () => ["https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png"] },
  // 真实全球人口密度栅格（NASA GIBS / SEDAC GPWv4,无需密钥）
  { id: "osint-population", defaultOpacity: 0.75, maxzoom: 7, attribution: "NASA SEDAC GPW",
    tiles: () => ["https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/GPW_Population_Density_2020/default/2020-01-01/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png"] },
  // 地表覆盖（NASA GIBS / MODIS IGBP 土地覆盖类型,年度,无需密钥）
  { id: "osint-landcover", defaultOpacity: 0.8, maxzoom: 8, attribution: "NASA GIBS / MODIS IGBP Land Cover",
    tiles: () => ["https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Combined_L3_IGBP_Land_Cover_Type_Annual/default/2024-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png"] },
  // 海冰浓度（NASA GIBS / AMSR2 12km,近实时,无需密钥;两极海冰范围）
  { id: "weather-sea-ice", defaultOpacity: 0.85, maxzoom: 6, attribution: "NASA GIBS / AMSR2 Sea Ice",
    tiles: () => [`https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/AMSRU2_Sea_Ice_Concentration_12km/default/${SEA_ICE_DATE}/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png`] },
  // 植被指数（NASA GIBS / MODIS NDVI 8日合成,250m,无需密钥；用于判断植被覆盖/长势）
  { id: "osint-ndvi", defaultOpacity: 0.8, maxzoom: 8, attribution: "NASA GIBS / MODIS NDVI",
    tiles: () => [`https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_NDVI_8Day/default/${NDVI_DATE}/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png`] },
  // 10m 地表覆盖（Esri/Impact Observatory/Microsoft，Sentinel-2 年度分类，含 Crops/Trees/Rangeland 等11类，
  // 无需密钥；比上面 osint-landcover 的 500m MODIS 分类精细一个数量级，可用于粗估农作物覆盖范围）
  { id: "osint-landcover-10m", defaultOpacity: 0.75, maxzoom: 13,
    attribution: "Esri / Impact Observatory / Microsoft — Sentinel-2 10m Land Cover",
    tiles: () => ["https://ic.imagery1.arcgis.com/arcgis/rest/services/Sentinel2_10m_LandCover/ImageServer/exportImage" +
      "?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256,256&format=png32&transparent=true&f=image"] },
  // 夜光/光污染（NASA GIBS / VIIRS Black Marble 2016 年度合成，无需密钥；城市灯光分布即光污染直观图）
  { id: "night-lights", defaultOpacity: 0.9, maxzoom: 8, attribution: "NASA GIBS / VIIRS Black Marble",
    tiles: () => ["https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png"] },
  // 海上边界（专属经济区 EEZ 边界线：基线、12/200 海里、中间线、条约线、争议线，VLIZ Marine Regions，CC BY 4.0，
  // 无需密钥，WMS 放开 CORS；线型/颜色是 VLIZ 官方样式，图例见 LegendBar）
  { id: "admin-eez", defaultOpacity: 0.9, maxzoom: 12,
    // VLIZ 的 200 海里/12 海里线是深青色，叠在深色底图上几乎看不见：抬高暗部亮度（只作用于有线的像素，透明处不受影响）
    paint: { "raster-brightness-min": 0.2 }, attribution: "Marine Regions (VLIZ) · Maritime Boundaries v12, CC BY 4.0",
    tiles: () => ["https://geo.vliz.be/geoserver/MarineRegions/wms?service=WMS&version=1.1.1&request=GetMap&layers=eez_boundaries&styles=&format=image%2Fpng&transparent=true&srs=EPSG:3857&width=256&height=256&bbox={bbox-epsg-3857}"] },
  // 天地图官方"全球境界"边界注记（国家基础地理信息中心；需 TIANDITU_API_KEY，
  // 经后端 /map/tile/tianditu-boundary 代理转发，密钥留在服务端不下发到前端）。
  // 这是官方现行边界口径的直接展示，不是本平台编制的中立参考数据——与
  // admin-disputed（南海争议声索线，多方参考）分属两种性质，互不替代。
  // 实测（2026-10）该层 z11 起返回空白瓦片（213 字节全透明），有效数据只到 z10：maxzoom=10 让 MapLibre 过采样 z10，
  // 否则放大后线直接消失；但过采样的位图放大后发糊发粗，所以 z11→z13 渐隐，近景交给矢量边界线（OSM/争议线）。
  { id: "admin-tianditu-boundary", defaultOpacity: 0.9, maxzoom: 10, fadeOut: [11, 13], attribution: TIANDITU_ATTR,
    tiles: () => [`${API}/map/tile/tianditu-boundary/{z}/{x}/{y}.png`] },
];

function opacityValue(def: RasterDef, opacity: number) {
  return def.fadeOut
    ? ["interpolate", ["linear"], ["zoom"], def.fadeOut[0], opacity, def.fadeOut[1], 0]
    : opacity;
}

const sId = (id: string) => `${id}-rsrc`;
const lId = (id: string) => `${id}-rlyr`;

function firstSymbolId(map: maplibregl.Map): string | undefined {
  try { for (const l of map.getStyle().layers ?? []) if (l.type === "symbol") return l.id; }
  catch { /* */ }
  return undefined;
}

export default function OsintRasterLayers() {
  const map = useMap();
  const activeIds = useMapStore((s) => s.activeLayerIds);
  const layerOpacity = useMapStore((s) => s.layerOpacity);
  const [radar, setRadar] = useState<{ host?: string; path?: string }>({});

  const idsRef = useRef(activeIds); idsRef.current = activeIds;
  const opRef = useRef(layerOpacity); opRef.current = layerOpacity;
  const radarRef = useRef(radar); radarRef.current = radar;
  const lastOpRef = useRef<Record<string, number>>({});

  // 雷达需要最新帧时间戳
  const radarAliveRef = useRef(true);
  useEffect(() => { radarAliveRef.current = true; return () => { radarAliveRef.current = false; }; }, []);
  const loadRadar = useCallback(() => {
    apiClient.get("/osint/radar")
      .then((r) => { if (radarAliveRef.current) setRadar({ host: r.data.host, path: r.data.path }); })
      .catch(() => {});
  }, []);
  usePolling(loadRadar, 5 * 60 * 1000, { enabled: activeIds.has("osint-radar") });

  const reconcile = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const before = firstSymbolId(map);
    for (const def of RASTERS) {
      const on = idsRef.current.has(def.id);
      const tiles = on ? def.tiles({ radarHost: radarRef.current.host, radarPath: radarRef.current.path }) : null;

      if (!on || !tiles) {
        if (map.getLayer(lId(def.id))) map.removeLayer(lId(def.id));
        if (map.getSource(sId(def.id))) map.removeSource(sId(def.id));
        continue;
      }
      const opacity = opRef.current[def.id] ?? def.defaultOpacity;

      if (!map.getSource(sId(def.id))) {
        try {
          map.addSource(sId(def.id), { type: "raster", tiles, tileSize: 256, maxzoom: def.maxzoom ?? 19, attribution: attributionOf(def) });
          map.addLayer({ id: lId(def.id), type: "raster", source: sId(def.id), paint: { "raster-opacity": opacityValue(def, opacity) as never, ...def.paint } }, before);
        } catch { /* */ }
      } else {
        // 仅当透明度真正变化时才写入，避免 setPaintProperty→styledata→reconcile 死循环闪烁
        if (map.getLayer(lId(def.id)) && lastOpRef.current[def.id] !== opacity) {
          map.setPaintProperty(lId(def.id), "raster-opacity", opacityValue(def, opacity) as never);
          lastOpRef.current[def.id] = opacity;
        }
        if (def.id === "osint-radar") {
          const s = map.getSource(sId(def.id)) as any;
          if (s && s.tiles && s.tiles[0] !== tiles[0]) {
            map.removeLayer(lId(def.id)); map.removeSource(sId(def.id));
            map.addSource(sId(def.id), { type: "raster", tiles, tileSize: 256, maxzoom: 18, attribution: attributionOf(def) });
            map.addLayer({ id: lId(def.id), type: "raster", source: sId(def.id), paint: { "raster-opacity": opacity } }, before);
          }
        }
      }
    }
  }, [map]);

  useReconcile(map, reconcile);

  useEffect(() => {
    if (!map) return;
    // reconcile() 首次调用与 styledata/idle 兜底已交给 useReconcile()（见下方）统一处理
    return () => {
      for (const def of RASTERS) {
        try {
          if (map.getLayer(lId(def.id))) map.removeLayer(lId(def.id));
          if (map.getSource(sId(def.id))) map.removeSource(sId(def.id));
        } catch { /* */ }
      }
    };
  }, [map, reconcile]);

  useEffect(() => { reconcile(); }, [activeIds, layerOpacity, radar, reconcile]);

  return null;
}
