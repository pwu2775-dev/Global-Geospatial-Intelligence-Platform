/**
 * 人员疏散推演图层——纯展示层，只读 evacuationStore.result。
 * 刻意不用 isStyleLoaded() 当挂载门（本项目已多次踩过这个坑），改为幂等
 * 自愈式 reconcile：样式未就绪时 addSource/addLayer 抛出，下次 styledata/
 * idle 触发的 reconcile 再试。
 */

import { useCallback, useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useEvacuationStore } from "../../store/evacuationStore";
import { useSimulationStore } from "../../store/simulationStore";
import { useEarthquakeStore } from "../../store/earthquakeStore";
import { useFloodStore } from "../../store/floodStore";
import { useTsunamiStore } from "../../store/tsunamiStore";
import { useWildfireStore } from "../../store/wildfireStore";
import { useStormStore } from "../../store/stormStore";
import { useEvacuationProgressStore } from "../../store/evacuationProgressStore";
import { useReconcile } from "../../hooks/useReconcile";
import { splitRouteAtFraction } from "../../utils/routeProgress";
import { formatDuration } from "../../utils/evacuationFormat";
import { useLanguageStore } from "../../i18n/store";

const SRC_AREA = "ggip-evac-area";
const SRC_ROUTE = "ggip-evac-route";
const SRC_DEST = "ggip-evac-dest";
const L_AREA_FILL = "ggip-evac-area-fill";
const L_AREA_LINE = "ggip-evac-area-line";
const L_ROUTE = "ggip-evac-route-line";
const L_DEST_DOT = "ggip-evac-dest-dot";
const L_DEST_LABEL = "ggip-evac-dest-label";
const L_ORIGIN = "ggip-evac-origin";
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

function splitByEffect(fc: GeoJSON.FeatureCollection) {
  const area: GeoJSON.Feature[] = [];
  const route: GeoJSON.Feature[] = [];
  const dest: GeoJSON.Feature[] = [];
  const origin: GeoJSON.Feature[] = [];
  for (const f of fc.features) {
    const effect = (f.properties as any)?.effect;
    if (effect === "affected-area") area.push(f);
    else if (effect === "route") route.push(f);
    else if (effect === "destination") dest.push(f);
    else if (effect === "origin") origin.push(f);
  }
  return {
    area: { type: "FeatureCollection", features: area } as GeoJSON.FeatureCollection,
    route: { type: "FeatureCollection", features: route } as GeoJSON.FeatureCollection,
    dest: { type: "FeatureCollection", features: dest } as GeoJSON.FeatureCollection,
    origin: { type: "FeatureCollection", features: origin } as GeoJSON.FeatureCollection,
  };
}

interface RouteInfo {
  category: string;
  name: string;
  durationS: number;
  crossesHazard: boolean;
  coords: [number, number][];
}

function themeColor(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export default function EvacuationLayer() {
  const map = useMap();
  const language = useLanguageStore((s) => s.language);
  const result = useEvacuationStore((s) => s.result);
  const pickMode = useEvacuationStore((s) => s.pickMode);
  const setGroundZero = useEvacuationStore((s) => s.setGroundZero);
  const hazardKind = useEvacuationStore((s) => s.hazardKind);
  const hazardSourceResult = useEvacuationStore((s) => s.hazardSourceResult);
  const nuclearResult = useSimulationStore((s) => s.result);
  const earthquakeResult = useEarthquakeStore((s) => s.result);
  const floodResult = useFloodStore((s) => s.result);
  const tsunamiResult = useTsunamiStore((s) => s.result);
  const wildfireResult = useWildfireStore((s) => s.result);
  const stormResult = useStormStore((s) => s.result);
  const elapsedS = useEvacuationProgressStore((s) => s.elapsedS);
  const routesRef = useRef<RouteInfo[]>([]);
  const currentHazardResult = hazardKind === "nuclear" ? nuclearResult
    : hazardKind === "earthquake" ? earthquakeResult
      : hazardKind === "flood" ? floodResult
        : hazardKind === "tsunami" ? tsunamiResult
          : hazardKind === "wildfire" ? wildfireResult
            : hazardKind === "storm" ? stormResult : null;

  // 图层始终挂在地图工作区：即使用户已切回灾害面板，也能立即作废旧的疏散结果。
  useEffect(() => {
    if (!hazardKind) return;
    const evacuation = useEvacuationStore.getState();
    if (!currentHazardResult) {
      evacuation.setHazardKind(null);
      useEvacuationProgressStore.getState().reset();
      return;
    }
    if (hazardSourceResult !== currentHazardResult) {
      evacuation.setResult(null);
      evacuation.setHazardSourceResult(currentHazardResult);
      useEvacuationProgressStore.getState().reset();
    }
  }, [hazardKind, hazardSourceResult, currentHazardResult]);

  const remove = useCallback(() => {
    if (!map) return;
    for (const id of [L_DEST_LABEL, L_DEST_DOT, L_ORIGIN, L_ROUTE, L_AREA_LINE, L_AREA_FILL]) {
      if (map.getLayer(id)) map.removeLayer(id);
    }
    for (const id of [SRC_DEST, SRC_ROUTE, SRC_AREA]) {
      if (map.getSource(id)) map.removeSource(id);
    }
  }, [map]);

  const reconcile = useCallback(() => {
    if (!map) return;
    if (!result) { remove(); return; }
    try {
      if (!map.getSource(SRC_AREA)) {
        map.addSource(SRC_AREA, { type: "geojson", data: EMPTY });
        map.addLayer({
          id: L_AREA_FILL, type: "fill", source: SRC_AREA,
          paint: { "fill-color": themeColor("--red"), "fill-opacity": 0.12 },
        });
        map.addLayer({
          id: L_AREA_LINE, type: "line", source: SRC_AREA,
          paint: { "line-color": themeColor("--red"), "line-width": 1.4, "line-dasharray": [2, 1.5] },
        });
        map.addLayer({
          id: L_ORIGIN, type: "circle", source: SRC_AREA,
          filter: ["==", ["get", "effect"], "origin"],
          paint: { "circle-radius": 5, "circle-color": themeColor("--red"), "circle-stroke-color": themeColor("--bg-1"), "circle-stroke-width": 1.2 },
        });
      }
      if (!map.getSource(SRC_ROUTE)) {
        map.addSource(SRC_ROUTE, { type: "geojson", data: EMPTY });
        // 已走过（"traveled"）路段用满不透明度实线，像导航软件里"已走过的路"；
        // 未走到（"remaining"）路段用较淡的虚线——同一份 line-dasharray/
        // opacity 用 state 属性区分，颜色仍按类别区分，两者互不冲突
        map.addLayer({
          id: L_ROUTE, type: "line", source: SRC_ROUTE,
          paint: {
            "line-color": ["match", ["get", "category"],
              "shelter", themeColor("--live"), "plaza", themeColor("--accent-hi"),
              "station", themeColor("--elevated"), "airport", themeColor("--text-2"),
              "highway", themeColor("--accent"), themeColor("--text-1")],
            "line-width": ["match", ["get", "state"], "traveled", 3.5, 2],
            "line-opacity": ["case", ["get", "crosses_hazard"], 0.28, ["match", ["get", "state"], "traveled", 0.95, 0.35]],
            "line-dasharray": ["case", ["get", "crosses_hazard"], ["literal", [2, 1.5]], ["literal", [1, 0]]],
          },
        });
      }
      if (!map.getSource(SRC_DEST)) {
        map.addSource(SRC_DEST, { type: "geojson", data: EMPTY });
        map.addLayer({
          id: L_DEST_DOT, type: "circle", source: SRC_DEST,
          paint: {
            "circle-radius": 6,
            "circle-color": ["match", ["get", "safety"],
              "unsafe", themeColor("--red"), "marginal", themeColor("--accent-hi"), themeColor("--live")],
            "circle-stroke-color": themeColor("--bg-1"), "circle-stroke-width": 1.4,
          },
        });
        map.addLayer({
          id: L_DEST_LABEL, type: "symbol", source: SRC_DEST, minzoom: 6,
          layout: {
            "text-field": ["concat", ["get", "name"], "  ", ["get", "duration_s_label"]],
            "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"],
            "text-size": 10, "text-offset": [0, 1.1], "text-anchor": "top", "text-optional": true,
          },
          paint: { "text-color": themeColor("--text-1"), "text-halo-color": themeColor("--bg-1"), "text-halo-width": 1.3 },
        });
      }
    } catch { /* 样式尚未就绪：下次 reconcile 再试 */ }
  }, [map, result, remove]);

  useReconcile(map, reconcile);

  useEffect(() => {
    if (!map) return;
    if (!result) { remove(); routesRef.current = []; return; }
    reconcile();
    const { area, route, dest, origin } = splitByEffect(result);
    // 起点/区域圈共用一个源（都很少，没必要拆两个）；把 origin 并进 area 源里
    const areaSrc = map.getSource(SRC_AREA) as maplibregl.GeoJSONSource | undefined;
    areaSrc?.setData({ type: "FeatureCollection", features: [...area.features, ...origin.features] });
    const destSrc = map.getSource(SRC_DEST) as maplibregl.GeoJSONSource | undefined;
    destSrc?.setData({
      type: "FeatureCollection",
      features: dest.features.map((f) => {
        const p = f.properties as any;
        return { ...f, properties: { ...p, duration_s_label: formatDuration(p?.duration_s ?? 0, language) } };
      }),
    });
    // 路线几何原样存进 ref，实际渲染的"走过/未走"切分交给下面按 elapsedS
    // 重算的 effect——避免每次结果刷新都要重新推导一遍已经算好的耗时
    const routeHazards = new Map(
      Object.values(result.summary.by_category).flat().map((candidate) => [
        `${candidate.category}:${candidate.name}`, Array.isArray(candidate.route_crosses) && candidate.route_crosses.length > 0,
      ]),
    );
    routesRef.current = route.features
      .filter((f): f is GeoJSON.Feature<GeoJSON.LineString> => f.geometry.type === "LineString")
      .map((f) => ({
        category: String((f.properties as any)?.category ?? ""),
        name: String((f.properties as any)?.name ?? ""),
        durationS: Number((f.properties as any)?.duration_s ?? 0),
        crossesHazard: routeHazards.get(`${String((f.properties as any)?.category ?? "")}:${String((f.properties as any)?.name ?? "")}`) ?? false,
        coords: f.geometry.coordinates as [number, number][],
      }));
  }, [map, result, reconcile, remove, language]);

  // 播放进度变化时，按"已过时间 / 该候选自己的耗时"重新切分每条路线的
  // 已走/未走两段——像导航软件一样让已走过的路段高亮、前方路段变淡
  useEffect(() => {
    if (!map) return;
    const routeSrc = map.getSource(SRC_ROUTE) as maplibregl.GeoJSONSource | undefined;
    if (!routeSrc) return;
    const features: GeoJSON.Feature[] = [];
    for (const r of routesRef.current) {
      const fraction = r.durationS > 0 ? elapsedS / r.durationS : 0;
      const { traveled, remaining } = splitRouteAtFraction(r.coords, fraction);
      if (traveled.length >= 2) {
        features.push({
          type: "Feature", geometry: { type: "LineString", coordinates: traveled },
          properties: { effect: "route", category: r.category, name: r.name, state: "traveled", crosses_hazard: r.crossesHazard },
        });
      }
      if (remaining.length >= 2) {
        features.push({
          type: "Feature", geometry: { type: "LineString", coordinates: remaining },
          properties: { effect: "route", category: r.category, name: r.name, state: "remaining", crosses_hazard: r.crossesHazard },
        });
      }
    }
    routeSrc.setData({ type: "FeatureCollection", features });
  }, [map, elapsedS, result]);

  useEffect(() => {
    if (!map || !pickMode) return;
    const onClick = (e: maplibregl.MapMouseEvent) => setGroundZero({ lat: e.lngLat.lat, lon: e.lngLat.lng });
    map.on("click", onClick);
    const canvas = map.getCanvas();
    const prevCursor = canvas.style.cursor;
    canvas.style.cursor = "crosshair";
    return () => { map.off("click", onClick); canvas.style.cursor = prevCursor; };
  }, [map, pickMode, setGroundZero]);

  useEffect(() => remove, [remove]);

  return null;
}
