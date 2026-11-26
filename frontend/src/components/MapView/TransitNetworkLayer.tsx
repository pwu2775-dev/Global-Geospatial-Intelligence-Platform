/** Transitland 静态路网：分析面板负责加载数据，本组件只负责 MapLibre 生命周期。 */

import { useCallback, useEffect, useRef } from "react";
import type maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useReconcile } from "../../hooks/useReconcile";
import { useMapStore } from "../../store/mapStore";
import { useTransitStore } from "../../store/transitStore";
import { esc } from "../../utils/html";
import { closeSharedPopup, showSharedPopup } from "../../utils/sharedPopup";
import { styleReady } from "../../utils/styleReady";
import { textOf, fill } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_MAP_SMALL } from "../../i18n/catalogs/p6aMapSmall";

const ROUTES_SRC = "ggip-transit-routes-src";
const STOPS_SRC = "ggip-transit-stops-src";
const ROUTES_LINE = "ggip-transit-routes-line";
const STOPS_POINT = "ggip-transit-stops-point";
const OWNER = "ggip-transit-network";
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

const tx = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6A_MAP_SMALL[id], "p6aMapSmall", id);
  return v ? fill(s, v) : s;
};

export default function TransitNetworkLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has("transit-network"));
  const network = useTransitStore((s) => s.network);
  const stops = useTransitStore((s) => s.stops);
  const dataRef = useRef({ active, network: EMPTY as GeoJSON.FeatureCollection, stops: EMPTY as GeoJSON.FeatureCollection });
  dataRef.current = { active, network: network ?? EMPTY, stops: stops ?? EMPTY };

  const reconcile = useCallback(() => {
    if (!map || !styleReady(map)) return;
    if (!dataRef.current.active) {
      for (const id of [STOPS_POINT, ROUTES_LINE]) if (map.getLayer(id)) map.removeLayer(id);
      for (const id of [STOPS_SRC, ROUTES_SRC]) if (map.getSource(id)) map.removeSource(id);
      return;
    }
    if (!map.getSource(ROUTES_SRC)) map.addSource(ROUTES_SRC, { type: "geojson", data: dataRef.current.network });
    if (!map.getSource(STOPS_SRC)) map.addSource(STOPS_SRC, { type: "geojson", data: dataRef.current.stops });
    if (!map.getLayer(ROUTES_LINE)) map.addLayer({
      id: ROUTES_LINE, type: "line", source: ROUTES_SRC,
      paint: { "line-color": ["get", "color"], "line-width": ["interpolate", ["linear"], ["zoom"], 8, 1.5, 14, 3, 18, 5] },
    } as any);
    if (!map.getLayer(STOPS_POINT)) map.addLayer({
      id: STOPS_POINT, type: "circle", source: STOPS_SRC, minzoom: 11,
      paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 1.5, 14, 3, 18, 5], "circle-color": "#ffffff", "circle-stroke-color": "#333", "circle-stroke-width": 1 },
    } as any);
    (map.getSource(ROUTES_SRC) as maplibregl.GeoJSONSource | undefined)?.setData(dataRef.current.network);
    (map.getSource(STOPS_SRC) as maplibregl.GeoJSONSource | undefined)?.setData(dataRef.current.stops);
  }, [map]);

  useReconcile(map, reconcile);
  useEffect(() => { reconcile(); }, [reconcile, active, network, stops]);

  useEffect(() => {
    if (!map || !active || !map.getLayer(ROUTES_LINE) || !map.getLayer(STOPS_POINT)) return;
    const onStopClick = (event: maplibregl.MapLayerMouseEvent) => {
      const props = (event.features?.[0]?.properties ?? {}) as Record<string, unknown>;
      showSharedPopup(map, event.lngLat, `<div class="ggip-popup-inner"><div class="popup-title">${esc(String(props.name ?? tx("transitUnnamedStop")))}</div></div>`, OWNER, { offset: 10, maxWidth: "260px" });
    };
    const onRouteClick = (event: maplibregl.MapLayerMouseEvent) => {
      const props = (event.features?.[0]?.properties ?? {}) as Record<string, unknown>;
      showSharedPopup(map, event.lngLat, `<div class="ggip-popup-inner"><div class="popup-title">${esc(String(props.name ?? tx("transitUnnamedRoute")))}</div></div>`, OWNER, { offset: 10, maxWidth: "260px" });
    };
    map.on("click", STOPS_POINT, onStopClick);
    map.on("click", ROUTES_LINE, onRouteClick);
    return () => {
      closeSharedPopup(OWNER);
      try { map.off("click", STOPS_POINT, onStopClick); } catch { /* style reset */ }
      try { map.off("click", ROUTES_LINE, onRouteClick); } catch { /* style reset */ }
    };
  }, [map, active, network, stops]);

  useEffect(() => () => {
    if (!map) return;
    closeSharedPopup(OWNER);
    for (const id of [STOPS_POINT, ROUTES_LINE]) { try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* style reset */ } }
    for (const id of [STOPS_SRC, ROUTES_SRC]) { try { if (map.getSource(id)) map.removeSource(id); } catch { /* style reset */ } }
  }, [map]);

  return null;
}
