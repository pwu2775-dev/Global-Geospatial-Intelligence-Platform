/** 热带气旋（台风/飓风）图层 — windy 级：历史+预报路径、预报锥、强度分级、风眼。 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useDataStore } from "../../store/dataStore";
import apiClient from "../../api/client";
import { usePolling } from "../../hooks/usePolling";
import { useReconcile } from "../../hooks/useReconcile";

const SRC = "ggip-cyclones";
const L_CONE = "ggip-cyc-cone";
const L_CONE_LINE = "ggip-cyc-cone-line";
const L_TRACK = "ggip-cyc-track";
const L_PT = "ggip-cyc-pt";
const L_CENTER = "ggip-cyc-center";
const L_LABEL = "ggip-cyc-label";

export default function CycloneLayer() {
  const map = useMap();
  const on = useMapStore((s) => s.activeLayerIds.has("weather-cyclones"));
  const setSelected = useDataStore((s) => s.setSelected);
  const onRef = useRef(on); onRef.current = on;
  const dataRef = useRef<GeoJSON.FeatureCollection | null>(null);

  const remove = useCallback(() => {
    if (!map) return;
    for (const id of [L_LABEL, L_CENTER, L_PT + "-time", L_PT, L_TRACK, L_CONE_LINE, L_CONE]) if (map.getLayer(id)) map.removeLayer(id);
    if (map.getSource(SRC)) map.removeSource(SRC);
  }, [map]);

  const reconcile = useCallback(() => {
    if (!map) return;
    if (!onRef.current) { remove(); return; }
    // 不以 isStyleLoaded() 为门：其它流式图层持续加载时它会长期为 false，本图层就永远建不出来
    // (用户实测：开着大量图层时台风图层选了却不显示)。样式尚未就绪时 getStyle() 为空，
    // 此时等 styledata/idle 再 reconcile 即可。
    if (!map.getStyle() || !dataRef.current) return;
    if (map.getSource(SRC)) return; // 已建

    map.addSource(SRC, { type: "geojson", data: dataRef.current });
    // 预报锥
    map.addLayer({ id: L_CONE, type: "fill", source: SRC, filter: ["==", ["get", "kind"], "cone"],
      paint: { "fill-color": ["coalesce", ["get", "stormcolor"], "#ffffff"], "fill-opacity": 0.12 } });
    map.addLayer({ id: L_CONE_LINE, type: "line", source: SRC, filter: ["==", ["get", "kind"], "cone"],
      paint: { "line-color": ["coalesce", ["get", "stormcolor"], "#ffffff"], "line-opacity": 0.4, "line-dasharray": [2, 2], "line-width": 1 } });
    // 路径
    map.addLayer({ id: L_TRACK, type: "line", source: SRC, filter: ["==", ["get", "kind"], "track"],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": ["coalesce", ["get", "color"], "#fff"], "line-width": 2.2, "line-opacity": 0.9 } });
    // 路径点（按强度着色）
    map.addLayer({ id: L_PT, type: "circle", source: SRC, filter: ["==", ["get", "kind"], "point"],
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 2.5, 6, 5],
        "circle-color": ["coalesce", ["get", "color"], "#fff"],
        "circle-opacity": 0.9, "circle-stroke-color": "rgba(0,0,0,0.6)", "circle-stroke-width": 0.6,
      } });
    // 路径点时间标注（已知=灰、预报=黄）
    map.addLayer({ id: L_PT + "-time", type: "symbol", source: SRC,
      filter: ["all", ["==", ["get", "kind"], "point"], ["has", "time"]],
      layout: {
        "text-field": ["get", "time"], "text-size": 9, "text-offset": [0, 0.9], "text-anchor": "top",
        "text-font": ["Open Sans Regular", "Arial Unicode MS Regular"], "text-allow-overlap": false,
      },
      paint: {
        "text-color": ["case", ["==", ["get", "forecast"], 1], "#ffd060", "#9fb6c8"],
        "text-halo-color": "rgba(0,0,0,0.85)", "text-halo-width": 1.1,
      } });
    // 当前风眼
    map.addLayer({ id: L_CENTER, type: "circle", source: SRC, filter: ["==", ["get", "kind"], "center"],
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 5, 6, 10],
        "circle-color": "rgba(0,0,0,0)",
        "circle-stroke-color": ["coalesce", ["get", "color"], "#fff"], "circle-stroke-width": 2.5,
      } });
    // 风暴名
    map.addLayer({ id: L_LABEL, type: "symbol", source: SRC, filter: ["==", ["get", "kind"], "center"],
      layout: {
        "text-field": ["get", "name"], "text-size": 11, "text-offset": [0, 1.2], "text-anchor": "top",
        "text-font": ["Open Sans Regular", "Arial Unicode MS Regular"],
      },
      paint: { "text-color": "#ffffff", "text-halo-color": "rgba(0,0,0,0.85)", "text-halo-width": 1.2 } });
  }, [map, remove]);

  // 定时刷新入口（闭包依赖 effect 内的 alive 标志，故经 ref 传递）
  const refreshRef = useRef<(() => void) | null>(null);
  usePolling(() => refreshRef.current?.(), 30 * 60 * 1000, { immediate: false });

  // 拉取数据
  useEffect(() => {
    if (!map || !on) { if (!on) { dataRef.current = null; remove(); } return; }
    let alive = true;
    apiClient.get<GeoJSON.FeatureCollection>("/osint/cyclones", { timeout: 40000 })
      .then((r) => { if (alive) { dataRef.current = r.data; reconcile(); } })
      .catch((e) => console.warn("cyclones:", e));
    refreshRef.current = () => {
      apiClient.get<GeoJSON.FeatureCollection>("/osint/cyclones", { timeout: 40000 })
        .then((r) => { if (alive && map.getSource(SRC)) (map.getSource(SRC) as maplibregl.GeoJSONSource).setData(r.data); dataRef.current = r.data; })
        .catch(() => {});
    };
    return () => { alive = false; refreshRef.current = null; };
  }, [map, on, reconcile, remove]);

  useReconcile(map, reconcile);

  // 稳定订阅：点击
  useEffect(() => {
    if (!map) return;

    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      if (p.name) setSelected({ kind: "cyclone", name: String(p.name) });
    };
    map.on("click", L_CENTER, onClick);
    map.on("click", L_PT, onClick);
    map.on("click", L_TRACK, onClick);
    return () => {
      map.off("click", L_CENTER, onClick); map.off("click", L_PT, onClick); map.off("click", L_TRACK, onClick);
      remove();
    };
  }, [map, remove]);

  return null;
}
