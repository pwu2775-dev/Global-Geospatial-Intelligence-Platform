/** 航线网络图层 — 航空航线 + 海运走廊。
 *  用 MapLibre 的 URL 数据源（在 Web Worker 中下载+解析，不阻塞主线程，大数据也流畅）。
 *  稳定订阅 + 幂等协调：切换其它图层不会误删，且无刷新死循环。 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

interface NetDef {
  id: string; endpoint: string; color: string;
  width: maplibregl.DataDrivenPropertyValueSpecification<number> | number;
  opacity: maplibregl.DataDrivenPropertyValueSpecification<number> | number;
}

const NETS: NetDef[] = [
  {
    id: "routes-air", endpoint: "/routes/airline", color: "#46a8e0",
    width:   ["interpolate", ["linear"], ["zoom"], 2, 0.3, 5, 0.5, 8, 0.8],
    opacity: ["interpolate", ["linear"], ["zoom"], 2, 0.04, 4, 0.12, 6, 0.28, 9, 0.4],
  },
  {
    id: "routes-sea", endpoint: "/routes/shipping", color: "#44ddaa",
    width:   ["interpolate", ["linear"], ["zoom"], 2, 1.2, 6, 2],
    opacity: ["interpolate", ["linear"], ["zoom"], 2, 0.45, 5, 0.75],
  },
];

const srcId = (id: string) => `${id}-src`;
const lyrId = (id: string) => `${id}-line`;

function firstSymbolId(map: maplibregl.Map): string | undefined {
  try { for (const l of map.getStyle().layers ?? []) if (l.type === "symbol") return l.id; }
  catch { /* */ }
  return undefined;
}

function addNet(map: maplibregl.Map, net: NetDef) {
  if (map.getLayer(lyrId(net.id))) return;
  if (!map.getSource(srcId(net.id)))
    map.addSource(srcId(net.id), { type: "geojson", data: `${API}${net.endpoint}` });
  map.addLayer({
    id: lyrId(net.id), type: "line", source: srcId(net.id),
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": net.color, "line-width": net.width, "line-opacity": net.opacity },
  }, firstSymbolId(map));
}
function removeNet(map: maplibregl.Map, id: string) {
  if (map.getLayer(lyrId(id))) map.removeLayer(lyrId(id));
  if (map.getSource(srcId(id))) map.removeSource(srcId(id));
}

export default function RouteNetworkLayer() {
  const map = useMap();
  const activeIds = useMapStore((s) => s.activeLayerIds);
  const idsRef = useRef(activeIds); idsRef.current = activeIds;

  const reconcile = useCallback(() => {
    if (!map || !map.isStyleLoaded()) return;
    for (const net of NETS) {
      const on = idsRef.current.has(net.id);
      const has = !!map.getLayer(lyrId(net.id));
      if (on && !has) { try { addNet(map, net); } catch { /* */ } }
      else if (!on && has) removeNet(map, net.id);
    }
  }, [map]);

  useEffect(() => {
    if (!map) return;
    reconcile();
    map.on("styledata", reconcile);
    map.on("idle", reconcile);   // 仅"补建缺失图层"，幂等，无 setData → 不会死循环
    return () => {
      map.off("styledata", reconcile);
      map.off("idle", reconcile);
      for (const net of NETS) { try { removeNet(map, net.id); } catch { /* */ } }
    };
  }, [map, reconcile]);

  useEffect(() => { reconcile(); }, [activeIds, reconcile]);

  return null;
}
