/**
 * 全球机场图层（OurAirports，约 7 万座）—— 分级懒加载 + 按缩放渐进显示：
 *  - major(大/中型, ~5千座, ~1.3MB)：启用即加载
 *      · 大型机场(rank4)  z2 起   · 中型机场(rank3) z5 起
 *  - full(全量, ~19MB)：仅缩放 ≥ z7 时加载
 *      · 小型机场(rank2)  z7 起   · 直升机/水上(rank≤1) z9 起
 *  - 名称/IATA 标注（碰撞避让，大型优先）
 *  - 放大后叠加跑道/滑行道/机坪（MapTiler aeroway 矢量瓦片）
 *  - 点击 → 右侧详情面板（含跑道明细）
 * 稳定订阅 + 幂等协调，避免刷新死循环。
 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useReconcile } from "../../hooks/useReconcile";
import { activeMaptilerKey } from "../../utils/maptilerKeys";
import { styleReady } from "../../utils/styleReady";

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

const SRC_MAJOR = "ggip-ap-src-major";
const SRC_FULL = "ggip-ap-src-full";
// 按等级分层（便于按缩放逐级显示 + 点击命中）
const AP_LARGE = "ggip-ap-large";   // rank4 大型(major源)
const AP_MED = "ggip-ap-med";       // rank3 中型(major源)
const AP_SMALL = "ggip-ap-small";   // rank2 小型(full源)
const AP_HELI = "ggip-ap-heli";     // rank≤1 直升机/水上(full源)
const AP_LABEL = "ggip-ap-label";       // major 标注
const AP_LABEL_MIN = "ggip-ap-label-min"; // minor 标注
// 供 MapInteractions 引用的全部机场点图层
export const AP_LAYERS = [AP_LARGE, AP_MED, AP_SMALL, AP_HELI];
const FULL_ZOOM = 7;                     // 达到此缩放才加载全量

const AERO_SRC = "ggip-aero-src";
const AERO_APRON = "ggip-aero-apron";
const AERO_RUNWAY = "ggip-aero-runway";
const AERO_TAXI = "ggip-aero-taxi";
const AERO_REF = "ggip-aero-ref";

const ALL_LAYERS = [AP_LABEL, AP_LABEL_MIN, AP_LARGE, AP_MED, AP_SMALL, AP_HELI,
  AERO_REF, AERO_RUNWAY, AERO_TAXI, AERO_APRON];

function firstSymbolId(map: maplibregl.Map): string | undefined {
  try { for (const l of map.getStyle().layers ?? []) if (l.type === "symbol") return l.id; }
  catch { /* */ }
  return undefined;
}

/** 找现存的 maptiler v3 矢量源（主底图 maptiler_planet 就用它），供 aero 图层复用。 */
function maptilerV3SourceId(map: maplibregl.Map): string | null {
  try {
    for (const [id, s] of Object.entries(map.getStyle().sources ?? {})) {
      const u = (s as any)?.url as string | undefined;
      if ((s as any)?.type === "vector" && u && u.includes("/tiles/v3/tiles.json")) return id;
    }
  } catch { /* 样式未就绪 */ }
  return null;
}

export default function AirportsLayer() {
  const map = useMap();
  const on = useMapStore((s) => s.activeLayerIds.has("infrastructure-airports"));
  const onRef = useRef(on); onRef.current = on;

  const reconcile = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const want = onRef.current;
    const before = firstSymbolId(map);

    // ── major(大/中型) ──
    if (want && !map.getLayer(AP_LARGE)) {
      try {
        if (!map.getSource(SRC_MAJOR))
          map.addSource(SRC_MAJOR, { type: "geojson", data: `${API}/places/airports?tier=major` });
        // 大型机场：z2 起（最小缩放只显示这些重要机场）
        map.addLayer({
          id: AP_LARGE, type: "circle", source: SRC_MAJOR, minzoom: 2,
          filter: [">=", ["get", "rank"], 4],
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 2.8, 9, 6, 14, 9],
            "circle-color": "#5ab0e0", "circle-opacity": 0.65,
            "circle-stroke-color": "#bfe6ff", "circle-stroke-width": 1.4,
          },
        } as any, before);
        // 中型机场：z5 起
        map.addLayer({
          id: AP_MED, type: "circle", source: SRC_MAJOR, minzoom: 5,
          filter: ["==", ["get", "rank"], 3],
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, 2.4, 9, 4.2, 14, 7],
            "circle-color": "#4f9ec8", "circle-opacity": 0.55,
            "circle-stroke-color": "#bfe6ff", "circle-stroke-width": 1.1,
          },
        } as any, before);
        map.addLayer({
          id: AP_LABEL, type: "symbol", source: SRC_MAJOR, minzoom: 5,
          layout: {
            "text-field": ["coalesce", ["get", "iata"], ["get", "ident"]],
            "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"],
            "text-size": ["interpolate", ["linear"], ["zoom"], 5, 9, 12, 12],
            "text-offset": [0, 1.0], "text-anchor": "top",
            "text-allow-overlap": false, "text-optional": true,
            "symbol-sort-key": ["-", 0, ["get", "rank"]],
          },
          paint: { "text-color": "#cfe6f5", "text-halo-color": "#0a0f14", "text-halo-width": 1.4 },
        } as any);
      } catch { /* */ }
    } else if (!want && map.getLayer(AP_LARGE)) {
      for (const id of [AP_LABEL, AP_MED, AP_LARGE]) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(SRC_MAJOR)) map.removeSource(SRC_MAJOR);
    }

    // ── full(全量小型)：仅 z≥7 加载 ──
    const wantFull = want && map.getZoom() >= FULL_ZOOM;
    if (wantFull && !map.getLayer(AP_SMALL)) {
      try {
        if (!map.getSource(SRC_FULL))
          map.addSource(SRC_FULL, { type: "geojson", data: `${API}/places/airports?tier=full` });
        // 小型机场：z7 起
        map.addLayer({
          id: AP_SMALL, type: "circle", source: SRC_FULL, minzoom: 7,
          filter: ["==", ["get", "rank"], 2],
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 7, 1.8, 13, 3.6],
            "circle-color": "#76c08a", "circle-opacity": 0.5,
            "circle-stroke-color": "#dfeef8", "circle-stroke-width": 0.8,
          },
        } as any, before);
        // 直升机/水上机场：z9 起（最后才出现）
        map.addLayer({
          id: AP_HELI, type: "circle", source: SRC_FULL, minzoom: 9,
          filter: ["<=", ["get", "rank"], 1],
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 9, 1.8, 13, 3.2],
            "circle-color": "#9aa0a8", "circle-opacity": 0.5,
            "circle-stroke-color": "#dfeef8", "circle-stroke-width": 0.7,
          },
        } as any, before);
        map.addLayer({
          id: AP_LABEL_MIN, type: "symbol", source: SRC_FULL, minzoom: 10,
          filter: ["<=", ["get", "rank"], 2],
          layout: {
            "text-field": ["coalesce", ["get", "iata"], ["get", "ident"]],
            "text-font": ["Open Sans Regular", "Arial Unicode MS Regular"],
            "text-size": 10, "text-offset": [0, 0.9], "text-anchor": "top",
            "text-allow-overlap": false, "text-optional": true,
          },
          paint: { "text-color": "#aac4d4", "text-halo-color": "#0a0f14", "text-halo-width": 1.2 },
        } as any);
      } catch { /* */ }
    } else if (!wantFull && map.getLayer(AP_SMALL)) {
      for (const id of [AP_LABEL_MIN, AP_HELI, AP_SMALL]) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(SRC_FULL)) map.removeSource(SRC_FULL);
    }

    // ── 跑道/滑行道/机坪（MapTiler aeroway 矢量，需密钥, z11+；纯装饰性细节，
    // 无密钥或密钥失效时静默不显示，不影响机场点位这个核心图层）──
    const aeroKey = activeMaptilerKey();
    const wantAero = want && !!aeroKey;
    if (wantAero && !map.getLayer(AERO_RUNWAY)) {
      try {
        // 复用主底图的 maptiler v3 矢量源（同一份 tiles.json）。2026-11-09 实测发现
        // 单独 addSource 会让整份星球瓦片在每个新视口被下载+解析两遍（矢量源缓存按源隔离）
        const reuseId = maptilerV3SourceId(map);
        const srcId = reuseId ?? AERO_SRC;
        if (!reuseId && !map.getSource(AERO_SRC))
          map.addSource(AERO_SRC, { type: "vector", url: `https://api.maptiler.com/tiles/v3/tiles.json?key=${aeroKey}` });
        map.addLayer({
          id: AERO_APRON, type: "fill", source: srcId, "source-layer": "aeroway", minzoom: 11,
          filter: ["in", ["get", "class"], ["literal", ["apron", "helipad"]]],
          paint: { "fill-color": "#3a4452", "fill-opacity": 0.35 },
        } as any, before);
        map.addLayer({
          id: AERO_TAXI, type: "line", source: srcId, "source-layer": "aeroway", minzoom: 12,
          filter: ["==", ["get", "class"], "taxiway"],
          paint: { "line-color": "#6a7686", "line-opacity": 0.7,
            "line-width": ["interpolate", ["linear"], ["zoom"], 12, 0.6, 16, 3] },
        } as any, before);
        map.addLayer({
          id: AERO_RUNWAY, type: "line", source: srcId, "source-layer": "aeroway", minzoom: 11,
          filter: ["==", ["get", "class"], "runway"],
          paint: { "line-color": "#c8d4e0", "line-opacity": 0.85,
            "line-width": ["interpolate", ["linear"], ["zoom"], 11, 1.4, 16, 9] },
        } as any, before);
        map.addLayer({
          id: AERO_REF, type: "symbol", source: srcId, "source-layer": "aeroway", minzoom: 13,
          filter: ["==", ["get", "class"], "runway"],
          layout: {
            "symbol-placement": "line", "text-field": ["get", "ref"],
            "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"], "text-size": 10,
          },
          paint: { "text-color": "#e8f0f8", "text-halo-color": "#10161e", "text-halo-width": 1.2 },
        } as any);
      } catch { /* */ }
    } else if (!wantAero && map.getLayer(AERO_RUNWAY)) {
      for (const id of [AERO_REF, AERO_RUNWAY, AERO_TAXI, AERO_APRON]) if (map.getLayer(id)) map.removeLayer(id);
      // 只删自己新建的源；复用的主底图源绝不能动
      if (map.getSource(AERO_SRC)) map.removeSource(AERO_SRC);
    }
  }, [map]);

  useReconcile(map, reconcile);

  useEffect(() => {
    if (!map) return;
    map.on("zoomend", reconcile);   // 越过 z7 阈值时加载/卸载全量（与 map 生命周期事件无关，调度器不管这个）
    return () => {
      map.off("zoomend", reconcile);
      for (const id of ALL_LAYERS) { try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* */ } }
      for (const id of [SRC_MAJOR, SRC_FULL, AERO_SRC]) {
        try { if (map.getSource(id)) map.removeSource(id); } catch { /* */ }
      }
    };
  }, [map, reconcile]);

  useEffect(() => { reconcile(); }, [on, reconcile]);

  return null;
}
