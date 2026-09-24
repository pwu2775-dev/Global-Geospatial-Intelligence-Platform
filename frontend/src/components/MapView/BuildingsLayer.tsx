/**
 * OSM 建筑轮廓图层（infrastructure-buildings）：按当前视野向后端 /osint/buildings 拉取，
 * 以 fill-extrusion 三维拉伸渲染（含 OSM 高度/楼层推断）。建筑极密，仅在高缩放(≥15)加载。
 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import apiClient from "../../api/client";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";

const SRC = "bld-src";
const LAYER = "infrastructure-buildings";
const MINZ = 15;   // 建筑密集，低于此缩放不加载

const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

export default function BuildingsLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has("infrastructure-buildings"));
  const activeRef = useRef(active); activeRef.current = active;
  const seq = useRef(0);
  const debounce = useRef<ReturnType<typeof setTimeout>>();

  // 结构性、幂等：自行判断 activeRef，故可安全交给中央调度器在 map 生命周期
  // 事件（styledata/idle）触发时反复调用，不依赖调用方只在"开启时"才调它。
  const ensureLayer = useCallback(() => {
    if (!map || !styleReady(map)) return;
    if (activeRef.current) {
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
    } else if (map.getLayer(LAYER) || map.getSource(SRC)) {
      try {
        if (map.getLayer(LAYER)) map.removeLayer(LAYER);
        if (map.getSource(SRC)) map.removeSource(SRC);
      } catch { /* */ }
    }
  }, [map]);

  useReconcile(map, ensureLayer);
  // 开关切换时立即生效（不必等下一次 styledata/idle）
  useEffect(() => { ensureLayer(); }, [active, ensureLayer]);

  // 数据拉取（setData 驱动）：与 map 生命周期事件无关，只在开启时按视野拉取，
  // 不挂到中央调度器上——否则每次 styledata/idle 都会重新请求，属于调度器
  // 明确不处理的那一类。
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
    // Overpass 对建筑密集城区可能要 15s 以上才回，前端默认 15s 超时会先于
    // 后端的 60s 耐心把请求掐掉（同类问题见 Road3DLayer.tsx 的注释）
    apiClient.get("/osint/buildings", { params: { bbox }, timeout: 45000 })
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

  useEffect(() => {
    if (!map || !active) return;
    fetchViewport();
    map.on("moveend", onMoveEnd);
    return () => {
      map.off("moveend", onMoveEnd);
      clearTimeout(debounce.current);
    };
  }, [map, active, fetchViewport, onMoveEnd]);

  return null;
}
