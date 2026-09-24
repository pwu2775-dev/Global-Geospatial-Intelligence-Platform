/**
 * 通视/视域分析（Viewshed）结果渲染——纯展示层，不发起任何请求，只读
 * analysisStore.viewshedResult（由 AnalysisPanel 的"运行分析"按钮触发获取）。
 * 只画"可见"的采样点：这不是一个封闭轮廓，而是逐点判定结果的如实呈现——
 * 翻过近处山脊后更远处重新可见的地形也会单独标出来，不强行拟合成一块整形。
 */

import { useCallback, useEffect } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useAnalysisStore } from "../../store/analysisStore";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";

const SRC = "ggip-viewshed";
const L_PT = "ggip-viewshed-pt";
const OBS_SRC = "ggip-viewshed-observer";
const OBS_PT = "ggip-viewshed-observer-pt";
const EMPTY_FC: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

export default function ViewshedLayer() {
  const map = useMap();
  const enabled = useAnalysisStore((s) => s.viewshedEnabled);
  const result = useAnalysisStore((s) => s.viewshedResult);

  const remove = useCallback(() => {
    if (!map) return;
    if (map.getLayer(L_PT)) map.removeLayer(L_PT);
    if (map.getSource(SRC)) map.removeSource(SRC);
    if (map.getLayer(OBS_PT)) map.removeLayer(OBS_PT);
    if (map.getSource(OBS_SRC)) map.removeSource(OBS_SRC);
  }, [map]);

  const reconcile = useCallback(() => {
    if (!map) return;
    if (!enabled) { remove(); return; }
    if (!styleReady(map)) return;
    if (!map.getSource(SRC)) {
      map.addSource(SRC, { type: "geojson", data: EMPTY_FC });
      map.addLayer({
        id: L_PT, type: "circle", source: SRC,
        filter: ["==", ["get", "visible"], true],
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 8, 2, 14, 5],
          "circle-color": "#44ff88", "circle-opacity": 0.55,
        },
      });
    }
    if (!map.getSource(OBS_SRC)) {
      map.addSource(OBS_SRC, { type: "geojson", data: EMPTY_FC });
      map.addLayer({
        id: OBS_PT, type: "circle", source: OBS_SRC,
        paint: {
          "circle-radius": 7, "circle-color": "#ffd60a", "circle-opacity": 0.9,
          "circle-stroke-color": "#4a3c00", "circle-stroke-width": 1.5,
        },
      });
    }
  }, [map, enabled, remove]);

  useReconcile(map, reconcile);

  useEffect(() => {
    if (!map || !enabled) return;
    const src = map.getSource(SRC) as maplibregl.GeoJSONSource | undefined;
    const obsSrc = map.getSource(OBS_SRC) as maplibregl.GeoJSONSource | undefined;
    if (!result) { src?.setData(EMPTY_FC); obsSrc?.setData(EMPTY_FC); return; }
    src?.setData({ type: "FeatureCollection", features: result.features });
    obsSrc?.setData({
      type: "FeatureCollection",
      features: [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [result.meta.observer.lon, result.meta.observer.lat] } }],
    });
  }, [map, enabled, result]);

  useEffect(() => {
    if (!enabled) remove();
  }, [enabled, remove]);

  return null;
}
