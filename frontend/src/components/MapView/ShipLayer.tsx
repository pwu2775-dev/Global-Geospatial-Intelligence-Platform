import { useDisplayedShips } from "../../hooks/useDisplayedTargets";
/** 船舶 AIS 图层 — 用 MapLibre GeoJSON 源高效渲染，无 Emoji，SVG 三角船标。 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import type { ShipPosition } from "../../types";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";

const SRC_ID   = "ggip-ships";
const LAYER_ID = "ggip-ships-layer";
export const SHIP_LAYER_MOVING  = LAYER_ID;
export const SHIP_LAYER_STOPPED = LAYER_ID + "-stopped";

// 船型 → 颜色（军工克制配色）
// 契约：键与后端输出的 type_name 枚举保持一致——backend/app/services/aisstream.py
// 的 ship_category()（AISStream 线路）与 backend/app/services/local_ais.py 的
// type_name()（本地接收机线路）两处；任一处改词需同步，否则船全部落到
// 「未知」色。「未知」同时是后端两处的兜底值与这里的回退色。
const TYPE_COLOR: Record<string, string> = {
  "货船":      "#48a8d8",
  "油轮":      "#d87030",
  "客船":      "#38c878",
  "渔船":      "#c0c040",
  "帆船/游艇":  "#9b8cf0",
  "军用":      "#d04848",
  "公务/特种":  "#e0e0e0",
  "高速船":    "#40c0c0",
  "其他":      "#7088a0",
  "未知":      "#5a6b7d",
};

function shipsToGeoJSON(ships: ShipPosition[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: ships
      .filter((s) => s.longitude != null && s.latitude != null)
      .map((s) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [s.longitude, s.latitude] },
        properties: {
          source: s.source ?? "aisstream",
          mmsi: s.mmsi,
          name: s.name || String(s.mmsi),
          type_name: s.type_name,
          color: TYPE_COLOR[s.type_name] ?? TYPE_COLOR["未知"],
          // 朝向：优先 heading，否则航向 cog
          rot: (s.heading ?? s.cog ?? 0),
          sog: s.sog ?? 0,
          cog: s.cog ?? 0,
          moving: (s.sog ?? 0) > 0.5 ? 1 : 0,
        },
      })),
  };
}

export default function ShipLayer() {
  const map = useMap();
  const showShips = useMapStore((s) => (s.activeLayerIds.has("ships") || s.activeLayerIds.has("ships-local")));
  const ships = useDisplayedShips();
  const shipsRef = useRef(ships); shipsRef.current = ships;

  // 结构性、幂等：用 shipsRef 读取最新数据起建，不在图层已存在时重复写入
  // （数据更新交给下方直接由 ships 变化触发的 effect）。可安全交给中央调度器。
  const ensureLayer = useCallback(() => {
    if (!map || !styleReady(map)) return;
    try {
      if (!showShips) {
        if (map.getLayer(LAYER_ID + "-stopped")) map.removeLayer(LAYER_ID + "-stopped");
        if (map.getLayer(LAYER_ID)) map.removeLayer(LAYER_ID);
        if (map.getSource(SRC_ID)) map.removeSource(SRC_ID);
        return;
      }
      if (map.getSource(SRC_ID)) return;   // 已建

      map.addSource(SRC_ID, { type: "geojson", data: shipsToGeoJSON(shipsRef.current) });

      // 静止/锚泊船：小方块
      map.addLayer({
        id: LAYER_ID + "-stopped",
        type: "circle",
        source: SRC_ID,
        filter: ["==", ["get", "moving"], 0],
        paint: {
          "circle-radius": 2.6,
          "circle-color": ["get", "color"],
          "circle-opacity": 0.85,
          "circle-stroke-width": 0.5,
          "circle-stroke-color": "rgba(0,0,0,0.6)",
        },
      });

      // 航行中船：方向三角（用内置无图标方案——'symbol' text 三角字符）
      map.addLayer({
        id: LAYER_ID,
        type: "symbol",
        source: SRC_ID,
        filter: ["==", ["get", "moving"], 1],
        layout: {
          "text-field": "▲",
          "text-font": ["Open Sans Regular", "Arial Unicode MS Regular"],
          "text-size": 13,
          "text-rotate": ["get", "rot"],
          "text-rotation-alignment": "map",
          "text-allow-overlap": true,
          "text-ignore-placement": true,
        },
        paint: {
          "text-color": ["get", "color"],
          "text-halo-color": "rgba(0,0,0,0.7)",
          "text-halo-width": 0.8,
        },
      });
    } catch (e) { console.warn("ShipLayer:", e); }
  }, [map, showShips]);

  useReconcile(map, ensureLayer);
  useEffect(() => { ensureLayer(); }, [showShips, ensureLayer]);

  // 数据更新（setData 驱动）：ships 变化时直接写入，与 map 生命周期事件无关，
  // 不挂到中央调度器上。图层尚未建好时改走 ensureLayer（用最新数据起建）。
  useEffect(() => {
    if (!map || !showShips || !styleReady(map)) return;
    const src = map.getSource(SRC_ID) as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(shipsToGeoJSON(ships));
    else ensureLayer();
  }, [map, showShips, ships, ensureLayer]);
  // 点击/悬停交互集中在 MapInteractions 处理

  return null;
}
