/**
 * 冲突态势图层：
 *  - conflict-frontlines：乌克兰实时战线（DeepStateMap，占领区多边形，自带颜色语义）。实时。
 *  - conflict-zones：全球冲突/紧张区标记（公开 OSINT 汇编，静态/半静态）。
 *      · 按烈度着色(war/high/elevated)，点击弹窗明确标注"静态/半静态·资料截至月份"+来源链接。
 * 稳定订阅 + 幂等协调。
 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { esc, row, safeUrl } from "../../utils/html";
import { showSharedPopup, closeSharedPopup } from "../../utils/sharedPopup";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";
import { textOf, fill } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_MAP_LAYERS } from "../../i18n/catalogs/p6aMapLayers";

const tx = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6A_MAP_LAYERS[id], "p6aMapLayers", id);
  return v ? fill(s, v) : s;
};

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

// 战线（DeepStateMap）
const FL_SRC = "ggip-frontline-src";
const FL_FILL = "ggip-frontline-fill";
const FL_LINE = "ggip-frontline-line";
// 冲突区（静态/半静态）
const CZ_SRC = "ggip-conflict-src";
const CZ_GLOW = "ggip-conflict-glow";
const CZ_DOT = "ggip-conflict-dot";
const CZ_LABEL = "ggip-conflict-label";

// 供 MapInteractions 引用（抑制"点空白→天气"）。战线为大面积底衬，不纳入，保留其上点击取天气。
export const CONFLICT_PICK_LAYERS = [CZ_DOT];
const POPUP_OWNER = "conflict-zones";

const SEV_COLOR: any = ["match", ["get", "severity"],
  "war", "#e23b3b", "high", "#e0902e", "elevated", "#e0c92e", "#9aa0a8"];
const SEV_KEY: Record<string, string> = { war: "conflictSevWar", high: "conflictSevHigh", elevated: "conflictSevElevated" };

export default function ConflictLayer() {
  const map = useMap();
  const onFL = useMapStore((s) => s.activeLayerIds.has("conflict-frontlines"));
  const onCZ = useMapStore((s) => s.activeLayerIds.has("conflict-zones"));
  const ref = useRef({ onFL, onCZ });
  ref.current = { onFL, onCZ };
  const reconcile = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const { onFL: fl, onCZ: cz } = ref.current;

    // ── 乌克兰实时战线 ──
    if (fl && !map.getLayer(FL_FILL)) {
      try {
        if (!map.getSource(FL_SRC))
          map.addSource(FL_SRC, { type: "geojson", data: `${API}/osint/frontlines` });
        map.addLayer({
          id: FL_FILL, type: "fill", source: FL_SRC, minzoom: 2,
          filter: ["match", ["geometry-type"], ["Polygon", "MultiPolygon"], true, false],
          paint: { "fill-color": ["coalesce", ["get", "fill"], "#c0392b"], "fill-opacity": 0.28 },
        } as any);
        map.addLayer({
          id: FL_LINE, type: "line", source: FL_SRC, minzoom: 2,
          filter: ["match", ["geometry-type"], ["Polygon", "MultiPolygon"], true, false],
          paint: {
            "line-color": ["coalesce", ["get", "stroke"], "#e23b3b"],
            "line-width": ["interpolate", ["linear"], ["zoom"], 2, 0.6, 8, 1.6],
            "line-opacity": 0.85,
          },
        } as any);
      } catch { /* */ }
    } else if (!fl && map.getLayer(FL_FILL)) {
      for (const id of [FL_LINE, FL_FILL]) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(FL_SRC)) map.removeSource(FL_SRC);
    }

    // ── 全球冲突区（静态/半静态）──
    if (cz && !map.getLayer(CZ_DOT)) {
      try {
        if (!map.getSource(CZ_SRC))
          map.addSource(CZ_SRC, { type: "geojson", data: `${API}/osint/conflicts` });
        map.addLayer({
          id: CZ_GLOW, type: "circle", source: CZ_SRC,
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"],
              2, ["match", ["get", "severity"], "war", 14, "high", 11, 8],
              6, ["match", ["get", "severity"], "war", 26, "high", 20, 15]],
            "circle-color": SEV_COLOR, "circle-opacity": 0.16, "circle-blur": 0.8,
          },
        } as any);
        map.addLayer({
          id: CZ_DOT, type: "circle", source: CZ_SRC,
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"],
              2, ["match", ["get", "severity"], "war", 6, "high", 5, 4],
              6, ["match", ["get", "severity"], "war", 11, "high", 9, 7]],
            "circle-color": SEV_COLOR, "circle-opacity": 0.9,
            "circle-stroke-color": "#10090a", "circle-stroke-width": 1.2,
          },
        } as any);
        map.addLayer({
          id: CZ_LABEL, type: "symbol", source: CZ_SRC, minzoom: 3,
          layout: {
            "text-field": ["get", "name"],
            "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"],
            "text-size": ["interpolate", ["linear"], ["zoom"], 3, 10, 7, 13],
            "text-offset": [0, 1.1], "text-anchor": "top",
            "text-allow-overlap": false, "text-optional": true,
          },
          paint: { "text-color": "#f0d6d6", "text-halo-color": "#100707", "text-halo-width": 1.4 },
        } as any);
      } catch { /* */ }
    } else if (!cz && map.getLayer(CZ_DOT)) {
      for (const id of [CZ_LABEL, CZ_DOT, CZ_GLOW]) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(CZ_SRC)) map.removeSource(CZ_SRC);
    }
  }, [map]);

  useReconcile(map, reconcile);

  useEffect(() => {
    if (!map) return;
    // reconcile() 首次调用与 styledata/idle 兜底已交给 useReconcile()（见下方）统一处理

    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const ms = useMapStore.getState();
      if (ms.measureMode !== "off" || ms.queryMode !== "off") return;
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      const sev = SEV_KEY[p.severity] ? tx(SEV_KEY[p.severity]) : p.severity || "—";
      showSharedPopup(map, e.lngLat,
        `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name)}</div>` +
          row(tx("conflictRowSeverity"), sev) +
          `<div style="font-size:11px;color:var(--text-2);line-height:1.5;margin:4px 0">${esc(p.desc, "")}</div>` +
          `<div style="font-size:9px;color:#e0902e;border:1px solid #e0902e;padding:2px 5px;margin:4px 0;display:inline-block">${tx("conflictDataNote", { asOf: esc(p.as_of) })}</div>` +
          (p.source_url ? `<div style="font-size:9px;margin-top:4px"><a href="${safeUrl(p.source_url)}" target="_blank" rel="noopener noreferrer" style="color:var(--accent-hi)">${tx("conflictSourceLink")}</a></div>` : "") +
          `</div>`,
        POPUP_OWNER, { offset: 10, maxWidth: "280px" });
    };
    map.on("click", CZ_DOT, onClick);

    return () => {
      map.off("click", CZ_DOT, onClick);
      closeSharedPopup(POPUP_OWNER);
      for (const id of [FL_LINE, FL_FILL, CZ_LABEL, CZ_DOT, CZ_GLOW]) { try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* */ } }
      for (const id of [FL_SRC, CZ_SRC]) { try { if (map.getSource(id)) map.removeSource(id); } catch { /* */ } }
    };
  }, [map, reconcile]);

  useEffect(() => { reconcile(); }, [onFL, onCZ, reconcile]);

  return null;
}
