/**
 * 行政区划边界图层（Natural Earth 50m，公有领域）：
 *  - admin-countries：国家边界 + 国名标注（中/英）
 *  - admin-provinces：一级行政区边界 + 名称标注（缩放后加载）
 * 作为参考底衬，不拦截点击。稳定订阅 + 幂等协调。
 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

const C_SRC = "ggip-admin0-src", C_LINE = "ggip-admin0-line", C_LBL = "ggip-admin0-label";
const P_SRC = "ggip-admin1-src", P_LINE = "ggip-admin1-line", P_LBL = "ggip-admin1-label";
const ALL = [C_LBL, C_LINE, P_LBL, P_LINE];

export default function BoundariesLayer() {
  const map = useMap();
  const onC = useMapStore((s) => s.activeLayerIds.has("admin-countries"));
  const onP = useMapStore((s) => s.activeLayerIds.has("admin-provinces"));
  const ref = useRef({ onC, onP }); ref.current = { onC, onP };

  const reconcile = useCallback(() => {
    if (!map || !map.isStyleLoaded()) return;
    const { onC: c, onP: p } = ref.current;

    // ── 国家边界 ──
    if (c && !map.getLayer(C_LINE)) {
      try {
        if (!map.getSource(C_SRC)) map.addSource(C_SRC, { type: "geojson", data: `${API}/osint/boundaries?level=0` });
        map.addLayer({
          id: C_LINE, type: "line", source: C_SRC,
          paint: {
            "line-color": "#d6e2f0",
            "line-width": ["interpolate", ["linear"], ["zoom"], 1, 0.5, 5, 1.2, 10, 2],
            "line-opacity": 0.55,
          },
        } as any);
        map.addLayer({
          id: C_LBL, type: "symbol", source: C_SRC, minzoom: 1,
          layout: {
            "text-field": ["coalesce", ["get", "NAME_ZH"], ["get", "NAME_EN"], ["get", "NAME"]],
            "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"],
            "text-size": ["interpolate", ["linear"], ["zoom"], 1, 10, 5, 14],
            "text-allow-overlap": false, "text-optional": true, "text-max-width": 8,
          },
          paint: { "text-color": "#e8f0f8", "text-halo-color": "#0a0f14", "text-halo-width": 1.4, "text-opacity": 0.9 },
        } as any);
      } catch { /* */ }
    } else if (!c && map.getLayer(C_LINE)) {
      for (const id of [C_LBL, C_LINE]) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(C_SRC)) map.removeSource(C_SRC);
    }

    // ── 一级行政区边界（缩放后才加载/显示）──
    if (p && !map.getLayer(P_LINE)) {
      try {
        if (!map.getSource(P_SRC)) map.addSource(P_SRC, { type: "geojson", data: `${API}/osint/boundaries?level=1` });
        map.addLayer({
          id: P_LINE, type: "line", source: P_SRC, minzoom: 3,
          paint: {
            "line-color": "#9fb8d0",
            "line-width": ["interpolate", ["linear"], ["zoom"], 3, 0.4, 8, 1],
            "line-opacity": 0.45, "line-dasharray": [3, 2],
          },
        } as any);
        map.addLayer({
          id: P_LBL, type: "symbol", source: P_SRC, minzoom: 4,
          layout: {
            "text-field": ["coalesce", ["get", "name_zh"], ["get", "name_en"], ["get", "name"]],
            "text-font": ["Open Sans Regular", "Arial Unicode MS Regular"],
            "text-size": ["interpolate", ["linear"], ["zoom"], 4, 9, 8, 12],
            "text-allow-overlap": false, "text-optional": true,
          },
          paint: { "text-color": "#c8d6e6", "text-halo-color": "#0a0f14", "text-halo-width": 1.2, "text-opacity": 0.85 },
        } as any);
      } catch { /* */ }
    } else if (!p && map.getLayer(P_LINE)) {
      for (const id of [P_LBL, P_LINE]) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(P_SRC)) map.removeSource(P_SRC);
    }
  }, [map]);

  useEffect(() => {
    if (!map) return;
    reconcile();
    // 仅监听 styledata 会有竞态：若开关图层的那一刻 map.isStyleLoaded() 恰好为 false
    // （底图刚重建、其他图层的数据源仍在加载……），reconcile 静默 return，且此后未必
    // 再有 styledata 事件把它救回——需要用户反复切换开关碰运气才会显示。
    // 加 idle 作为收敛保证（与 GlobeFX 同一处理方式）：一旦渲染真正空闲，必然补触发一次。
    map.on("styledata", reconcile);
    map.on("idle", reconcile);
    return () => {
      map.off("styledata", reconcile);
      map.off("idle", reconcile);
      for (const id of ALL) { try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* */ } }
      for (const id of [C_SRC, P_SRC]) { try { if (map.getSource(id)) map.removeSource(id); } catch { /* */ } }
    };
  }, [map, reconcile]);

  useEffect(() => { reconcile(); }, [onC, onP, reconcile]);

  return null;
}
