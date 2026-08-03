/**
 * 海运战略要冲图层（海事 AIS 态势增强）：
 *  - 静态要冲位置(后端 /osint/chokepoints) + 实时叠加附近 AIS 船舶计数(复用 dataStore.ships)
 *  - 按风险等级着色，标注"名称(N船)"，点击弹窗显示风险/通行量/实时船数
 * 稳定订阅 + 幂等协调；船舶数据更新时刷新计数。
 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useDataStore } from "../../store/dataStore";
import { esc, row } from "../../utils/html";

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

const SRC = "ggip-chokepoint-src";
const GLOW = "ggip-chokepoint-glow";
const DOT = "ggip-chokepoint-dot";
const LABEL = "ggip-chokepoint-label";
const ALL = [LABEL, DOT, GLOW];

const RISK_COLOR: any = ["match", ["get", "risk"],
  "critical", "#b10026", "high", "#e0301e", "elevated", "#e0902e", "moderate", "#e0c92e", "low", "#4fb46a", "#8a909a"];
const RISK_ZH: Record<string, string> = { critical: "极高", high: "高", elevated: "偏高", moderate: "中", low: "低" };

function distKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dx = (lon1 - lon2) * Math.cos(((lat1 + lat2) / 2) * Math.PI / 180);
  const dy = lat1 - lat2;
  return Math.sqrt(dx * dx + dy * dy) * 111.32;
}

export default function ChokepointLayer() {
  const map = useMap();
  const on = useMapStore((s) => s.activeLayerIds.has("routes-chokepoints"));
  const onRef = useRef(on); onRef.current = on;
  const ships = useDataStore((s) => s.ships);
  const baseRef = useRef<GeoJSON.Feature[]>([]);   // 静态要冲要素
  const popupRef = useRef<maplibregl.Popup | null>(null);

  // 注入实时船舶计数后写入数据源
  const refreshData = useCallback(() => {
    if (!map || !map.getSource(SRC)) return;
    const arr = useDataStore.getState().ships;
    const feats = baseRef.current.map((f) => {
      const [lon, lat] = (f.geometry as GeoJSON.Point).coordinates as [number, number];
      let live = 0;
      for (const s of arr) {
        if (s.longitude == null || s.latitude == null) continue;
        if (distKm(lat, lon, s.latitude, s.longitude) < 120) live++;
      }
      return { ...f, properties: { ...f.properties, live } };
    });
    (map.getSource(SRC) as maplibregl.GeoJSONSource).setData({ type: "FeatureCollection", features: feats });
  }, [map]);

  const reconcile = useCallback(() => {
    if (!map || !map.isStyleLoaded()) return;
    const want = onRef.current;
    if (want && !map.getLayer(DOT)) {
      const add = () => {
        if (!map.getSource(SRC))
          map.addSource(SRC, { type: "geojson", data: { type: "FeatureCollection", features: baseRef.current } });
        map.addLayer({
          id: GLOW, type: "circle", source: SRC,
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 12, 6, 24],
            "circle-color": RISK_COLOR, "circle-opacity": 0.14, "circle-blur": 0.8,
          },
        } as any);
        map.addLayer({
          id: DOT, type: "circle", source: SRC,
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 5, 6, 9],
            "circle-color": RISK_COLOR, "circle-opacity": 0.9,
            "circle-stroke-color": "#0a0f14", "circle-stroke-width": 1.4,
          },
        } as any);
        map.addLayer({
          id: LABEL, type: "symbol", source: SRC, minzoom: 2,
          layout: {
            "text-field": ["concat", ["get", "name"], ["case", [">", ["coalesce", ["get", "live"], 0], 0],
              ["concat", "  ", ["to-string", ["get", "live"]], "船"], ""]],
            "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"],
            "text-size": ["interpolate", ["linear"], ["zoom"], 2, 10, 6, 13],
            "text-offset": [0, 1.2], "text-anchor": "top", "text-optional": true,
          },
          paint: { "text-color": "#d8e6f0", "text-halo-color": "#0a0f14", "text-halo-width": 1.4 },
        } as any);
      };
      if (baseRef.current.length) { add(); refreshData(); }
      else {
        fetch(`${API}/osint/chokepoints`).then((r) => r.json()).then((fc) => {
          baseRef.current = fc.features || [];
          if (onRef.current && map.isStyleLoaded()) { add(); refreshData(); }
        }).catch(() => { /* */ });
      }
    } else if (!want && map.getLayer(DOT)) {
      for (const id of ALL) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(SRC)) map.removeSource(SRC);
    }
  }, [map, refreshData]);

  useEffect(() => {
    if (!map) return;
    reconcile();
    // 仅监听 styledata 有竞态：开关的那一刻 map.isStyleLoaded() 恰好为 false 时会静默失败，
    // 此后未必再有 styledata 补触发；加 idle 作兜底（该函数幂等、无 setData，重复调用安全）。
    map.on("styledata", reconcile);
    map.on("idle", reconcile);

    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const ms = useMapStore.getState();
      if (ms.measureMode !== "off" || ms.queryMode !== "off") return;
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      popupRef.current?.remove();
      popupRef.current = new maplibregl.Popup({ offset: 10, maxWidth: "260px" })
        .setLngLat(e.lngLat)
        .setHTML(`<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name)}</div>` +
          row("风险等级", RISK_ZH[p.risk] ?? p.risk) +
          row("通行量", p.traffic) +
          row("实时船舶", `${p.live ?? 0} 艘(120km内)`) +
          `<div style="font-size:9px;color:var(--text-3);margin-top:6px">要冲位置静态 · 船舶数实时 AIS</div></div>`)
        .addTo(map);
    };
    map.on("click", DOT, onClick);

    return () => {
      map.off("styledata", reconcile); map.off("idle", reconcile);
      map.off("click", DOT, onClick);
      popupRef.current?.remove();
      for (const id of ALL) { try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* */ } }
      try { if (map.getSource(SRC)) map.removeSource(SRC); } catch { /* */ }
    };
  }, [map, reconcile]);

  useEffect(() => { reconcile(); }, [on, reconcile]);
  // 船舶数据刷新 → 重算要冲附近船数
  useEffect(() => { if (onRef.current) refreshData(); }, [ships, refreshData]);

  return null;
}
