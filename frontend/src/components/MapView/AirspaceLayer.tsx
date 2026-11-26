/**
 * 全球航空空域区划图层 —— FIR/UIR 飞行情报区边界
 * 数据：VATSpy Data Project（后端 /osint/airspace 代理缓存，约 1038 个区）。
 *  - 边界线 + 极淡填充(便于辨识范围) + FIR 代码标注(label_lon/label_lat)
 *  - 点击 → 弹窗显示 FIR 代码 / 区域 / 所属分区 / 是否海洋区
 * 稳定订阅 + 幂等协调。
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
import { textOf, fill } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_MAP_LAYERS } from "../../i18n/catalogs/p6aMapLayers";

const tx = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6A_MAP_LAYERS[id], "p6aMapLayers", id);
  return v ? fill(s, v) : s;
};

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

const SRC = "ggip-airspace-src";
const FILL = "ggip-airspace-fill";
const LINE = "ggip-airspace-line";
const LABEL = "ggip-airspace-label";
const ALL = [LABEL, LINE, FILL];
const POPUP_OWNER = "airspace";

function firstSymbolId(map: maplibregl.Map): string | undefined {
  try { for (const l of map.getStyle().layers ?? []) if (l.type === "symbol") return l.id; }
  catch { /* */ }
  return undefined;
}

export default function AirspaceLayer() {
  const map = useMap();
  const on = useMapStore((s) => s.activeLayerIds.has("infrastructure-airspace"));
  const onRef = useRef(on); onRef.current = on;

  const reconcile = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const want = onRef.current;
    const has = !!map.getLayer(LINE);

    if (want && !has) {
      try {
        if (!map.getSource(SRC))
          map.addSource(SRC, { type: "geojson", data: `${API}/osint/airspace` });
        const before = firstSymbolId(map);
        map.addLayer({
          id: FILL, type: "fill", source: SRC,
          paint: {
            "fill-color": ["case", ["==", ["get", "oceanic"], "1"], "#1f7a8c", "#3a6ea5"],
            "fill-opacity": 0.05,
          },
        } as any, before);
        map.addLayer({
          id: LINE, type: "line", source: SRC,
          paint: {
            "line-color": ["case", ["==", ["get", "oceanic"], "1"], "#5fd0e0", "#7fb0e0"],
            "line-width": ["interpolate", ["linear"], ["zoom"], 2, 0.5, 6, 1.2, 10, 2],
            "line-opacity": 0.6,
          },
        } as any, before);
        map.addLayer({
          id: LABEL, type: "symbol", source: SRC, minzoom: 3,
          layout: {
            "text-field": ["get", "id"],
            "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"],
            "text-size": ["interpolate", ["linear"], ["zoom"], 3, 9, 8, 13],
            "text-allow-overlap": false, "text-optional": true,
            // VATSpy 提供 label_lon/label_lat，但 symbol 取几何质心即可；此处用属性微调不便，保持质心
          },
          paint: {
            "text-color": "#cfe6f5", "text-halo-color": "#0a0f14", "text-halo-width": 1.3,
            "text-opacity": 0.85,
          },
        } as any);
      } catch (e) { console.error("[AirspaceLayer]", e); }
    } else if (!want && has) {
      for (const id of ALL) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(SRC)) map.removeSource(SRC);
    }
  }, [map]);

  useReconcile(map, reconcile);

  useEffect(() => {
    if (!map) return;
    // reconcile() 首次调用与 styledata/idle 兜底已交给 useReconcile()（见下方）统一处理

    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      // FIR 面覆盖几乎全部陆地/海域，其下几乎必然叠着别的可点击要素——
      // 命中更具体的要素时整个让位，不弹自己的窗（否则会与该要素的弹窗同屏重叠）。
      if (hasForegroundFeatureAt(map, e.point)) return;
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      showSharedPopup(map, e.lngLat,
        `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.id, "")}${tx("airspaceTitleSuffix")}</div>` +
          row(tx("airspaceRowRegion"), p.region) +
          row(tx("airspaceRowDivision"), p.division) +
          row(tx("airspaceRowType"), p.oceanic === "1" ? tx("airspaceOceanic") : tx("airspaceContinental")) + `</div>`,
        POPUP_OWNER, { offset: 6, maxWidth: "240px" });
    };
    map.on("click", FILL, onClick);

    return () => {
      map.off("click", FILL, onClick);
      closeSharedPopup(POPUP_OWNER);
      for (const id of ALL) { try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* */ } }
      try { if (map.getSource(SRC)) map.removeSource(SRC); } catch { /* */ }
    };
  }, [map, reconcile]);

  useEffect(() => { reconcile(); }, [on, reconcile]);

  return null;
}
