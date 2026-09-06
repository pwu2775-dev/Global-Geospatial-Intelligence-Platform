/**
 * 野火蔓延推演图层——纯展示层，只读 wildfireStore.result。多时间步风驱动椭圆。
 */

import { useCallback, useEffect } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useWildfireStore } from "../../store/wildfireStore";
import { useReconcile } from "../../hooks/useReconcile";
import { filterFeaturesByHours } from "../../utils/timeStepFilter";

const SRC = "ggip-wildfire";
const L_FILL = "ggip-wildfire-fill";
const L_LINE = "ggip-wildfire-line";
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

export default function WildfireLayer() {
  const map = useMap();
  const result = useWildfireStore((s) => s.result);
  const pickMode = useWildfireStore((s) => s.pickMode);
  const setGroundZero = useWildfireStore((s) => s.setGroundZero);
  const stepValue = useWildfireStore((s) => s.stepValue);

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
          paint: {
            "fill-color": ["interpolate", ["linear"], ["get", "hours"], 1, "#ff3b30", 24, "#ffb300"],
            "fill-opacity": 0.28,
          },
        });
        map.addLayer({
          id: L_LINE, type: "line", source: SRC,
          paint: { "line-color": "#ff6a1a", "line-width": 1.3, "line-opacity": 0.85 },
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
    src?.setData(filterFeaturesByHours(result, stepValue));
  }, [map, result, stepValue, reconcile, remove]);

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
