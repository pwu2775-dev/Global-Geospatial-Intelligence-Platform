/**
 * 城市空气质量图层 "climate-air-quality"：40 城气泡（半径 = PM2.5，颜色 = 后端按 US AQI 给出的等级色）+ 城市名标注，
 * 点击弹出详情。原生 GeoJSON 图层 + useReconcile，不使用 isStyleLoaded 当门。
 * 数据来自 climateStore.airQuality（图层开启且未加载时自行触发加载）。
 */

import { useCallback, useEffect, useMemo, useRef } from "react";
import type maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useClimateStore } from "../../store/climateStore";
import { useReconcile } from "../../hooks/useReconcile";
import { closeSharedPopup, showSharedPopup } from "../../utils/sharedPopup";
import { esc } from "../../utils/html";

export const AIR_QUALITY_LAYER_ID = "climate-air-quality";
const SRC = "ggip-air-quality-src";
const CIRCLE = "ggip-air-quality-circle";
const LABEL = "ggip-air-quality-label";
export const AIR_QUALITY_PICK_LAYERS = [CIRCLE, LABEL];
const POPUP_OWNER = "climate-air-quality";

function removeLayer(map: maplibregl.Map) {
  for (const id of [LABEL, CIRCLE]) if (map.getLayer(id)) map.removeLayer(id);
  if (map.getSource(SRC)) map.removeSource(SRC);
}

const fmt = (v: unknown, d = 1) => (typeof v === "number" && Number.isFinite(v) ? v.toFixed(d) : "—");

export default function AirQualityLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has(AIR_QUALITY_LAYER_ID));
  const activeRef = useRef(active); activeRef.current = active;
  const aq = useClimateStore((s) => s.airQuality);
  const loadAirQuality = useClimateStore((s) => s.loadAirQuality);

  useEffect(() => { if (active && aq.status === "idle") void loadAirQuality(); }, [active, aq.status, loadAirQuality]);

  const collection = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: "FeatureCollection",
    features: (aq.data?.cities ?? []).map((c) => ({
      type: "Feature" as const,
      geometry: { type: "Point" as const, coordinates: [c.lon, c.lat] },
      properties: {
        name: c.name, name_zh: c.name_zh, country: c.country, pm2_5: c.pm2_5, us_aqi: c.us_aqi,
        level: c.level, color: c.color || "#888888", time: c.time,
      },
    })),
  }), [aq.data]);
  const collectionRef = useRef(collection); collectionRef.current = collection;

  const reconcile = useCallback(() => {
    if (!map) return;
    if (!activeRef.current) {
      try { removeLayer(map); } catch { /* 样式重置，下次 reconcile 再清理 */ }
      return;
    }
    try {
      if (!map.getSource(SRC)) map.addSource(SRC, { type: "geojson", data: collectionRef.current });
      if (!map.getLayer(CIRCLE)) {
        map.addLayer({
          id: CIRCLE, type: "circle", source: SRC,
          paint: {
            // 半径随 PM2.5 增大；缺测按 0 处理，保持最小可点击尺寸
            "circle-radius": ["interpolate", ["linear"], ["coalesce", ["get", "pm2_5"], 0], 0, 5, 25, 8, 75, 14, 150, 20, 300, 28],
            "circle-color": ["get", "color"], "circle-opacity": 0.72,
            "circle-stroke-color": "#0a0a0a", "circle-stroke-width": 1,
          },
        } as any);
      }
      if (!map.getLayer(LABEL)) {
        map.addLayer({
          id: LABEL, type: "symbol", source: SRC, minzoom: 2.5,
          layout: {
            "text-field": ["get", "name_zh"], "text-size": 11, "text-offset": [0, 1.4], "text-anchor": "top",
            "text-font": ["Open Sans Regular", "Arial Unicode MS Regular"], "text-optional": true,
          },
          paint: { "text-color": "#e8e8e8", "text-halo-color": "#0a0a0a", "text-halo-width": 1.2 },
        } as any);
      }
    } catch { /* 不依赖 isStyleLoaded，交由 reconcile 重试 */ }
  }, [map]);
  useReconcile(map, reconcile);
  useEffect(() => { reconcile(); }, [active, reconcile]);

  useEffect(() => {
    if (!map || !active) return;
    const source = map.getSource(SRC) as maplibregl.GeoJSONSource | undefined;
    source?.setData(collection);
  }, [map, active, collection]);

  useEffect(() => {
    if (!map || !active) return;
    const onClick = (event: maplibregl.MapLayerMouseEvent) => {
      const p = event.features?.[0]?.properties;
      if (!p) return;
      const g = event.features![0].geometry as GeoJSON.Point;
      const html =
        `<strong>${esc(p.name_zh)}</strong> <small>${esc(p.country)}</small><br/>`
        + `<small>PM2.5：${esc(fmt(p.pm2_5))} μg/m³<br/>US AQI：${esc(fmt(p.us_aqi, 0))}（${esc(p.level)}）`
        + `<br/>观测时间：${esc(p.time)}</small>`;
      showSharedPopup(map, g.coordinates as [number, number], html, POPUP_OWNER, { maxWidth: "260px" });
    };
    const onEnter = () => { try { map.getCanvas().style.cursor = "pointer"; } catch { /* 卸载中 */ } };
    const onLeave = () => { try { map.getCanvas().style.cursor = ""; } catch { /* 卸载中 */ } };
    map.on("click", CIRCLE, onClick);
    map.on("mouseenter", CIRCLE, onEnter);
    map.on("mouseleave", CIRCLE, onLeave);
    return () => {
      try { map.off("click", CIRCLE, onClick); map.off("mouseenter", CIRCLE, onEnter); map.off("mouseleave", CIRCLE, onLeave); } catch { /* 样式重置 */ }
      closeSharedPopup(POPUP_OWNER);
    };
  }, [map, active]);

  useEffect(() => () => { if (map) { try { removeLayer(map); } catch { /* unmount */ } } }, [map]);

  return null;
}
