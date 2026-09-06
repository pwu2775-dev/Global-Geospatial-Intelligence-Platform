/**
 * 海啸传播推演图层——纯展示层，只读 tsunamiStore.result。到达时间圈同心环。
 */

import { useCallback, useEffect } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useTsunamiStore } from "../../store/tsunamiStore";
import { useReconcile } from "../../hooks/useReconcile";
import { filterFeaturesByHours } from "../../utils/timeStepFilter";

const SRC = "ggip-tsunami";
const L_LINE = "ggip-tsunami-line";
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

export default function TsunamiLayer() {
  const map = useMap();
  const result = useTsunamiStore((s) => s.result);
  const pickMode = useTsunamiStore((s) => s.pickMode);
  const setGroundZero = useTsunamiStore((s) => s.setGroundZero);
  const stepValue = useTsunamiStore((s) => s.stepValue);

  const remove = useCallback(() => {
    if (!map) return;
    if (map.getLayer(L_LINE)) map.removeLayer(L_LINE);
    if (map.getSource(SRC)) map.removeSource(SRC);
  }, [map]);

  const reconcile = useCallback(() => {
    if (!map) return;
    if (!result) { remove(); return; }
    try {
      if (!map.getSource(SRC)) {
        map.addSource(SRC, { type: "geojson", data: EMPTY });
        map.addLayer({
          id: L_LINE, type: "line", source: SRC,
          paint: {
            "line-color": ["interpolate", ["linear"], ["get", "hours"], 0.5, "#ff3b30", 8, "#5fbf7a"],
            "line-width": 1.5, "line-opacity": 0.85, "line-dasharray": [2, 1.5],
          },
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
