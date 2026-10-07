/**
 * Cesium 国界线（Natural Earth 50m，经后端 /osint/boundaries?level=0）。
 * 用 GroundPolylinePrimitive 贴地：画在高度 0 的普通折线会被地形（喜马拉雅等）吞掉。
 */

import "./cesiumBase";
import { useEffect } from "react";
import {
  Cartesian3, Color, ColorGeometryInstanceAttribute, GeometryInstance, GroundPolylineGeometry,
  GroundPolylinePrimitive, PolylineColorAppearance,
} from "cesium";
import apiClient from "../../api/client";
import { useCesium } from "./CesiumContext";
import { useMapStore } from "../../store/mapStore";
import { extractRings } from "../../utils/cesium/borders";

export default function CesiumBordersLayer() {
  const viewer = useCesium();
  const on = useMapStore((s) => s.activeLayerIds.has("admin-countries"));

  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !on) return;
    let alive = true;
    let prim: GroundPolylinePrimitive | null = null;
    apiClient.get<GeoJSON.FeatureCollection>("/osint/boundaries", { params: { level: 0 }, timeout: 60000 })
      .then((r) => {
        if (!alive || viewer.isDestroyed()) return;
        const color = ColorGeometryInstanceAttribute.fromColor(Color.fromCssColorString("#d6e2f0").withAlpha(0.6));
        const instances = extractRings(r.data).map((ring) => new GeometryInstance({
          geometry: new GroundPolylineGeometry({ positions: Cartesian3.fromDegreesArray(ring), width: 1.5, loop: false }),
          attributes: { color },
        }));
        if (!instances.length) return;
        prim = viewer.scene.groundPrimitives.add(new GroundPolylinePrimitive({
          geometryInstances: instances, appearance: new PolylineColorAppearance(), asynchronous: true,
        })) as GroundPolylinePrimitive;
        viewer.scene.requestRender();
      })
      .catch(() => { /* 拦截器已标红 */ });
    return () => {
      alive = false;
      if (prim && !viewer.isDestroyed()) { viewer.scene.groundPrimitives.remove(prim); viewer.scene.requestRender(); }
    };
  }, [viewer, on]);

  return null;
}
