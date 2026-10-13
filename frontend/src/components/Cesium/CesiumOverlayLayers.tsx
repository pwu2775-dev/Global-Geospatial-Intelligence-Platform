/** Cesium 叠加影像：海上边界、活动火点、夜光、海冰。随 mapStore.activeLayerIds 开关，叠在底图之上。 */

import "./cesiumBase";
import { useEffect } from "react";
import { ImageryLayer, UrlTemplateImageryProvider } from "cesium";
import { useCesium } from "./CesiumContext";
import { useMapStore } from "../../store/mapStore";
import { IMAGERY_OVERLAYS, type ImageryOverlay } from "../../utils/cesium/overlays";

function OverlayLayer({ def }: { def: ImageryOverlay }) {
  const viewer = useCesium();
  const on = useMapStore((s) => s.activeLayerIds.has(def.id));
  const realistic = useMapStore((s) => s.cesiumRealisticLighting);
  const nightLights = useMapStore((s) => s.cesiumNightLights);
  // 现实模式接管夜光显示，不修改二维/手动图层状态，也不重复加载同一影像。
  const isNight = def.id === "night-lights";
  const enabled = isNight && realistic ? nightLights : on;

  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !enabled) return;
    const layer = new ImageryLayer(new UrlTemplateImageryProvider({
      url: def.url(Date.now()), maximumLevel: def.maximumLevel, credit: def.credit,
    }), {
      alpha: def.alpha,
      dayAlpha: isNight && realistic ? 0 : 1,
      nightAlpha: 1,
      brightness: isNight && realistic ? 2 : 1,
    });
    viewer.imageryLayers.add(layer);
    viewer.scene.requestRender();
    return () => {
      if (viewer.isDestroyed()) return;
      viewer.imageryLayers.remove(layer, true);
      viewer.scene.requestRender();
    };
  }, [viewer, enabled, realistic, isNight, def]);

  return null;
}

export default function CesiumOverlayLayers() {
  return <>{IMAGERY_OVERLAYS.map((d) => <OverlayLayer key={d.id} def={d} />)}</>;
}
