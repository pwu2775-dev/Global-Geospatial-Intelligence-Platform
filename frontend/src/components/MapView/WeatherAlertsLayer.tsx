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
import { esc, row } from "../../utils/html";
import { showSharedPopup, closeSharedPopup } from "../../utils/sharedPopup";
import { hasForegroundFeatureAt } from "./foregroundClickLayers";

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

const SRC = "ggip-wxalert-src";
export const WXALERT_FILL = "ggip-wxalert-fill";
const LINE = "ggip-wxalert-line";
const POPUP_OWNER = "weather-alerts";

const SEV_COLOR: any = ["match", ["get", "severity"],
  "Extreme", "#b10026", "Severe", "#e0301e", "Moderate", "#e0902e", "Minor", "#e0c92e", "#8a909a"];
const SEV_ZH: Record<string, string> = {
  Extreme: "极端", Severe: "严重", Moderate: "中等", Minor: "轻微", Unknown: "未知",
};

export default function WeatherAlertsLayer() {
  const map = useMap();
  const on = useMapStore((s) => s.activeLayerIds.has("weather-alerts"));
  const onRef = useRef(on); onRef.current = on;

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
    // 仅监听 styledata 有竞态：开关的那一刻 map.isStyleLoaded() 恰好为 false 时会静默失败，
    // 此后未必再有 styledata 补触发；加 idle 作兜底（该函数幂等、无 setData，重复调用安全）。
    map.on("styledata", reconcile);
    map.on("idle", reconcile);

    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const ms = useMapStore.getState();
      if (ms.measureMode !== "off" || ms.queryMode !== "off") return;
      // 预警区多边形之下常叠着别的可点击要素，命中更具体的要素时让位。
      if (hasForegroundFeatureAt(map, e.point)) return;
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      const sev = SEV_ZH[p.severity] || p.severity || "—";
      const exp = p.expires ? new Date(p.expires).toLocaleString("zh-CN", { hour12: false }) : "—";
      showSharedPopup(map, e.lngLat,
        `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.event ?? "天气预警")}</div>` +
          row("烈度", sev) +
          (p.headline ? `<div style="font-size:11px;color:var(--text-2);line-height:1.5;margin:4px 0">${esc(p.headline)}</div>` : "") +
          row("区域", (p.areaDesc ?? "").slice(0, 80)) +
          row("到期", exp) +
          `<div style="font-size:9px;color:var(--text-3);margin-top:6px">美国 NWS · 官方</div></div>`,
        POPUP_OWNER, { offset: 8, maxWidth: "300px" });
    };
    map.on("click", WXALERT_FILL, onClick);

    return () => {
      map.off("styledata", reconcile); map.off("idle", reconcile);
      map.off("click", WXALERT_FILL, onClick);
      closeSharedPopup(POPUP_OWNER);
      for (const id of [LINE, WXALERT_FILL]) { try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* */ } }
      try { if (map.getSource(SRC)) map.removeSource(SRC); } catch { /* */ }
    };
  }, [map, reconcile]);

  useEffect(() => { reconcile(); }, [on, reconcile]);

  return null;
}
