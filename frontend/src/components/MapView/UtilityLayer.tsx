/**
 * 供水供电异常推演图层——两个职责：
 * 1. 框选取范围：drawMode 开启时按住左键拖拽画矩形，松开落为分析 bbox
 *    （拖拽期间禁用 dragPan，与区域导出/影像拼接工具同一取舍）；
 * 2. 结果展示：只读 utilityStore.result。分析范围框、电力线/管线廊道、
 *    供给侧（橙=电力/蓝=供水）、需求侧按影响等级着色（红=严重）。
 */

import { useCallback, useEffect } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useUtilityStore, type UtilityBbox } from "../../store/utilityStore";
import { useReconcile } from "../../hooks/useReconcile";

const SRC = "ggip-utility";
const L_AREA = "ggip-utility-area";
const L_NET = "ggip-utility-net";
const L_SUPPLY = "ggip-utility-supply";
const L_DEMAND = "ggip-utility-demand";
const DRAW_SRC = "ggip-utility-draw";
const L_DRAW = "ggip-utility-draw-fill";
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

const UTILITY_COLOR = ["match", ["get", "utility"], "power", "#ffb84d", "water", "#4dc3ff", "rail", "#7ce38b", "#9aa4ae"] as maplibregl.ExpressionSpecification;

function rectToBbox(a: { lat: number; lng: number }, b: { lat: number; lng: number }): UtilityBbox {
  return {
    south: Math.min(a.lat, b.lat), west: Math.min(a.lng, b.lng),
    north: Math.max(a.lat, b.lat), east: Math.max(a.lng, b.lng),
  };
}

export default function UtilityLayer() {
  const map = useMap();
  const result = useUtilityStore((s) => s.result);
  const drawMode = useUtilityStore((s) => s.drawMode);
  const setBbox = useUtilityStore((s) => s.setBbox);

  const remove = useCallback(() => {
    if (!map) return;
    for (const id of [L_AREA, L_NET, L_SUPPLY, L_DEMAND]) {
      if (map.getLayer(id)) map.removeLayer(id);
    }
    if (map.getSource(SRC)) map.removeSource(SRC);
  }, [map]);

  const reconcile = useCallback(() => {
    if (!map) return;
    if (!result) { remove(); return; }
    try {
      if (!map.getSource(SRC)) {
        map.addSource(SRC, { type: "geojson", data: EMPTY });
        // 分析范围框（最底层）
        map.addLayer({
          id: L_AREA, type: "fill", source: SRC,
          filter: ["==", ["get", "effect"], "utility-area"],
          paint: { "fill-color": "#ffb84d", "fill-opacity": 0.06 },
        });
        map.addLayer({
          id: L_NET, type: "line", source: SRC,
          filter: ["==", ["get", "effect"], "utility-network"],
          paint: {
            "line-color": UTILITY_COLOR, "line-width": 1.2, "line-opacity": 0.75,
          },
        });
        map.addLayer({
          id: L_SUPPLY, type: "circle", source: SRC,
          filter: ["==", ["get", "effect"], "utility-supply"],
          paint: {
            "circle-color": UTILITY_COLOR,
            "circle-radius": 5,
            "circle-stroke-color": "#ffffff", "circle-stroke-width": 0.8, "circle-stroke-opacity": 0.6,
          },
        });
        map.addLayer({
          id: L_DEMAND, type: "circle", source: SRC,
          filter: ["==", ["get", "effect"], "utility-demand"],
          paint: {
            "circle-color": ["match", ["get", "impact_level"],
              3, "#ff453a", 2, "#ffb300", "#ffe08a"],
            "circle-radius": ["interpolate", ["linear"], ["zoom"],
              6, 3.5, 12, 6],
            "circle-stroke-color": "#1a1a1a", "circle-stroke-width": 0.8,
          },
        });
      }
    } catch { /* 样式尚未就绪：下次 reconcile 再试 */ }
  }, [map, result, remove]);

  useReconcile(map, reconcile);

  useEffect(() => {
    if (!map) return;
    if (!result) { remove(); return; }
    reconcile();
    const src = map.getSource(SRC) as maplibregl.GeoJSONSource | undefined;
    src?.setData(result);
  }, [map, result, reconcile, remove]);

  // ── 框选交互：拖拽画矩形，松开落为分析范围 ──────────────────────────────
  useEffect(() => {
    if (!map || !drawMode) return;
    const canvas = map.getCanvas();
    const prevCursor = canvas.style.cursor;
    canvas.style.cursor = "crosshair";
    map.dragPan.disable();

    let start: { lat: number; lng: number } | null = null;

    const ensureDrawLayers = () => {
      if (!map.getSource(DRAW_SRC)) {
        map.addSource(DRAW_SRC, { type: "geojson", data: EMPTY });
        map.addLayer({
          id: L_DRAW, type: "fill", source: DRAW_SRC,
          paint: { "fill-color": "#ffb84d", "fill-opacity": 0.14 },
        });
      }
    };

    const onDown = (e: maplibregl.MapMouseEvent) => {
      if (e.originalEvent.button !== 0) return;
      start = e.lngLat;
      e.preventDefault();
    };
    const onMove = (e: maplibregl.MapMouseEvent) => {
      if (!start) return;
      ensureDrawLayers();
      const b = rectToBbox(start, e.lngLat);
      const src = map.getSource(DRAW_SRC) as maplibregl.GeoJSONSource;
      src.setData({
        type: "FeatureCollection",
        features: [{
          type: "Feature", properties: {},
          geometry: { type: "Polygon", coordinates: [[
            [b.west, b.south], [b.east, b.south], [b.east, b.north],
            [b.west, b.north], [b.west, b.south],
          ]] },
        }],
      });
    };
    const onUp = (e: maplibregl.MapMouseEvent) => {
      if (!start) return;
      const b = rectToBbox(start, e.lngLat);
      start = null;
      // 过小的拖拽（误点）不生效，保持框选模式等用户重画
      if (b.north - b.south < 0.01 || b.east - b.west < 0.01) return;
      setBbox(b);
    };

    map.on("mousedown", onDown);
    map.on("mousemove", onMove);
    map.on("mouseup", onUp);
    return () => {
      map.off("mousedown", onDown);
      map.off("mousemove", onMove);
      map.off("mouseup", onUp);
      if (map.getLayer(L_DRAW)) map.removeLayer(L_DRAW);
      if (map.getSource(DRAW_SRC)) map.removeSource(DRAW_SRC);
      map.dragPan.enable();
      canvas.style.cursor = prevCursor;
    };
  }, [map, drawMode, setBbox]);

  useEffect(() => remove, [remove]);

  return null;
}
