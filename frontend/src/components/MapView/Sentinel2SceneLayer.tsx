/** Sentinel-2 场景足迹：分析面板提供数据，本组件只负责安全的 MapLibre 生命周期。 */

import { useCallback, useEffect, useRef } from "react";
import type maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useReconcile } from "../../hooks/useReconcile";
import { useMapStore } from "../../store/mapStore";
import { useSentinel2Store } from "../../store/sentinel2Store";
import { styleReady } from "../../utils/styleReady";
import { syncGeoJSONData } from "../../utils/mapSourceSync";

const SRC = "ggip-sentinel2-scenes";
const FILL = "ggip-sentinel2-scenes-fill";
const LINE = "ggip-sentinel2-scenes-line";
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

export default function Sentinel2SceneLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has("osint-sentinel2-scenes"));
  const scenes = useSentinel2Store((s) => s.scenes);
  const dataRef = useRef({ active, data: EMPTY as GeoJSON.FeatureCollection });
  dataRef.current = {
    active,
    data: {
      type: "FeatureCollection",
      features: scenes.map((scene) => ({
        type: "Feature" as const, geometry: scene.geometry,
        properties: { id: scene.id, captured_at: scene.captured_at, cloud_cover: scene.cloud_cover ?? "—" },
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
      paint: { "fill-color": "#5aaed6", "fill-opacity": 0.08 } } as any);
    if (!map.getLayer(LINE)) map.addLayer({ id: LINE, type: "line", source: SRC,
      paint: { "line-color": "#7bc8e8", "line-width": 1.4, "line-dasharray": [2, 2], "line-opacity": 0.9 } } as any);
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
