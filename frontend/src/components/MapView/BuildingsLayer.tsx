/**
 * OSM 建筑轮廓图层（infrastructure-buildings）：按当前视野向后端 /osint/buildings 拉取，
 * 以 fill-extrusion 三维拉伸渲染（含 OSM 高度/楼层推断）。建筑极密，仅在高缩放(≥15)加载。
 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import apiClient from "../../api/client";

const SRC = "bld-src";
const LAYER = "infrastructure-buildings";
const MINZ = 15;   // 建筑密集，低于此缩放不加载

const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

export default function BuildingsLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has("infrastructure-buildings"));
  const seq = useRef(0);
  const debounce = useRef<ReturnType<typeof setTimeout>>();

  const ensureLayer = useCallback(() => {
    if (!map || !map.isStyleLoaded()) return;
    if (!map.getSource(SRC)) map.addSource(SRC, { type: "geojson", data: EMPTY });
    if (!map.getLayer(LAYER)) {
      map.addLayer({
        id: LAYER, type: "fill-extrusion", source: SRC, minzoom: 14,
        paint: {
          "fill-extrusion-color": ["interpolate", ["linear"], ["get", "height"],
            0, "#4c6a92", 25, "#6b86ac", 70, "#8ea6c8", 180, "#c2d2e8"],
          "fill-extrusion-height": ["get", "height"],
          "fill-extrusion-base": ["get", "min_height"],
          "fill-extrusion-opacity": 0.92,
          "fill-extrusion-vertical-gradient": true,
        },
      });
    }
  }, [map]);

  const fetchViewport = useCallback(() => {
    if (!map) return;
    if (map.getZoom() < MINZ) {
      const src = map.getSource(SRC) as maplibregl.GeoJSONSource | undefined;
      src?.setData(EMPTY);
      return;
    }
    const b = map.getBounds();
    const bbox = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].join(",");
    const id = ++seq.current;
    apiClient.get("/osint/buildings", { params: { bbox } })
      .then((r) => {
        if (id !== seq.current) return;   // 只用最新一次结果
        const src = map.getSource(SRC) as maplibregl.GeoJSONSource | undefined;
        src?.setData(r.data ?? EMPTY);
      })
      .catch(() => { /* 静默失败 */ });
  }, [map]);

  const onMoveEnd = useCallback(() => {
    clearTimeout(debounce.current);
    debounce.current = setTimeout(fetchViewport, 550);
  }, [fetchViewport]);

  // 激活/停用
  useEffect(() => {
    if (!map) return;
    if (active) {
      ensureLayer();
      fetchViewport();
      map.on("moveend", onMoveEnd);
      // idle 兜底：ensureLayer 幂等（仅补建缺失的 source/layer，无 setData），
      // 避免开关那一刻 isStyleLoaded() 恰好为 false 导致需要反复切换才生效。
      map.on("styledata", ensureLayer);
      map.on("idle", ensureLayer);
      return () => {
        map.off("moveend", onMoveEnd);
        map.off("styledata", ensureLayer);
        map.off("idle", ensureLayer);
        clearTimeout(debounce.current);
      };
    } else {
      // 关闭时移除图层与源
      try {
        if (map.getLayer(LAYER)) map.removeLayer(LAYER);
        if (map.getSource(SRC)) map.removeSource(SRC);
      } catch { /* */ }
    }
  }, [map, active, ensureLayer, fetchViewport, onMoveEnd]);

  return null;
}
