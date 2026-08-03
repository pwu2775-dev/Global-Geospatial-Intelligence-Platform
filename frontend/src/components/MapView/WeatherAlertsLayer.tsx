/**
 * 天气预警图层（美国 NWS 官方活跃预警，GeoJSON 多边形）——
 *  - 按 severity(Extreme/Severe/Moderate/Minor) 着色填充 + 描边
 *  - 点击 → 中文弹窗（事件/烈度/标题/区域/到期）
 * 注：NWS 仅覆盖美国及属地。稳定订阅 + 幂等协调。
 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

const SRC = "ggip-wxalert-src";
export const WXALERT_FILL = "ggip-wxalert-fill";
const LINE = "ggip-wxalert-line";

const SEV_COLOR: any = ["match", ["get", "severity"],
  "Extreme", "#b10026", "Severe", "#e0301e", "Moderate", "#e0902e", "Minor", "#e0c92e", "#8a909a"];
const SEV_ZH: Record<string, string> = {
  Extreme: "极端", Severe: "严重", Moderate: "中等", Minor: "轻微", Unknown: "未知",
};

export default function WeatherAlertsLayer() {
  const map = useMap();
  const on = useMapStore((s) => s.activeLayerIds.has("weather-alerts"));
  const onRef = useRef(on); onRef.current = on;
  const popupRef = useRef<maplibregl.Popup | null>(null);

  const reconcile = useCallback(() => {
    if (!map || !map.isStyleLoaded()) return;
    const want = onRef.current;
    if (want && !map.getLayer(WXALERT_FILL)) {
      try {
        if (!map.getSource(SRC))
          map.addSource(SRC, { type: "geojson", data: `${API}/osint/weather-alerts` });
        map.addLayer({
          id: WXALERT_FILL, type: "fill", source: SRC,
          paint: { "fill-color": SEV_COLOR, "fill-opacity": 0.22 },
        } as any);
        map.addLayer({
          id: LINE, type: "line", source: SRC,
          paint: { "line-color": SEV_COLOR, "line-width": 1, "line-opacity": 0.8 },
        } as any);
      } catch { /* */ }
    } else if (!want && map.getLayer(WXALERT_FILL)) {
      for (const id of [LINE, WXALERT_FILL]) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(SRC)) map.removeSource(SRC);
    }
  }, [map]);

  useEffect(() => {
    if (!map) return;
    reconcile();
    map.on("styledata", reconcile);

    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const ms = useMapStore.getState();
      if (ms.measureMode !== "off" || ms.queryMode !== "off") return;
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      const sev = SEV_ZH[p.severity] || p.severity || "—";
      const exp = p.expires ? new Date(p.expires).toLocaleString("zh-CN", { hour12: false }) : "—";
      popupRef.current?.remove();
      popupRef.current = new maplibregl.Popup({ offset: 8, maxWidth: "300px" })
        .setLngLat(e.lngLat)
        .setHTML(`<div class="ggip-popup-inner"><div class="popup-title">${p.event ?? "天气预警"}</div>` +
          `<div class="row"><span class="label">烈度</span><span class="val">${sev}</span></div>` +
          (p.headline ? `<div style="font-size:11px;color:var(--text-2);line-height:1.5;margin:4px 0">${p.headline}</div>` : "") +
          `<div class="row"><span class="label">区域</span><span class="val">${(p.areaDesc ?? "").slice(0, 80)}</span></div>` +
          `<div class="row"><span class="label">到期</span><span class="val">${exp}</span></div>` +
          `<div style="font-size:9px;color:var(--text-3);margin-top:6px">美国 NWS · 官方</div></div>`)
        .addTo(map);
    };
    map.on("click", WXALERT_FILL, onClick);

    return () => {
      map.off("styledata", reconcile);
      map.off("click", WXALERT_FILL, onClick);
      popupRef.current?.remove();
      for (const id of [LINE, WXALERT_FILL]) { try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* */ } }
      try { if (map.getSource(SRC)) map.removeSource(SRC); } catch { /* */ }
    };
  }, [map, reconcile]);

  useEffect(() => { reconcile(); }, [on, reconcile]);

  return null;
}
