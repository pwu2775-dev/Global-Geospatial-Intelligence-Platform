/**
 * 美国航路航点图层（FAA CIFP，约 3.2 万个 enroute waypoint）。
 * 数据经后端 /places/waypoints.geojson（读本地数据集），需先在
 * 「本地数据 → 基础数据」下载「美国航路航点（FAA CIFP）」。
 *  - 点样式：小圆点（航点），放大到 z6 起显示标识符标注
 *  - 点击弹窗：航点标识 / 名称
 * 诚实口径：仅美国；FAA 5 字符编码；坐标 WGS-84；参考数据非运行状态。
 */

import { useEffect, useRef, useCallback, useState } from "react";
import { createPortal } from "react-dom";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { esc, row } from "../../utils/html";
import { showSharedPopup, closeSharedPopup, getSharedPopupElement } from "../../utils/sharedPopup";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";
import { makeNavaidSymbol } from "../../utils/navaidSymbols";
import WaypointCoordCopy from "./WaypointCoordCopy";
import { textOf, fill } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_MAP_SMALL } from "../../i18n/catalogs/p6aMapSmall";

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

const SRC = "ggip-waypoint-src";
export const WP_PT = "ggip-waypoint-pt";
const WP_LBL = "ggip-waypoint-label";
const ALL = [WP_LBL, WP_PT];
const POPUP_OWNER = "waypoint";

const tx = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6A_MAP_SMALL[id], "p6aMapSmall", id);
  return v ? fill(s, v) : s;
};

function firstSymbolId(map: maplibregl.Map): string | undefined {
  try { for (const l of map.getStyle().layers ?? []) if (l.type === "symbol") return l.id; }
  catch { /* */ }
  return undefined;
}

export default function WaypointsLayer() {
  const map = useMap();
  const on = useMapStore((s) => s.activeLayerIds.has("infrastructure-waypoints"));
  const onRef = useRef(on); onRef.current = on;
  // 弹窗坐标块：共享弹窗是 HTML 字符串单例，用 portal 把 React 组件挂进占位节点。
  const [coordHost, setCoordHost] = useState<{ el: HTMLElement; lat: number; lon: number } | null>(null);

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
      // 航点真实坐标取要素几何（[lon, lat]），不是点击像素位置。
      const geom = f.geometry as GeoJSON.Point | undefined;
      const coords = geom?.type === "Point" ? (geom.coordinates as [number, number]) : null;
      const lon = coords?.[0] ?? e.lngLat.lng;
      const lat = coords?.[1] ?? e.lngLat.lat;
      showSharedPopup(map, e.lngLat,
        `<div class="ggip-popup-inner"><div class="popup-title">${esc(ident)}</div>` +
          row(tx("waypointNameLabel"), name) +
          `<div class="wp-coord-host"></div>` +
          `<div style="font-size:9px;color:var(--text-3);margin-top:6px">${tx("waypointPopupFooter")}</div></div>`,
        POPUP_OWNER, { offset: 6, maxWidth: "270px" });
      // 把坐标复制组件挂进刚写入的占位节点。共享弹窗是单例，取当前 DOM 里的节点。
      const host = getSharedPopupElement()?.querySelector<HTMLElement>(".wp-coord-host");
      setCoordHost(host ? { el: host, lat, lon } : null);
    };
    map.on("click", WP_PT, onClick);

    return () => {
      map.off("click", WP_PT, onClick);
      closeSharedPopup(POPUP_OWNER);
      setCoordHost(null);
      for (const id of ALL) { try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* */ } }
      try { if (map.getSource(SRC)) map.removeSource(SRC); } catch { /* */ }
    };
  }, [map]);

  useEffect(() => { reconcile(); }, [on, reconcile]);

  return coordHost ? createPortal(<WaypointCoordCopy lat={coordHost.lat} lon={coordHost.lon} />, coordHost.el) : null;
}