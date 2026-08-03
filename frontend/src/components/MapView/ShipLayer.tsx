/** 船舶 AIS 图层 — 用 MapLibre GeoJSON 源高效渲染，无 Emoji，SVG 三角船标。 */

import { useEffect } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useDataStore } from "../../store/dataStore";
import type { ShipPosition } from "../../types";

const SRC_ID   = "ggip-ships";
const LAYER_ID = "ggip-ships-layer";
export const SHIP_LAYER_MOVING  = LAYER_ID;
export const SHIP_LAYER_STOPPED = LAYER_ID + "-stopped";

// 船型 → 颜色（军工克制配色）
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
  const showShips = useMapStore((s) => s.activeLayerIds.has("ships"));
  const ships = useDataStore((s) => s.ships);

  // 创建/更新源与图层
  useEffect(() => {
    if (!map) return;

    const ensureLayer = () => {
      if (!map.isStyleLoaded()) return;
      try { ensureLayerInner(); } catch (e) { console.warn("ShipLayer:", e); }
    };

    const ensureLayerInner = () => {
      if (!showShips) {
        if (map.getLayer(LAYER_ID + "-stopped")) map.removeLayer(LAYER_ID + "-stopped");
        if (map.getLayer(LAYER_ID)) map.removeLayer(LAYER_ID);
        if (map.getSource(SRC_ID)) map.removeSource(SRC_ID);
        return;
      }

      const data = shipsToGeoJSON(ships);
      const existing = map.getSource(SRC_ID) as maplibregl.GeoJSONSource | undefined;
      if (existing) {
        existing.setData(data);
        return;
      }

      map.addSource(SRC_ID, { type: "geojson", data });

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

      // 航行中船：方向三角（SVG 风格用 triangle via symbol? 用 circle+rotated triangle 不易；
      // 改用 maplibre 'symbol' 需要图标。此处用三角形 polygon 通过 'circle' 不行，
      // 故用一个旋转的三角 SDF：用内置无图标方案——用 'symbol' text 三角字符）。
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
    };

    ensureLayer();
    // 故意不加 idle 兜底：ensureLayerInner 在 source 已存在时无条件 setData，
    // 若加 idle 会形成 idle→ensureLayer→setData→(渲染新帧)→idle→… 的刷新死循环。
    map.on("styledata", ensureLayer);
    return () => { map.off("styledata", ensureLayer); };
  }, [map, showShips, ships]);
  // 点击/悬停交互集中在 MapInteractions 处理

  return null;
}
