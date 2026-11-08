/** Vantor 事件或下钻后的采集足迹：分析面板提供数据，本组件只负责 MapLibre 生命周期。 */

import { useCallback, useEffect, useRef } from "react";
import type maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useReconcile } from "../../hooks/useReconcile";
import { useMapStore } from "../../store/mapStore";
import { useVantorStore } from "../../store/vantorStore";
import { bboxToPolygon } from "../../utils/vantorGeometry";
import { styleReady } from "../../utils/styleReady";
import { setPaintIfChanged, syncGeoJSONData } from "../../utils/mapSourceSync";

const SRC = "ggip-vantor-events";
const FILL = "ggip-vantor-events-fill";
// 注意：不能复用 "osint-vantor-events"（那是 activeLayerIds/LAYER_ZH/图例用的逻辑
// 图层 id，全项目约定它不是真实 MapLibre 图层 id——同 Sentinel2SceneLayer/
// Cbers4aSceneLayer 里 ggip-*-line 的命名方式保持一致，避免和逻辑 id 撞名）。
const LINE = "ggip-vantor-events-line";
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

export default function VantorEventLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has("osint-vantor-events"));
  const events = useVantorStore((s) => s.events);
  const selectedEventId = useVantorStore((s) => s.selectedEventId);
  const acquisitions = useVantorStore((s) => s.acquisitions);
  const dataRef = useRef({ active, selected: false, data: EMPTY as GeoJSON.FeatureCollection });
  dataRef.current = {
    active,
    selected: selectedEventId !== null,
    data: {
      type: "FeatureCollection",
      features: selectedEventId === null
        ? events.map((event) => ({ type: "Feature" as const, geometry: bboxToPolygon(event.bbox), properties: { id: event.id, title: event.title } }))
        : acquisitions.map((acquisition) => ({ type: "Feature" as const, geometry: bboxToPolygon(acquisition.bbox), properties: { id: acquisition.id, captured_at: acquisition.captured_at, gsd_m: acquisition.gsd_m ?? "—" } })),
    },
  };

  const reconcile = useCallback(() => {
    if (!map || !styleReady(map)) return;
    if (!dataRef.current.active) {
      for (const id of [LINE, FILL]) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(SRC)) map.removeSource(SRC);
      return;
    }
    const selected = dataRef.current.selected;
    if (!map.getSource(SRC)) map.addSource(SRC, { type: "geojson", data: dataRef.current.data });
    if (!map.getLayer(FILL)) map.addLayer({ id: FILL, type: "fill", source: SRC,
      paint: { "fill-color": "#ff9a3c", "fill-opacity": selected ? 0.1 : 0.025 } } as any);
    if (!map.getLayer(LINE)) map.addLayer({ id: LINE, type: "line", source: SRC,
      paint: selected
        ? { "line-color": "#ff9a3c", "line-width": 1.6, "line-opacity": 0.95 }
        : { "line-color": "#e8a355", "line-width": 1.2, "line-dasharray": [3, 2], "line-opacity": 0.6 } } as any);
    // reconcile 每次 idle 都会跑：这里必须幂等（同数据不重推、样式未变不重设），
    // 否则 setData/setPaintProperty 会触发 styledata → 再跑一轮，形成自激循环。
    syncGeoJSONData(map.getSource(SRC) as maplibregl.GeoJSONSource | undefined, dataRef.current.data);
    setPaintIfChanged(map, FILL, "fill-opacity", selected ? 0.1 : 0.025);
    setPaintIfChanged(map, LINE, "line-color", selected ? "#ff9a3c" : "#e8a355");
    setPaintIfChanged(map, LINE, "line-width", selected ? 1.6 : 1.2);
    setPaintIfChanged(map, LINE, "line-opacity", selected ? 0.95 : 0.6);
    setPaintIfChanged(map, LINE, "line-dasharray", selected ? [1, 0] : [3, 2]);
  }, [map]);

  useReconcile(map, reconcile);
  useEffect(() => { reconcile(); }, [reconcile, active, events, selectedEventId, acquisitions]);
  useEffect(() => () => {
    if (!map) return;
    for (const id of [LINE, FILL]) { try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* style reset */ } }
    try { if (map.getSource(SRC)) map.removeSource(SRC); } catch { /* style reset */ }
  }, [map]);
  return null;
}
