/** CBERS-4A/WPM 场景足迹：分析面板提供数据，本组件只负责安全的 MapLibre 生命周期。 */

import { useCallback, useEffect, useRef } from "react";
import type maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useReconcile } from "../../hooks/useReconcile";
import { useMapStore } from "../../store/mapStore";
import { useCbers4aStore } from "../../store/cbers4aStore";
import { styleReady } from "../../utils/styleReady";
import { syncGeoJSONData } from "../../utils/mapSourceSync";

const SRC = "ggip-cbers4a-scenes";
const FILL = "ggip-cbers4a-scenes-fill";
const LINE = "ggip-cbers4a-scenes-line";
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

export default function Cbers4aSceneLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has("osint-cbers4a-scenes"));
  const scenes = useCbers4aStore((s) => s.scenes);
  const dataRef = useRef({ active, data: EMPTY as GeoJSON.FeatureCollection });
  dataRef.current = {
    active,
    data: {
      type: "FeatureCollection",
      features: scenes.map((scene) => ({
        type: "Feature" as const, geometry: scene.geometry,
        properties: { id: scene.id, captured_at: scene.captured_at, gsd_m: scene.gsd_m ?? "—" },
      })),
    },
  };

  const reconcile = useCallback(() => {
    if (!map || !styleReady(map)) return;
    if (!dataRef.current.active) {
      for (const id of [LINE, FILL]) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(SRC)) map.removeSource(SRC);
      return;
    }
    if (!map.getSource(SRC)) map.addSource(SRC, { type: "geojson", data: dataRef.current.data });
    if (!map.getLayer(FILL)) map.addLayer({ id: FILL, type: "fill", source: SRC,
      paint: { "fill-color": "#4fd6a8", "fill-opacity": 0.08 } } as any);
    if (!map.getLayer(LINE)) map.addLayer({ id: LINE, type: "line", source: SRC,
      paint: { "line-color": "#7be8c8", "line-width": 1.4, "line-dasharray": [2, 2], "line-opacity": 0.9 } } as any);
    syncGeoJSONData(map.getSource(SRC) as maplibregl.GeoJSONSource | undefined, dataRef.current.data);
  }, [map]);

  useReconcile(map, reconcile);
  useEffect(() => { reconcile(); }, [reconcile, active, scenes]);
  useEffect(() => () => {
    if (!map) return;
    for (const id of [LINE, FILL]) { try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* style reset */ } }
    try { if (map.getSource(SRC)) map.removeSource(SRC); } catch { /* style reset */ }
  }, [map]);
  return null;
}
