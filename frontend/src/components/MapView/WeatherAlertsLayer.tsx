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
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";
import { currentLanguage } from "../../i18n/store";
import { fill, textOf } from "../../i18n/catalog";
import { P6A_MAP_POPUPS } from "../../i18n/catalogs/p6aMapPopups";

const tr = (id: string, values?: Record<string, string | number>): string =>
  fill(textOf(currentLanguage(), P6A_MAP_POPUPS[id], "p6aMapPopups", id, id), values ?? {});

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

const SRC = "ggip-wxalert-src";
export const WXALERT_FILL = "ggip-wxalert-fill";
const LINE = "ggip-wxalert-line";
const POPUP_OWNER = "weather-alerts";

const SEV_COLOR: any = ["match", ["get", "severity"],
  "Extreme", "#b10026", "Severe", "#e0301e", "Moderate", "#e0902e", "Minor", "#e0c92e", "#8a909a"];
const SEV_ZH: Record<string, string> = {
  Extreme: "wxSevExtreme", Severe: "wxSevSevere", Moderate: "wxSevModerate", Minor: "wxSevMinor", Unknown: "wxSevUnknown",
};

export default function WeatherAlertsLayer() {
  const map = useMap();
  const on = useMapStore((s) => s.activeLayerIds.has("weather-alerts"));
  const onRef = useRef(on); onRef.current = on;

  const reconcile = useCallback(() => {
    if (!map || !styleReady(map)) return;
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

  useReconcile(map, reconcile);

  useEffect(() => {
    if (!map) return;
    // reconcile() 首次调用与 styledata/idle 兜底已交给 useReconcile()（见下方）统一处理

    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const ms = useMapStore.getState();
      if (ms.measureMode !== "off" || ms.queryMode !== "off") return;
      // 预警区多边形之下常叠着别的可点击要素，命中更具体的要素时让位。
      if (hasForegroundFeatureAt(map, e.point)) return;
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      const sevKey = SEV_ZH[p.severity];
      const sev = sevKey ? tr(sevKey) : p.severity || "—";
      const exp = p.expires ? new Date(p.expires).toLocaleString("zh-CN", { hour12: false }) : "—";
      showSharedPopup(map, e.lngLat,
        `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.event ?? tr("wxFallbackEvent"))}</div>` +
          row(tr("wxLabelSeverity"), sev) +
          (p.headline ? `<div style="font-size:11px;color:var(--text-2);line-height:1.5;margin:4px 0">${esc(p.headline)}</div>` : "") +
          row(tr("wxLabelArea"), (p.areaDesc ?? "").slice(0, 80)) +
          row(tr("wxLabelExpires"), exp) +
          `<div style="font-size:9px;color:var(--text-3);margin-top:6px">${tr("wxSource")}</div></div>`,
        POPUP_OWNER, { offset: 8, maxWidth: "300px" });
    };
    map.on("click", WXALERT_FILL, onClick);

    return () => {
      map.off("click", WXALERT_FILL, onClick);
      closeSharedPopup(POPUP_OWNER);
      for (const id of [LINE, WXALERT_FILL]) { try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* */ } }
      try { if (map.getSource(SRC)) map.removeSource(SRC); } catch { /* */ }
    };
  }, [map, reconcile]);

  useEffect(() => { reconcile(); }, [on, reconcile]);

  return null;
}
