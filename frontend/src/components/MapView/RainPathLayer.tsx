/**
 * 雨滴流向图层（terrain-rainpath）：流路蓝色折线（含描边）+ 落点水滴 + 终点标记 + 落点/终点高程标签。
 * 数据来自 rainPathStore（右键"雨滴流向何处"触发）；渲染沿用 useReconcile 幂等建层 + effect 写入数据。
 */

import { useCallback, useEffect } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { RAINPATH_LAYER_ID, useRainPathStore } from "../../store/rainPathStore";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";
import { syncGeoJSONData } from "../../utils/mapSourceSync";
import { useLanguageStore, currentLanguage } from "../../i18n/store";
import { textOf, fill } from "../../i18n/catalog";
import { P6A_MAP_LAYERS } from "../../i18n/catalogs/p6aMapLayers";

const tx = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6A_MAP_LAYERS[id], "p6aMapLayers", id);
  return v ? fill(s, v) : s;
};

const SRC = "ggip-rainpath-src";
const L_CASE = "ggip-rainpath-case", L_LINE = "ggip-rainpath-line", L_DEM = "ggip-rainpath-dem", L_PT = "ggip-rainpath-pt", L_LABEL = "ggip-rainpath-label";
const ALL = [L_LABEL, L_PT, L_DEM, L_LINE, L_CASE];
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

function remove(map: maplibregl.Map) {
  for (const id of ALL) if (map.getLayer(id)) map.removeLayer(id);
  if (map.getSource(SRC)) map.removeSource(SRC);
}

export default function RainPathLayer() {
  const map = useMap();
  const language = useLanguageStore((s) => s.language);
  const active = useMapStore((s) => s.activeLayerIds.has(RAINPATH_LAYER_ID));
  const result = useRainPathStore((s) => s.result);
  const partial = useRainPathStore((s) => s.partial);
  const origin = useRainPathStore((s) => s.origin);
  const hover = useRainPathStore((s) => s.hover);

  const ensure = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const on = useMapStore.getState().activeLayerIds.has(RAINPATH_LAYER_ID);
    if (!on) { if (map.getSource(SRC)) remove(map); return; }
    if (map.getSource(SRC)) return;
    map.addSource(SRC, { type: "geojson", data: EMPTY });
    map.addLayer({ id: L_CASE, type: "line", source: SRC, filter: ["==", ["geometry-type"], "LineString"],
      layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#06121f", "line-width": 6, "line-opacity": 0.75 } });
    // 河道段（OSM，实线）与 DEM 下坡段（虚线，可信度更低）分开画
    map.addLayer({ id: L_LINE, type: "line", source: SRC, filter: ["all", ["==", ["geometry-type"], "LineString"], ["!=", ["get", "mode"], "dem"]],
      layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#4ab3ff", "line-width": 3 } });
    map.addLayer({ id: L_DEM, type: "line", source: SRC, filter: ["all", ["==", ["geometry-type"], "LineString"], ["==", ["get", "mode"], "dem"]],
      layout: { "line-cap": "butt", "line-join": "round" }, paint: { "line-color": "#9fdcff", "line-width": 2.6, "line-dasharray": [1.4, 1.2] } });
    map.addLayer({ id: L_PT, type: "circle", source: SRC, filter: ["==", ["geometry-type"], "Point"],
      paint: {
        "circle-radius": ["case", ["==", ["get", "k"], "start"], 7, 6],
        "circle-color": ["match", ["get", "k"], "start", "#9fdcff", "hover", "#ffd24d", "head", "#4ab3ff", "#ffffff"],
        "circle-stroke-color": "#0b5fa8", "circle-stroke-width": 2.5,
      } });
    map.addLayer({ id: L_LABEL, type: "symbol", source: SRC, filter: ["==", ["geometry-type"], "Point"],
      layout: { "text-field": ["get", "label"], "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"], "text-size": 11,
        "text-offset": [0, 1.2], "text-anchor": "top", "text-allow-overlap": true },
      paint: { "text-color": "#d6efff", "text-halo-color": "#06121f", "text-halo-width": 1.6 } });
  }, [map]);

  useReconcile(map, ensure);
  useEffect(() => { ensure(); }, [active, ensure]);

  useEffect(() => {
    if (!map || !active || !styleReady(map)) return;
    const line = result?.coords ?? partial;
    const features: GeoJSON.Feature[] = [];
    if (result?.segments?.length) {
      for (const sg of result.segments) {
        const part = result.coords.slice(sg.start, sg.end + 1);
        if (part.length >= 2) features.push({ type: "Feature", properties: { mode: sg.mode }, geometry: { type: "LineString", coordinates: part.map((c) => [c[0], c[1]]) } });
      }
    } else if (line && line.length >= 2) {
      features.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: line.map((c) => [c[0], c[1]]) } });
    }
    if (result) {
      const end = result.coords[result.coords.length - 1];
      features.push(
        { type: "Feature", properties: { k: "start", label: `${tx("rainStartLabel")} ${Math.round(result.start_elev_m)} m` }, geometry: { type: "Point", coordinates: [result.start.lon, result.start.lat] } },
        { type: "Feature", properties: { k: "end", label: `${tx(result.stop === "sea" ? "rainStopSea" : result.stop === "lowland" ? "rainStopLowland" : "rainStopDefault")} ${Math.round(result.end_elev_m)} m` }, geometry: { type: "Point", coordinates: [end[0], end[1]] } },
      );
      const hp = hover != null ? result.coords[hover] : null;
      if (hp) features.push({ type: "Feature", properties: { k: "hover", label: `${Math.round(hp[2])} m` }, geometry: { type: "Point", coordinates: [hp[0], hp[1]] } });
    } else if (origin) {
      features.push({ type: "Feature", properties: { k: "start", label: tx("rainStartLabel") }, geometry: { type: "Point", coordinates: [origin.lon, origin.lat] } });
      if (partial && partial.length) {
        const head = partial[partial.length - 1];
        features.push({ type: "Feature", properties: { k: "head", label: `${Math.round(head[2])} m` }, geometry: { type: "Point", coordinates: [head[0], head[1]] } });
      }
    }
    const fc: GeoJSON.FeatureCollection = features.length ? { type: "FeatureCollection", features } : EMPTY;
    syncGeoJSONData(map.getSource(SRC) as maplibregl.GeoJSONSource | undefined, fc);
  }, [map, active, result, partial, origin, hover, language]);

  // 出结果后把整条流路收进视野
  useEffect(() => {
    if (!map || !result || result.coords.length < 2) return;
    const b = new maplibregl.LngLatBounds();
    for (const c of result.coords) b.extend([c[0], c[1]]);
    map.fitBounds(b, { padding: { top: 80, bottom: 80, left: 380, right: 80 }, maxZoom: 13, duration: 900 });
  }, [map, result]);

  useEffect(() => () => { if (map) try { remove(map); } catch { /* 地图已销毁 */ } }, [map]);
  return null;
}
