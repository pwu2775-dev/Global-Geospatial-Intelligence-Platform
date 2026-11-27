/**
 * 争议海域声索线图层（南海九段线，中立参考）：
 * 默认关闭；虚线+琥珀色以区别于国界(admin-countries)的实线，标注声索方，
 * 提醒这是"主张线"而非公认边界。数据为纯静态（来自 OSM relation 3939323），
 * 后端 /osint/disputed-boundaries 不发起任何外部请求，不会降级。
 */

import { useCallback, useEffect, useRef } from "react";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";
import { overlayLabelExpression, useResolvedLabelLanguage } from "../../utils/mapLabelLanguage";

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

const SRC = "ggip-disputed-src";
const LINE = "ggip-disputed-line";
const LBL = "ggip-disputed-label";
const ALL = [LBL, LINE];

export default function DisputedBoundariesLayer() {
  const map = useMap();
  const on = useMapStore((s) => s.activeLayerIds.has("admin-disputed"));
  const labelLang = useResolvedLabelLanguage();
  const ref = useRef(labelLang); ref.current = labelLang;

  const reconcile = useCallback(() => {
    if (!map) return;
    if (on && !map.getLayer(LINE)) {
      try {
        if (!map.getSource(SRC)) map.addSource(SRC, { type: "geojson", data: `${API}/osint/disputed-boundaries` });
        map.addLayer({
          id: LINE, type: "line", source: SRC,
          paint: {
            "line-color": "#e0a94a",
            "line-width": ["interpolate", ["linear"], ["zoom"], 2, 1.2, 8, 2.4],
            "line-opacity": 0.85,
            "line-dasharray": [2, 1.5],
          },
        } as any);
        map.addLayer({
          id: LBL, type: "symbol", source: SRC, minzoom: 2,
          layout: {
            "symbol-placement": "line-center",
            "text-field": overlayLabelExpression(ref.current),
            "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"],
            "text-size": 11,
            "text-allow-overlap": false, "text-optional": true,
          },
          paint: { "text-color": "#e0a94a", "text-halo-color": "#0a0f14", "text-halo-width": 1.4, "text-opacity": 0.9 },
        } as any);
      } catch { /* 样式未就绪，下一次 reconcile 补挂 */ }
    } else if (!on && map.getLayer(LINE)) {
      for (const id of ALL) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(SRC)) map.removeSource(SRC);
    }
  }, [map, on]);

  useEffect(() => {
    if (!map || !styleReady(map) || !map.getLayer(LBL)) return;
    const expr = overlayLabelExpression(labelLang);
    try {
      const current = map.getLayoutProperty(LBL, "text-field");
      if (JSON.stringify(current) !== JSON.stringify(expr)) map.setLayoutProperty(LBL, "text-field", expr);
    } catch {}
  }, [labelLang, map, on]);

  useEffect(() => { reconcile(); }, [labelLang, reconcile]);

  useReconcile(map, reconcile);

  return null;
}
