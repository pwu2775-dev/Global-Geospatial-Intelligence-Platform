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
}

const DATE = gibsDate();
const GIBS = (layer: string, ext: string, level: number) =>
  `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${layer}/default/${DATE}/GoogleMapsCompatible_Level${level}/{z}/{y}/{x}.${ext}`;

// 海冰浓度(AMSR2)更新有延迟，取 2 天前更稳
const SEA_ICE_DATE = new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString().slice(0, 10);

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
];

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
    if (!map || !map.isStyleLoaded()) return;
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
          map.addSource(sId(def.id), { type: "raster", tiles, tileSize: 256, maxzoom: def.maxzoom ?? 19, attribution: def.attribution });
          map.addLayer({ id: lId(def.id), type: "raster", source: sId(def.id), paint: { "raster-opacity": opacity } }, before);
        } catch { /* */ }
      } else {
        // 仅当透明度真正变化时才写入，避免 setPaintProperty→styledata→reconcile 死循环闪烁
        if (map.getLayer(lId(def.id)) && lastOpRef.current[def.id] !== opacity) {
          map.setPaintProperty(lId(def.id), "raster-opacity", opacity);
          lastOpRef.current[def.id] = opacity;
        }
        if (def.id === "osint-radar") {
          const s = map.getSource(sId(def.id)) as any;
          if (s && s.tiles && s.tiles[0] !== tiles[0]) {
            map.removeLayer(lId(def.id)); map.removeSource(sId(def.id));
            map.addSource(sId(def.id), { type: "raster", tiles, tileSize: 256, maxzoom: 18, attribution: def.attribution });
            map.addLayer({ id: lId(def.id), type: "raster", source: sId(def.id), paint: { "raster-opacity": opacity } }, before);
          }
        }
      }
    }
  }, [map]);

  useEffect(() => {
    if (!map) return;
    reconcile();
    // 仅监听 styledata 有竞态：开关的那一刻 map.isStyleLoaded() 恰好为 false 时会静默失败，
    // 此后未必再有 styledata 补触发；加 idle 作兜底（该函数幂等、无 setData，重复调用安全）。
    map.on("styledata", reconcile);
    map.on("idle", reconcile);
    return () => {
      map.off("styledata", reconcile); map.off("idle", reconcile);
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
