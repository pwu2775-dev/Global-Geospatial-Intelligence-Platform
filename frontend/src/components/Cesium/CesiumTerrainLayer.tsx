/**
 * Cesium 三维地形（原型）：对应二维 TerrainLayer 的 "terrain-3d" 开关。
 * 开启 -> viewer.terrainProvider = Terrarium 自定义高度图地形；关闭/卸载 -> 椭球。
 * 绝不使用 Cesium ion。
 */

import { useEffect } from "react";
import { EllipsoidTerrainProvider } from "cesium";
import { useCesium } from "./CesiumContext";
import { useMapStore } from "../../store/mapStore";
import { createTerrariumTerrainProvider } from "../../utils/cesium/terrariumTerrain";

/** 图层 id 来自 components/MapView/TerrainLayer.tsx:72（terrain-3d） */
const LAYER_ID = "terrain-3d";
/** 来自 components/MapView/TerrainLayer.tsx:18（TERRAIN_EXAGGERATION = 1.5）；mapStore 里没有该字段，是二维硬编码常量 */
const TERRAIN_EXAGGERATION = 1.5;

export default function CesiumTerrainLayer() {
  const viewer = useCesium();
  const on = useMapStore((s) => s.activeLayerIds.has(LAYER_ID));

  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !on) return;
    const scene = viewer.scene;
    const prevDepth = scene.globe.depthTestAgainstTerrain;
    const prevExag = scene.verticalExaggeration;

    viewer.terrainProvider = createTerrariumTerrainProvider();
    scene.verticalExaggeration = TERRAIN_EXAGGERATION;
    // 只在地形开启时打开：有真实起伏时，贴地/低空要素需要被山体正确遮挡；
    // 椭球上则没有必要，且会让贴地要素因深度精度闪烁/被吞，所以关闭时恢复原值。
    scene.globe.depthTestAgainstTerrain = true;
    scene.requestRender();

    return () => {
      if (viewer.isDestroyed()) return;
      viewer.terrainProvider = new EllipsoidTerrainProvider();
      scene.verticalExaggeration = prevExag;
      scene.globe.depthTestAgainstTerrain = prevDepth;
      scene.requestRender();
    };
  }, [viewer, on]);

  return null;
}
