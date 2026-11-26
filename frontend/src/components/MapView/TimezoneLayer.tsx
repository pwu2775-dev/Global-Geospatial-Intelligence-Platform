/**
 * 时区区划图层（grid-timezones，归入"坐标参考系"分组，与经纬网/UTM/MGRS 并列）：
 *  - 全球 406 个 IANA 时区边界（面填色按当前 UTC 偏移量分色 + 细描边），数据来自
 *    dejurin/simplified-timezone-boundaries（基于 timezone-boundary-builder 简化，MIT）。
 *  - 国际日期变更线：人工整理的近似路径（白令海峡绕开楚科奇半岛、阿留申群岛绕开
 *    阿拉斯加西端、赤道附近大幅东偏绕开基里巴斯全境），不是权威法律边界，仅供参考。
 * 稳定订阅 + 幂等协调；面填色是纯参考底衬，不拦截点击，边界线可点击查看时区名。
 */

import { useCallback, useEffect } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useReconcile } from "../../hooks/useReconcile";
import { esc } from "../../utils/html";
import { showSharedPopup } from "../../utils/sharedPopup";
import { styleReady } from "../../utils/styleReady";
import { textOf, fill } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_MAP_SMALL } from "../../i18n/catalogs/p6aMapSmall";

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

const TZ_SRC = "ggip-tzones-src", TZ_FILL = "ggip-tzones-fill", TZ_LINE = "ggip-tzones-line";
const DL_SRC = "ggip-dateline-src", DL_LINE = "ggip-dateline-line";
const ALL = [TZ_FILL, TZ_LINE, DL_LINE];

const tx = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6A_MAP_SMALL[id], "p6aMapSmall", id);
  return v ? fill(s, v) : s;
};

// 国际日期变更线：每段坐标全部落在 ±180° 的同一侧，靠"180"与"-180"端点相接
// （二者是同一条经线，拼接处几何上无缝），避免单个 LineString 内部跨越反向经线
// 导致 MapLibre 画出一条横贯全图的错误直线。
const DATE_LINE: GeoJSON.Feature[] = [
  [[180, 90], [180, 71.5]],
  [[-180, 71.5], [-169, 71.5], [-169, 65.5], [-180, 65.5]],   // 楚科奇半岛(俄)
  [[180, 65.5], [180, 51.5]],
  [[180, 51.5], [172, 51.5], [172, 47], [180, 47]],           // 阿留申群岛(美)
  [[180, 47], [180, -10]],
  [[-180, -10], [-150, -10], [-150, -53.5], [-180, -53.5]],   // 基里巴斯
  [[180, -53.5], [180, -90]],
].map((coords) => ({ type: "Feature", geometry: { type: "LineString", coordinates: coords }, properties: {} }));

function firstSymbolId(map: maplibregl.Map): string | undefined {
  try { for (const l of map.getStyle().layers ?? []) if (l.type === "symbol") return l.id; }
  catch { /* */ }
  return undefined;
}

export default function TimezoneLayer() {
  const map = useMap();
  const on = useMapStore((s) => s.activeLayerIds.has("grid-timezones"));

  const reconcile = useCallback(() => {
    if (!map || !styleReady(map)) return;
    if (on && !map.getLayer(TZ_LINE)) {
      try {
        if (!map.getSource(TZ_SRC)) map.addSource(TZ_SRC, { type: "geojson", data: `${API}/osint/timezones` });
        const before = firstSymbolId(map);
        map.addLayer({
          id: TZ_FILL, type: "fill", source: TZ_SRC,
          paint: {
            "fill-color": ["interpolate", ["linear"], ["coalesce", ["to-number", ["get", "utc_offset_seconds"]], 0],
              -43200, "#7a2ce0",   // UTC-12
              -21600, "#2c6ce0",   // UTC-6
              0, "#2ce0c8",        // UTC+0
              21600, "#e0d02c",    // UTC+6
              43200, "#e0662c",    // UTC+12
              50400, "#e02c6c",    // UTC+14
            ],
            "fill-opacity": 0.42,
          },
        } as any, before);
        map.addLayer({
          id: TZ_LINE, type: "line", source: TZ_SRC,
          paint: { "line-color": "#ffffff", "line-width": 0.8, "line-opacity": 0.55 },
        } as any, before);

        if (!map.getSource(DL_SRC))
          map.addSource(DL_SRC, { type: "geojson", data: { type: "FeatureCollection", features: DATE_LINE } });
        map.addLayer({
          id: DL_LINE, type: "line", source: DL_SRC,
          layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": "#ffd60a", "line-width": 2, "line-dasharray": [3, 2], "line-opacity": 0.9 },
        } as any, before);
      } catch { /* */ }
    } else if (!on && map.getLayer(TZ_LINE)) {
      for (const id of ALL) { try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* */ } }
      for (const id of [TZ_SRC, DL_SRC]) { try { if (map.getSource(id)) map.removeSource(id); } catch { /* */ } }
    }
  }, [map, on]);

  useReconcile(map, reconcile);

  useEffect(() => {
    if (!map) return;
    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0];
      const tzid = f?.properties?.tzid;
      if (!tzid) return;
      const offsetS = Number(f?.properties?.utc_offset_seconds);
      const offsetTxt = Number.isFinite(offsetS)
        ? `UTC${offsetS >= 0 ? "+" : "-"}${Math.floor(Math.abs(offsetS) / 3600)}${Math.abs(offsetS) % 3600 ? ":" + String(Math.floor((Math.abs(offsetS) % 3600) / 60)).padStart(2, "0") : ""}`
        : "—";
      showSharedPopup(map, e.lngLat, `<div class="ggip-popup-inner"><div class="popup-title">${esc(tzid)}</div><div class="row"><span class="label">${tx("timezoneCurrentOffset")}</span><span class="val">${esc(offsetTxt)}</span></div></div>`,
        "feature:grid-timezones", { offset: 8, maxWidth: "220px" });
    };
    map.on("click", TZ_FILL, onClick);
    return () => { map.off("click", TZ_FILL, onClick); };
  }, [map]);

  useEffect(() => {
    if (!map) return;
    return () => {
      for (const id of ALL) { try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* */ } }
      for (const id of [TZ_SRC, DL_SRC]) { try { if (map.getSource(id)) map.removeSource(id); } catch { /* */ } }
    };
  }, [map]);

  useEffect(() => { reconcile(); }, [on, reconcile]);

  return null;
}
