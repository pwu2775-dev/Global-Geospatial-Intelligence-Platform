/**
 * 美国航路航点图层（FAA CIFP，约 3.2 万个 enroute waypoint）。
 * 数据经后端 /places/waypoints.geojson（读本地数据集），需先在
 * 「本地数据 → 基础数据」下载「美国航路航点（FAA CIFP）」。
 *  - 点样式：小圆点（航点），放大到 z6 起显示标识符标注
 *  - 点击弹窗：航点标识 / 名称
 * 诚实口径：仅美国；FAA 5 字符编码；坐标 WGS-84；参考数据非运行状态。
 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { esc, row } from "../../utils/html";
import { showSharedPopup, closeSharedPopup } from "../../utils/sharedPopup";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";
import { makeNavaidSymbol } from "../../utils/navaidSymbols";

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

const SRC = "ggip-waypoint-src";
export const WP_PT = "ggip-waypoint-pt";
const WP_LBL = "ggip-waypoint-label";
const ALL = [WP_LBL, WP_PT];
const POPUP_OWNER = "waypoint";

function firstSymbolId(map: maplibregl.Map): string | undefined {
  try { for (const l of map.getStyle().layers ?? []) if (l.type === "symbol") return l.id; }
  catch { /* */ }
  return undefined;
}

export default function WaypointsLayer() {
  const map = useMap();
  const on = useMapStore((s) => s.activeLayerIds.has("infrastructure-waypoints"));
  const onRef = useRef(on); onRef.current = on;

  const reconcile = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const want = onRef.current;
    const before = firstSymbolId(map);

    if (want && !map.getLayer(WP_PT)) {
      try {
        // 注册航点三角图标
        if (!map.hasImage("nav-wpt")) {
          const sym = makeNavaidSymbol("wpt");
          map.addImage("nav-wpt", sym.data, { pixelRatio: sym.pixelRatio });
        }
        if (!map.getSource(SRC))
          map.addSource(SRC, { type: "geojson", data: `${API}/places/waypoints.geojson` });
        map.addLayer({
          id: WP_PT, type: "symbol", source: SRC, minzoom: 5,
          layout: {
            "icon-image": "nav-wpt",
            "icon-size": ["interpolate", ["linear"], ["zoom"], 5, 0.45, 9, 0.7, 14, 0.9],
            "icon-allow-overlap": true,
          },
        } as any, before);
        map.addLayer({
          id: WP_LBL, type: "symbol", source: SRC, minzoom: 7,
          layout: {
            "text-field": ["get", "ident"],
            "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"],
            "text-size": 9, "text-offset": [0, 0.8], "text-anchor": "top",
            "text-allow-overlap": false, "text-optional": true,
          },
          paint: { "text-color": "#b9f2d2", "text-halo-color": "#0a0f14", "text-halo-width": 1.1 },
        } as any);
      } catch { /* */ }
    } else if (!want && map.getLayer(WP_PT)) {
      for (const id of ALL) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(SRC)) map.removeSource(SRC);
    }
  }, [map]);

  useReconcile(map, reconcile);

  useEffect(() => {
    if (!map) return;
    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      const ident = p.ident ?? "";
      const name = p.name ?? ident;
      showSharedPopup(map, e.lngLat,
        `<div class="ggip-popup-inner"><div class="popup-title">${esc(ident)}</div>` +
          row("名称", name) +
          `<div style="font-size:9px;color:var(--text-3);margin-top:6px">FAA CIFP · 航路航点</div></div>`,
        POPUP_OWNER, { offset: 6, maxWidth: "220px" });
    };
    map.on("click", WP_PT, onClick);

    return () => {
      map.off("click", WP_PT, onClick);
      closeSharedPopup(POPUP_OWNER);
      for (const id of ALL) { try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* */ } }
      try { if (map.getSource(SRC)) map.removeSource(SRC); } catch { /* */ }
    };
  }, [map]);

  useEffect(() => { reconcile(); }, [on, reconcile]);

  return null;
}