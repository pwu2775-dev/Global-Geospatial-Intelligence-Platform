/**
 * 地震烈度推演图层——纯展示层，只读 earthquakeStore.result。
 * 刻意不用 isStyleLoaded() 当挂载门（三维地形/卫星瓦片流式加载期间长期为
 * false 会饿死挂载，本项目已多次踩过这个坑），改为幂等自愈式 reconcile。
 */

import { useCallback, useEffect } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useEarthquakeStore } from "../../store/earthquakeStore";
import { useReconcile } from "../../hooks/useReconcile";

const SRC = "ggip-eq";
const L_FILL = "ggip-eq-fill";
const L_LINE = "ggip-eq-line";
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

export default function EarthquakeLayer() {
  const map = useMap();
  const result = useEarthquakeStore((s) => s.result);
  const pickMode = useEarthquakeStore((s) => s.pickMode);
  const setGroundZero = useEarthquakeStore((s) => s.setGroundZero);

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
            "fill-color": ["interpolate", ["linear"], ["get", "level"],
              6, "#ffe08a", 8, "#ff8c42", 10, "#c1121f", 11, "#7a0d18"],
            "fill-opacity": ["interpolate", ["linear"], ["get", "level"], 6, 0.10, 11, 0.36],
          },
        });
        map.addLayer({
          id: L_LINE, type: "line", source: SRC,
          paint: { "line-color": "#ff8c42", "line-width": 1.2, "line-opacity": 0.8 },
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
