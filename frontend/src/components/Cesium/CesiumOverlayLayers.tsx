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

  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !on) return;
    const layer = new ImageryLayer(new UrlTemplateImageryProvider({
      url: def.url(Date.now()), maximumLevel: def.maximumLevel, credit: def.credit,
    }), { alpha: def.alpha });
    viewer.imageryLayers.add(layer);
    viewer.scene.requestRender();
    return () => {
      if (viewer.isDestroyed()) return;
      viewer.imageryLayers.remove(layer, true);
      viewer.scene.requestRender();
    };
  }, [viewer, on, def]);

  return null;
}

export default function CesiumOverlayLayers() {
  return <>{IMAGERY_OVERLAYS.map((d) => <OverlayLayer key={d.id} def={d} />)}</>;
}
