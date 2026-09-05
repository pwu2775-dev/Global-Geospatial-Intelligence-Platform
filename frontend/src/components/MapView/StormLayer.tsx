/**
 * 风暴影响推演图层——纯展示层，只读 stormStore.result。34/50/64kt 对称风圈近似。
 */

import { useCallback, useEffect } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useStormStore } from "../../store/stormStore";
import { useReconcile } from "../../hooks/useReconcile";

const SRC = "ggip-storm";
const L_FILL = "ggip-storm-fill";
const L_LINE = "ggip-storm-line";
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

export default function StormLayer() {
  const map = useMap();
  const result = useStormStore((s) => s.result);
  const pickMode = useStormStore((s) => s.pickMode);
  const setGroundZero = useStormStore((s) => s.setGroundZero);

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
            "fill-color": ["interpolate", ["linear"], ["get", "wind_kmh"], 63, "#ffe08a", 119, "#c1121f"],
            "fill-opacity": 0.16,
          },
        });
        map.addLayer({
          id: L_LINE, type: "line", source: SRC,
          paint: { "line-color": "#ffb84d", "line-width": 1.3, "line-opacity": 0.85 },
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
