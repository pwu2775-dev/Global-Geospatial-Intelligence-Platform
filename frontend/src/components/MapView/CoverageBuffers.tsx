/**
 * 设施覆盖分析——电网变电站 / 通信数据中心的示意性服务半径缓冲区。
 * 半径是用户可调的几何缓冲估算，不是运营商/电网公司公布的真实服务范围
 * （真实服务范围取决于线路容量、地形、监管等，这里只给"以直线距离画个圈"
 * 的粗略参考，统计面板里如实标注"含重叠、未去重"，不冒充精确数据）。
 *
 * 设施来自 PowerGridLayer / InfraExtraLayers 已渲染的 MapLibre 图层，用
 * queryRenderedFeatures 取当前视野内的点——对应底图图层没开时查不到东西，
 * 统计面板要如实提示"请先开启对应图层"而不是无声显示 0。
 */

import { useCallback, useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useAnalysisStore, type CoverageFacility } from "../../store/analysisStore";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";

const SRC = "ggip-coverage";
const L_FILL = "ggip-coverage-fill";
const L_LINE = "ggip-coverage-line";
const L_CENTER = "ggip-coverage-center";

const R_EARTH_KM = 6371;
const CIRCLE_STEPS = 48;

// 设施类型 → 对应底图的 MapLibre 图层 id（PowerGridLayer.tsx / InfraExtraLayers.tsx）
// 及其归属的可开关图层 id（用于判断"底图图层是否已开启"这个前置条件）。
const FACILITY_SOURCE_LAYER: Record<CoverageFacility, { queryLayer: string; toggleLayer: string }> = {
  substations: { queryLayer: "oim-sub-pt", toggleLayer: "energy-grid-substations" },
  telecom: { queryLayer: "oim-tel-dc", toggleLayer: "infrastructure-telecom" },
};

function circleRing(lon: number, lat: number, radiusKm: number): number[][] {
  const coords: number[][] = [];
  const lonScale = Math.max(Math.cos((lat * Math.PI) / 180), 0.01);
  for (let i = 0; i <= CIRCLE_STEPS; i++) {
    const angle = (i / CIRCLE_STEPS) * 2 * Math.PI;
    const dLat = ((radiusKm * Math.sin(angle)) / R_EARTH_KM) * (180 / Math.PI);
    const dLon = ((radiusKm * Math.cos(angle)) / (R_EARTH_KM * lonScale)) * (180 / Math.PI);
    coords.push([lon + dLon, lat + dLat]);
  }
  return coords;
}

export default function CoverageBuffers() {
  const map = useMap();
  const enabled = useAnalysisStore((s) => s.coverageEnabled);
  const facility = useAnalysisStore((s) => s.coverageFacility);
  const radiusKm = useAnalysisStore((s) => s.coverageRadiusKm);
  const setStats = useAnalysisStore((s) => s.setCoverageStats);
  const activeLayerIds = useMapStore((s) => s.activeLayerIds);

  const dataRef = useRef<GeoJSON.FeatureCollection>({ type: "FeatureCollection", features: [] });

  const remove = useCallback(() => {
    if (!map) return;
    for (const id of [L_CENTER, L_LINE, L_FILL]) if (map.getLayer(id)) map.removeLayer(id);
    if (map.getSource(SRC)) map.removeSource(SRC);
  }, [map]);

  const reconcile = useCallback(() => {
    if (!map) return;
    if (!enabled) { remove(); return; }
    if (!styleReady(map)) return;
    if (map.getSource(SRC)) return;

    map.addSource(SRC, { type: "geojson", data: dataRef.current });
    map.addLayer({
      id: L_FILL, type: "fill", source: SRC, filter: ["==", ["get", "kind"], "buffer"],
      paint: { "fill-color": "#5fe0ee", "fill-opacity": 0.14 },
    });
    map.addLayer({
      id: L_LINE, type: "line", source: SRC, filter: ["==", ["get", "kind"], "buffer"],
      paint: { "line-color": "#5fe0ee", "line-opacity": 0.6, "line-width": 1 },
    });
    map.addLayer({
      id: L_CENTER, type: "circle", source: SRC, filter: ["==", ["get", "kind"], "center"],
      paint: { "circle-radius": 3, "circle-color": "#5fe0ee", "circle-stroke-color": "rgba(0,0,0,0.7)", "circle-stroke-width": 0.8 },
    });
  }, [map, enabled, remove]);

  const recompute = useCallback(() => {
    if (!map || !enabled) return;
    const { queryLayer, toggleLayer } = FACILITY_SOURCE_LAYER[facility];
    const layerActive = activeLayerIds.has(toggleLayer) && !!map.getLayer(queryLayer);
    const rendered = layerActive ? map.queryRenderedFeatures(undefined, { layers: [queryLayer] }) : [];

    // 实测发现：通信数据中心这类设施，OSM/OpenInfraMap 里相当一部分是按建筑
    // 轮廓（Polygon）标的，不是点——之前这里只认 Point/MultiPoint，导致 64 个
    // 渲染要素里 63 个建筑轮廓被直接跳过，只剩 1 个真点，统计出来的设施数量
    // 跟屏幕上实际看到的密密麻麻的点完全对不上。补上 Polygon/MultiPolygon：
    // 用外环顶点的简单平均近似质心，作为该设施的缓冲区圆心——不追求精确
    // 面积质心，这本来就是"以直线距离画个圈"的粗略示意，简单平均足够。
    const seen = new Set<string>();
    const points: { lon: number; lat: number }[] = [];
    const addPoint = (lon: number, lat: number) => {
      const key = `${lon.toFixed(5)},${lat.toFixed(5)}`;
      if (seen.has(key)) return;
      seen.add(key);
      points.push({ lon, lat });
    };
    const addRingCentroid = (ring: number[][]) => {
      if (ring.length === 0) return;
      let sx = 0, sy = 0;
      for (const [x, y] of ring) { sx += x; sy += y; }
      addPoint(sx / ring.length, sy / ring.length);
    };
    for (const f of rendered) {
      if (f.geometry.type === "Point") {
        const [lon, lat] = f.geometry.coordinates as [number, number];
        addPoint(lon, lat);
      } else if (f.geometry.type === "MultiPoint") {
        for (const [lon, lat] of f.geometry.coordinates as [number, number][]) addPoint(lon, lat);
      } else if (f.geometry.type === "Polygon") {
        addRingCentroid((f.geometry.coordinates as number[][][])[0]);
      } else if (f.geometry.type === "MultiPolygon") {
        for (const poly of f.geometry.coordinates as number[][][][]) addRingCentroid(poly[0]);
      }
    }

    const features: GeoJSON.Feature[] = [];
    for (const p of points) {
      features.push({
        type: "Feature", properties: { kind: "buffer" },
        geometry: { type: "Polygon", coordinates: [circleRing(p.lon, p.lat, radiusKm)] },
      });
      features.push({
        type: "Feature", properties: { kind: "center" },
        geometry: { type: "Point", coordinates: [p.lon, p.lat] },
      });
    }

    dataRef.current = { type: "FeatureCollection", features };
    if (map.getSource(SRC)) (map.getSource(SRC) as maplibregl.GeoJSONSource).setData(dataRef.current);
    setStats({
      facilityCount: points.length,
      totalAreaKm2: points.length * Math.PI * radiusKm * radiusKm,
      radiusKm, layerActive,
    });
  }, [map, enabled, facility, radiusKm, activeLayerIds, setStats]);

  useReconcile(map, reconcile);

  useEffect(() => {
    if (!map || !enabled) return;
    reconcile();
    recompute();
    let debounce: ReturnType<typeof setTimeout> | null = null;
    const scheduleRecompute = () => { if (debounce) clearTimeout(debounce); debounce = setTimeout(recompute, 200); };
    // moveend：视野变了要重新确定范围内的设施。
    // idle：queryRenderedFeatures 只能看到"已经渲染出来的"瓦片——刚开启底图图层或
    // 刚打开这个分析开关时，对应瓦片可能还没加载完，这时查出来是空的、缓冲区总面积
    // 显示 0，而地图上其实已经能看到设施点了（渲染完成的时机比这次 recompute 晚）。
    // idle 事件在瓦片加载/渲染结束时触发，兜底重新查一次。
    map.on("moveend", scheduleRecompute);
    map.on("idle", scheduleRecompute);
    return () => {
      map.off("moveend", scheduleRecompute);
      map.off("idle", scheduleRecompute);
      if (debounce) clearTimeout(debounce);
    };
  }, [map, enabled, reconcile, recompute]);

  useEffect(() => {
    if (!enabled) { setStats(null); remove(); }
  }, [enabled, setStats, remove]);

  return null;
}
