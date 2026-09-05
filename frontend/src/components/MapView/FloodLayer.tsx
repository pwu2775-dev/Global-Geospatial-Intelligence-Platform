/**
 * 洪水淹没推演图层——纯展示层，只读 floodStore.result。逐格矩形拼成瓦片状淹没区。
 */

import { useCallback, useEffect } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useFloodStore } from "../../store/floodStore";
import { useReconcile } from "../../hooks/useReconcile";

const SRC = "ggip-flood";
const L_FILL = "ggip-flood-fill";
const L_LINE = "ggip-flood-line";
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

export default function FloodLayer() {
  const map = useMap();
  const result = useFloodStore((s) => s.result);
  const pickMode = useFloodStore((s) => s.pickMode);
  const setGroundZero = useFloodStore((s) => s.setGroundZero);

  const remove = useCallback(() => {
    if (!map) return;
    if (map.getLayer(L_LINE)) map.removeLayer(L_LINE);
    if (map.getLayer(L_FILL)) map.removeLayer(L_FILL);
    if (map.getSource(SRC)) map.removeSource(SRC);
  }, [map]);

  const reconcile = useCallback(() => {
    if (!map) return;
    if (!result) { remove(); return; }
    try {
      if (!map.getSource(SRC)) {
        map.addSource(SRC, { type: "geojson", data: EMPTY });
        map.addLayer({
          id: L_FILL, type: "fill", source: SRC,
          paint: { "fill-color": "#2b8fd6", "fill-opacity": 0.45 },
        });
        map.addLayer({
          id: L_LINE, type: "line", source: SRC,
          paint: { "line-color": "#7fc4ff", "line-width": 0.6, "line-opacity": 0.5 },
        });
      }
    } catch { /* 样式尚未就绪：下次 reconcile 再试 */ }
  }, [map, result, remove]);

  useReconcile(map, reconcile);

  useEffect(() => {
    if (!map) return;
    if (!result) { remove(); return; }
    reconcile();
    const src = map.getSource(SRC) as maplibregl.GeoJSONSource | undefined;
    src?.setData(result);
  }, [map, result, reconcile, remove]);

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
