/**
 * 全球地质图叠加层（geology-macrostrat）—— Macrostrat 全球地质矢量瓦片。
 *
 * 瓦片：https://tiles.macrostrat.org/v2/carto/{z}/{x}/{y}（MVT，无扩展名，
 * compilation 可选 carto/maps）。source-layer 固定 "units"，要素自带
 * color（Macrostrat 标准地质配色）/best_age_top/best_age_bottom/lith_class1-3。
 *
 * 刻意只做视觉叠加：面覆盖全部陆地，若注册点击/INTERACTIVE 会让「空白点击 →
 * 位置检查器」在陆地上失效；点位的分层地层信息由右栏 地形/地质 的地层柱提供
 * （/weather/location-detail 的 terrain.units）。maxzoom 12 之后由 MapLibre
 * 自动过缩放。上游失败 → MapDiagnostics 标红。
 */

import { useCallback, useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";

const GEO_SRC = "geology-macrostrat-src";
const GEO_FILL = "geology-macrostrat-fill";
const GEO_LINE = "geology-macrostrat-line";
const ALL = [GEO_FILL, GEO_LINE];

function firstSymbolId(map: maplibregl.Map): string | undefined {
  try { for (const l of map.getStyle().layers ?? []) if (l.type === "symbol") return l.id; }
  catch { /* */ }
  return undefined;
}

export default function GeologyLayer() {
  const map = useMap();
  const on = useMapStore((s) => s.activeLayerIds.has("geology-macrostrat"));
  const onRef = useRef(on); onRef.current = on;

  const reconcile = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const want = onRef.current;
    const has = !!map.getLayer(GEO_FILL);

    if (want && !has) {
      try {
        if (!map.getSource(GEO_SRC))
          map.addSource(GEO_SRC, {
            type: "vector",
            tiles: ["https://tiles.macrostrat.org/v2/carto/{z}/{x}/{y}"],
            minzoom: 0,
            maxzoom: 12,     // 更深缩放由 MapLibre 过缩放
            attribution: "Macrostrat (CC-BY)",
          });
        const before = firstSymbolId(map);   // 压在地名标注之下
        map.addLayer({
          id: GEO_FILL, type: "fill", source: GEO_SRC,
          "source-layer": "units",
          paint: {
            "fill-color": ["coalesce", ["get", "color"], "#7a8494"],
            "fill-opacity": 0.42,
          },
        }, before);
        map.addLayer({
          id: GEO_LINE, type: "line", source: GEO_SRC,
          "source-layer": "units",
          paint: { "line-color": "#4a5568", "line-width": 0.4, "line-opacity": 0.5 },
        }, before);
      } catch (e) {
        console.error("[GeologyLayer] addLayer failed:", e);
      }
    } else if (!want && has) {
      for (const id of ALL) { try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* */ } }
      try { if (map.getSource(GEO_SRC)) map.removeSource(GEO_SRC); } catch { /* */ }
    }
  }, [map]);

  useReconcile(map, reconcile);
  useEffect(() => { reconcile(); }, [on, reconcile]);

  useEffect(() => {
    if (!map) return;
    return () => {
      for (const id of ALL) { try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* */ } }
      try { if (map.getSource(GEO_SRC)) map.removeSource(GEO_SRC); } catch { /* */ }
    };
  }, [map]);

  return null;
}
