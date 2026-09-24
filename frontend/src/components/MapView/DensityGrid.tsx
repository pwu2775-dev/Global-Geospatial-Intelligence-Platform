/**
 * 密度分析——船舶/航班密度网格（非气象类，跟气象热力图是两回事）。
 * 按真实公里数切地理网格（不是屏幕像素），原生 MapLibre GeoJSON 图层渲染——
 * 缩放/旋转/三维地球下天然投影正确，不用像 WaybackDateGrid 那样手动重投影、
 * 也不需要因为俯仰角/球体投影而被迫收起（这正是那次踩坑之后换的做法）。
 */

import { useCallback, useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useDataStore } from "../../store/dataStore";
import { useAnalysisStore } from "../../store/analysisStore";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";

const SRC = "ggip-density";
const L_FILL = "ggip-density-fill";
const L_LINE = "ggip-density-line";
const L_LABEL = "ggip-density-label";

const R_EARTH_KM = 6371;
const MAX_CELLS = 900; // 30×30；超出提示放大地图/调大格子，不渲染误导性的半张网格

function kmToLatDeg(km: number): number {
  return (km / R_EARTH_KM) * (180 / Math.PI);
}
function kmToLonDeg(km: number, atLatDeg: number): number {
  const c = Math.cos((atLatDeg * Math.PI) / 180);
  return (km / (R_EARTH_KM * Math.max(c, 0.01))) * (180 / Math.PI);
}

export default function DensityGrid() {
  const map = useMap();
  const enabled = useAnalysisStore((s) => s.densityEnabled);
  const source = useAnalysisStore((s) => s.densitySource);
  const cellKm = useAnalysisStore((s) => s.densityCellKm);
  const setStats = useAnalysisStore((s) => s.setDensityStats);
  const ships = useDataStore((s) => s.ships);
  const aircraft = useDataStore((s) => s.aircraft);

  const dataRef = useRef<GeoJSON.FeatureCollection>({ type: "FeatureCollection", features: [] });

  const remove = useCallback(() => {
    if (!map) return;
    for (const id of [L_LABEL, L_LINE, L_FILL]) if (map.getLayer(id)) map.removeLayer(id);
    if (map.getSource(SRC)) map.removeSource(SRC);
  }, [map]);

  const reconcile = useCallback(() => {
    if (!map) return;
    if (!enabled) { remove(); return; }
    if (!styleReady(map)) return;
    if (map.getSource(SRC)) return; // 已建

    map.addSource(SRC, { type: "geojson", data: dataRef.current });
    map.addLayer({
      id: L_FILL, type: "fill", source: SRC,
      paint: {
        "fill-color": [
          "interpolate", ["linear"], ["get", "count"],
          0, "rgba(68,255,136,0)",
          1, "rgba(68,255,136,0.15)",
          5, "rgba(68,255,136,0.38)",
          15, "rgba(255,214,96,0.55)",
          40, "rgba(255,90,60,0.72)",
        ],
      },
    });
    map.addLayer({
      id: L_LINE, type: "line", source: SRC,
      paint: { "line-color": "rgba(68,255,136,0.3)", "line-width": 0.6 },
    });
    map.addLayer({
      id: L_LABEL, type: "symbol", source: SRC,
      filter: [">", ["get", "count"], 0],
      layout: {
        "text-field": ["get", "count"], "text-size": 11,
        "text-font": ["Open Sans Regular", "Arial Unicode MS Regular"],
      },
      paint: { "text-color": "#ffffff", "text-halo-color": "rgba(0,0,0,0.85)", "text-halo-width": 1.1 },
    });
  }, [map, enabled, remove]);

  const recompute = useCallback(() => {
    if (!map || !enabled) return;
    const b = map.getBounds();
    const west = b.getWest(), east = b.getEast(), south = b.getSouth(), north = b.getNorth();
    const midLat = (south + north) / 2;
    const latStep = kmToLatDeg(cellKm);
    const lonStep = kmToLonDeg(cellKm, midLat);
    const cols = Math.max(1, Math.ceil((east - west) / lonStep));
    const rows = Math.max(1, Math.ceil((north - south) / latStep));

    if (cols * rows > MAX_CELLS) {
      dataRef.current = { type: "FeatureCollection", features: [] };
      if (map.getSource(SRC)) (map.getSource(SRC) as maplibregl.GeoJSONSource).setData(dataRef.current);
      setStats({ totalPoints: 0, cellsWithData: 0, totalCells: cols * rows, maxCount: 0, avgCount: 0, cellKm, overflow: true });
      return;
    }

    const points: { lat: number; lon: number }[] = [];
    if (source === "ships" || source === "both") {
      for (const s of ships) points.push({ lat: s.latitude, lon: s.longitude });
    }
    if (source === "aircraft" || source === "both") {
      for (const a of aircraft) if (a.latitude != null && a.longitude != null) points.push({ lat: a.latitude, lon: a.longitude });
    }

    const counts = new Int32Array(cols * rows);
    for (const p of points) {
      if (p.lon < west || p.lon > east || p.lat < south || p.lat > north) continue;
      const col = Math.min(cols - 1, Math.floor((p.lon - west) / lonStep));
      const row = Math.min(rows - 1, Math.floor((p.lat - south) / latStep));
      counts[row * cols + col]++;
    }

    const features: GeoJSON.Feature[] = [];
    let maxCount = 0, cellsWithData = 0, totalPoints = 0;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const count = counts[row * cols + col];
        if (count > maxCount) maxCount = count;
        if (count > 0) { cellsWithData++; totalPoints += count; }
        const w = west + col * lonStep, e = Math.min(west + (col + 1) * lonStep, east);
        const s = south + row * latStep, n = Math.min(south + (row + 1) * latStep, north);
        features.push({
          type: "Feature",
          properties: { count },
          geometry: { type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] },
        });
      }
    }

    dataRef.current = { type: "FeatureCollection", features };
    if (map.getSource(SRC)) (map.getSource(SRC) as maplibregl.GeoJSONSource).setData(dataRef.current);
    setStats({
      totalPoints, cellsWithData, totalCells: cols * rows, maxCount,
      avgCount: cellsWithData > 0 ? totalPoints / cellsWithData : 0, cellKm, overflow: false,
    });
  }, [map, enabled, source, cellKm, ships, aircraft, setStats]);

  useReconcile(map, reconcile);

  useEffect(() => {
    if (!map || !enabled) return;
    reconcile();
    recompute();
    let debounce: ReturnType<typeof setTimeout> | null = null;
    const onMoveEnd = () => { if (debounce) clearTimeout(debounce); debounce = setTimeout(recompute, 200); };
    map.on("moveend", onMoveEnd);
    return () => { map.off("moveend", onMoveEnd); if (debounce) clearTimeout(debounce); };
  }, [map, enabled, reconcile, recompute]);

  useEffect(() => {
    if (!enabled) { setStats(null); remove(); }
  }, [enabled, setStats, remove]);

  return null;
}
