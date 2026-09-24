/** TomTom 交通流量矢量瓦片（road-congestion）。 */

import { useCallback, useEffect, useRef } from "react";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");
const SRC = "ggip-traffic-flow";
const LINE = "ggip-traffic-flow-line";

export default function TrafficFlowLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has("road-congestion"));
  const layerOpacity = useMapStore((s) => s.layerOpacity);
  const stateRef = useRef({ active, opacity: 0.85 });
  stateRef.current = { active, opacity: layerOpacity["road-congestion"] ?? 0.85 };
  const lastOpacityRef = useRef<number | null>(null);

  const reconcile = useCallback(() => {
    if (!map || !styleReady(map)) return;
    if (!stateRef.current.active) {
      if (map.getLayer(LINE)) map.removeLayer(LINE);
      if (map.getSource(SRC)) map.removeSource(SRC);
      lastOpacityRef.current = null;
      return;
    }

    const opacity = stateRef.current.opacity;
    if (!map.getSource(SRC)) {
      map.addSource(SRC, {
        type: "vector",
        tiles: [`${API}/map/tile/traffic-flow/{z}/{x}/{y}.pbf`],
        minzoom: 0,
        maxzoom: 22,
      });
    }
    if (!map.getLayer(LINE)) {
      map.addLayer({
        id: LINE,
        type: "line",
        source: SRC,
        "source-layer": "Traffic flow",
        paint: {
          "line-color": [
            "interpolate", ["linear"], ["coalesce", ["get", "traffic_level"], 1],
            0, "#ff3b3b", 0.5, "#ffb23b", 1, "#3bd671",
          ],
          "line-width": ["interpolate", ["linear"], ["zoom"], 8, 1, 14, 2.5, 18, 4],
          "line-opacity": opacity,
        },
      } as any);
      lastOpacityRef.current = opacity;
    } else if (lastOpacityRef.current !== opacity) {
      // setPaintProperty 会触发 styledata；只在实际变化时写入，避免循环重调和闪烁。
      map.setPaintProperty(LINE, "line-opacity", opacity);
      lastOpacityRef.current = opacity;
    }
  }, [map]);

  useReconcile(map, reconcile);
  useEffect(() => { reconcile(); }, [active, layerOpacity, reconcile]);
  useEffect(() => () => {
    if (!map) return;
    try { if (map.getLayer(LINE)) map.removeLayer(LINE); } catch { /* style reset */ }
    try { if (map.getSource(SRC)) map.removeSource(SRC); } catch { /* style reset */ }
  }, [map]);

  return null;
}
