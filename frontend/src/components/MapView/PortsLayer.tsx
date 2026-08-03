/**
 * 全球港口图层（NGA World Port Index，约 3800 个）—— 按缩放渐进显示：
 *   大型港(rank3) z2 起 · 中型港(rank2) z5 起 · 小型港(rank1) z7 起 · 极小型(rank0) z9 起
 *  - 港名标注（碰撞避让，大港优先）
 *  - 点击 → 右侧详情面板（水深/最大靠泊/类型/用途等）
 * 稳定订阅 + 幂等协调。
 */

import { useEffect, useRef, useCallback } from "react";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

const PORT_SRC = "ggip-port-src";
const PORT_L = "ggip-port-large";   // rank3 大型
const PORT_M = "ggip-port-med";     // rank2 中型
const PORT_S = "ggip-port-small";   // rank1 小型
const PORT_V = "ggip-port-vsmall";  // rank0 极小型
const PORT_LABEL = "ggip-port-label";
export const PORT_LAYERS = [PORT_L, PORT_M, PORT_S, PORT_V];
const ALL = [PORT_LABEL, PORT_L, PORT_M, PORT_S, PORT_V];

export default function PortsLayer() {
  const map = useMap();
  const on = useMapStore((s) => s.activeLayerIds.has("infrastructure-ports"));
  const onRef = useRef(on); onRef.current = on;

  const reconcile = useCallback(() => {
    if (!map || !map.isStyleLoaded()) return;
    const want = onRef.current;
    const has = !!map.getLayer(PORT_L);

    if (want && !has) {
      try {
        if (!map.getSource(PORT_SRC))
          map.addSource(PORT_SRC, { type: "geojson", data: `${API}/places/ports` });

        const tier = (id: string, rankFilter: any, minzoom: number,
                      rBase: number, rMax: number, color: string, op: number, sw: number) =>
          map.addLayer({
            id, type: "circle", source: PORT_SRC, minzoom, filter: rankFilter,
            paint: {
              "circle-radius": ["interpolate", ["linear"], ["zoom"], minzoom, rBase, 14, rMax],
              "circle-color": color, "circle-opacity": op,
              "circle-stroke-color": "#eafff2", "circle-stroke-width": sw,
            },
          } as any);

        // 顶层叠加，按等级逐级出现（最小缩放只显示大型港）
        tier(PORT_L, ["==", ["get", "rank"], 3], 2, 3.2, 9, "#1fd17a", 0.85, 1.4);
        tier(PORT_M, ["==", ["get", "rank"], 2], 5, 2.6, 6.5, "#33c884", 0.7, 1.1);
        tier(PORT_S, ["==", ["get", "rank"], 1], 7, 2.0, 4.5, "#4cc888", 0.6, 0.8);
        tier(PORT_V, ["==", ["get", "rank"], 0], 9, 1.8, 3.6, "#6f9c84", 0.5, 0.7);

        map.addLayer({
          id: PORT_LABEL, type: "symbol", source: PORT_SRC, minzoom: 6,
          layout: {
            "text-field": ["get", "name"],
            "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"],
            "text-size": ["interpolate", ["linear"], ["zoom"], 6, 9, 12, 12],
            "text-offset": [0, 1.0], "text-anchor": "top",
            "text-allow-overlap": false, "text-optional": true,
            "symbol-sort-key": ["-", 0, ["get", "rank"]],
          },
          paint: { "text-color": "#bfeed2", "text-halo-color": "#0a0f0c", "text-halo-width": 1.4 },
        } as any);
      } catch (e) {
        console.error("[PortsLayer] addLayer failed:", e);
      }
    } else if (!want && has) {
      for (const id of ALL) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(PORT_SRC)) map.removeSource(PORT_SRC);
    }
  }, [map]);

  useEffect(() => {
    if (!map) return;
    reconcile();
    map.on("styledata", reconcile);
    map.on("idle", reconcile);   // 自愈：底图/地形重载后补绘
    return () => {
      map.off("styledata", reconcile);
      map.off("idle", reconcile);
      for (const id of ALL) { try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* */ } }
      try { if (map.getSource(PORT_SRC)) map.removeSource(PORT_SRC); } catch { /* */ }
    };
  }, [map, reconcile]);

  useEffect(() => { reconcile(); }, [on, reconcile]);

  return null;
}
