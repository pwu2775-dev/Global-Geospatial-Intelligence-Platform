/**
 * 3D 地形 + 等高线图层（Google Earth 风格高程）。
 *
 * - 地形高程：raster-dem 源 + map.setTerrain() 实现真实立体起伏；附加 hillshade 山体阴影。
 *   有 MapTiler 密钥用 terrain-rgb-v2（高质量），否则回退 AWS terrarium（免费无需密钥）。
 *   开启时自动俯仰到 ~62° 以呈现立体感。
 * - 等高线：MapTiler contours 矢量瓦片（需密钥）。
 */

import { useCallback, useEffect } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { activeMaptilerKey } from "../../utils/maptilerKeys";
import { terrainVisiblePx, shouldRenderTerrain } from "../../utils/terrainAuto";
import { styleReady } from "../../utils/styleReady";
import { hillshadePaint, isLightBasemap, terrainHillshadePaint } from "../../utils/basemapTone";

const TERRAIN_EXAGGERATION = 1.5;

const DEM_SRC      = "ggip-dem";
const HILLSHADE_ID = "ggip-hillshade";
const CONTOUR_SRC  = "ggip-contours";
const CONTOUR_LINE = "ggip-contour-line";
const CONTOUR_LBL  = "ggip-contour-label";
// 独立的 2D 地形阴影（与 3D 解耦，默认开启，用免费 AWS DEM 不耗 MapTiler 配额）
const HS_DEM_SRC   = "ggip-hs-dem";
const HS_LAYER     = "ggip-hs-2d";

function awsDemSpec(): maplibregl.RasterDEMSourceSpecification {
  return {
    type: "raster-dem",
    tiles: ["https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png"],
    encoding: "terrarium",
    tileSize: 256,
    maxzoom: 13,
    attribution: "© AWS Terrain Tiles",
  };
}

function demSourceSpec(): maplibregl.RasterDEMSourceSpecification {
  const key = activeMaptilerKey();
  if (key) {
    return {
      type: "raster-dem",
      tiles: [`https://api.maptiler.com/tiles/terrain-rgb-v2/{z}/{x}/{y}.webp?key=${key}`],
      encoding: "mapbox",
      tileSize: 256,
      maxzoom: 12,
      attribution: "© MapTiler",
    };
  }
  return {
    type: "raster-dem",
    tiles: ["https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png"],
    encoding: "terrarium",
    tileSize: 256,
    maxzoom: 13,
    attribution: "© AWS Terrain Tiles",
  };
}

/** 已存在的晕渲层随底图深浅更新配色（MapLibre 对相同值的 setPaintProperty 直接返回，不触发重绘）。 */
function setPaint(map: maplibregl.Map, id: string, paint: object): void {
  try { for (const [k, v] of Object.entries(paint)) map.setPaintProperty(id, k as any, v as any); } catch { /* 样式切换中 */ }
}

function firstSymbolId(map: maplibregl.Map): string | undefined {
  try {
    for (const l of map.getStyle().layers ?? []) if (l.type === "symbol") return l.id;
  } catch { /* not ready */ }
  return undefined;
}

export default function TerrainLayer() {
  const map = useMap();
  const showHillshade = useMapStore((s) => s.activeLayerIds.has("terrain-hillshade"));
  const showTerrain  = useMapStore((s) => s.activeLayerIds.has("terrain-3d"));
  const showContours = useMapStore((s) => s.activeLayerIds.has("terrain-contours"));
  // 浅色底图换浅色晕渲：原配色是给深色底图调的，叠在 Protomaps Light / Positron 上会把地面整片刷暗
  const lightBase = useMapStore((s) => isLightBasemap(s.activeBasemapId));

  // 两个 hillshade 覆盖同一片地形：3D 地形阴影（ggip-hillshade）存在时让 2D 晕渲让位。
  // 依据（2026-11-09 冷启动实测）：同时开启时每次换缩放级 2D 晕渲要单独拉一整条 AWS DEM
  // 瓦片金字塔（两级缩放 122 片，是全部瓦片流量的近一半），且每帧多一次全屏逐像素晕渲
  // （~5-6ms）；3D 阴影已渲染同一片山地，叠加只会更黑。仅隐藏图层，关掉 3D 自动还原；
  // 只开 2D 的用户完全不受影响。注意：MapLibre 对无可见图层的源不拉瓦片，让位即同时省流量。
  const syncHillshadeMute = useCallback(() => {
    if (!map) return;
    try {
      if (!map.getLayer(HS_LAYER)) return;
      const wantMuted = !!map.getLayer(HILLSHADE_ID);
      const cur = map.getLayoutProperty(HS_LAYER, "visibility") ?? "visible";
      if (wantMuted && cur !== "none") map.setLayoutProperty(HS_LAYER, "visibility", "none");
      if (!wantMuted && cur === "none") map.setLayoutProperty(HS_LAYER, "visibility", "visible");
    } catch { /* 样式切换中 */ }
  }, [map]);

  // ── 2D 地形阴影（晕渲）：增强海陆/山地层级感，默认开启 ───────────────────────
  useEffect(() => {
    if (!map) return;
    const apply = () => {
      if (!styleReady(map)) return;
      if (showHillshade) {
        if (!map.getSource(HS_DEM_SRC)) map.addSource(HS_DEM_SRC, awsDemSpec());
        if (!map.getLayer(HS_LAYER)) {
          map.addLayer({
            id: HS_LAYER, type: "hillshade", source: HS_DEM_SRC,
            paint: { ...hillshadePaint(lightBase) },
          }, firstSymbolId(map));
        } else {
          setPaint(map, HS_LAYER, hillshadePaint(lightBase));
        }
      } else {
        if (map.getLayer(HS_LAYER)) map.removeLayer(HS_LAYER);
        if (map.getSource(HS_DEM_SRC)) map.removeSource(HS_DEM_SRC);
      }
      syncHillshadeMute();
    };
    apply();
    map.on("styledata", apply);
    map.on("idle", apply);
    return () => { map.off("styledata", apply); map.off("idle", apply); };
  }, [map, showHillshade, syncHillshadeMute, lightBase]);

  // ── 3D 地形 ────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!map) return;

    // 按需渲染：开关保持用户选择，但地形在屏幕上确实看不出来（大陆/全球级、接近正俯视）时
    // 不让引擎走地形管线——每个图层都要逐地形瓦片渲染一遍纹理，45 图层平移每帧多 ~26ms。
    // 判定与滞回见 utils/terrainAuto。
    const reliefVisible = () => {
      const c = map.getCenter();
      const px = terrainVisiblePx({ zoom: map.getZoom(), pitch: map.getPitch(), lat: c.lat, exaggeration: TERRAIN_EXAGGERATION });
      return shouldRenderTerrain(px, !!(map as any).terrain);
    };
    const syncTerrain = () => {
      if (!showTerrain || !map.getSource(DEM_SRC)) return;
      // 仅在状态需要改变时调用 setTerrain，避免每次 idle/styledata 重复 setTerrain→styledata 死循环
      const on = !!(map as any).terrain;
      const want = reliefVisible();
      if (want && !on) { try { map.setTerrain({ source: DEM_SRC, exaggeration: TERRAIN_EXAGGERATION }); } catch { /* */ } }
      else if (!want && on) { try { map.setTerrain(null); } catch { /* */ } }
    };
    let moveFrame: number | null = null;
    const onMove = () => {
      if (moveFrame !== null) return;
      moveFrame = requestAnimationFrame(() => { moveFrame = null; syncTerrain(); });
    };

    const apply = () => {
      if (!styleReady(map)) return;
      if (showTerrain) {
        if (!map.getSource(DEM_SRC)) map.addSource(DEM_SRC, demSourceSpec());
        syncTerrain();
        if (!map.getLayer(HILLSHADE_ID)) {
          map.addLayer({
            id: HILLSHADE_ID, type: "hillshade", source: DEM_SRC,
            paint: { ...terrainHillshadePaint(lightBase) },
          }, firstSymbolId(map));
        } else {
          setPaint(map, HILLSHADE_ID, terrainHillshadePaint(lightBase));
        }
        // 不强制改变视角：保留用户当前的正交/倾斜视角，可自行右键拖动倾斜查看立体地形
        syncHillshadeMute();
      } else {
        if ((map as any).terrain) { try { map.setTerrain(null); } catch { /* */ } }
        if (map.getLayer(HILLSHADE_ID)) map.removeLayer(HILLSHADE_ID);
        if (map.getSource(DEM_SRC) && !showContours) {
          // keep source only if nothing else uses it; safe to remove here
          try { map.removeSource(DEM_SRC); } catch { /* */ }
        }
        syncHillshadeMute();
      }
    };

    apply();
    map.on("styledata", apply);
    map.on("idle", apply);
    map.on("move", onMove);
    return () => {
      map.off("styledata", apply); map.off("idle", apply); map.off("move", onMove);
      if (moveFrame !== null) cancelAnimationFrame(moveFrame);
    };
  }, [map, showTerrain, showContours, syncHillshadeMute, lightBase]);

  // ── 等高线（MapTiler contours，数据仅在 zoom 9–14 存在）─────────────────────
  useEffect(() => {
    if (!map) return;

    const remove = () => {
      if (map.getLayer(CONTOUR_LBL))  map.removeLayer(CONTOUR_LBL);
      if (map.getLayer(CONTOUR_LINE)) map.removeLayer(CONTOUR_LINE);
      if (map.getSource(CONTOUR_SRC)) map.removeSource(CONTOUR_SRC);
    };

    const apply = () => {
      if (!map) return;
      const key = activeMaptilerKey();
      if (!showContours || !key) { remove(); return; }
      // 仅"新建源/层"需要样式就绪；样式加载中时跳过本次，等 idle/styledata 再补建
      if (!styleReady(map)) return;

      if (!map.getSource(CONTOUR_SRC)) {
        try {
          map.addSource(CONTOUR_SRC, {
            type: "vector",
            url: `https://api.maptiler.com/tiles/contours/tiles.json?key=${key}`,
          });
        } catch { /* */ }
      }
      const before = firstSymbolId(map);
      if (map.getSource(CONTOUR_SRC) && !map.getLayer(CONTOUR_LINE)) {
        // 普通线 + 主曲线(每 5 条加粗，用 nth_line)
        map.addLayer({
          id: CONTOUR_LINE, type: "line", source: CONTOUR_SRC,
          "source-layer": "contour",
          minzoom: 9,
          paint: {
            "line-color": "rgba(190,160,95,0.5)",
            "line-width": ["case", [">=", ["coalesce", ["get", "nth_line"], 1], 5], 1.2, 0.5],
            "line-opacity": ["interpolate", ["linear"], ["zoom"], 9, 0.4, 12, 0.8],
          },
        }, before);
      }
      if (map.getSource(CONTOUR_SRC) && !map.getLayer(CONTOUR_LBL)) {
        map.addLayer({
          id: CONTOUR_LBL, type: "symbol", source: CONTOUR_SRC,
          "source-layer": "contour",
          minzoom: 11,
          filter: [">=", ["coalesce", ["get", "nth_line"], 1], 5],  // 仅主曲线标高
          layout: {
            "symbol-placement": "line",
            "text-field": ["concat", ["to-string", ["coalesce", ["get", "height"], ""]], " m"],
            "text-font": ["Open Sans Regular", "Arial Unicode MS Regular"],
            "text-size": 9,
          },
          paint: {
            "text-color": "rgba(210,185,125,0.95)",
            "text-halo-color": "rgba(0,0,0,0.75)",
            "text-halo-width": 1,
          },
        });
      }
    };

    apply();
    map.on("styledata", apply);
    map.on("idle", apply);   // 兜底补建（基底切换/样式加载后）
    return () => {
      map.off("styledata", apply);
      map.off("idle", apply);
      remove();
    };
  }, [map, showContours]);

  return null;
}
