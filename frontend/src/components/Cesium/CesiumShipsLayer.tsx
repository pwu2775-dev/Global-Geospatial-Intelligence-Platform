import { useDisplayedShips } from "../../hooks/useDisplayedTargets";
/** Cesium 船舶图层：渲染 dataStore.ships（由 useCesiumShips 取数）。航行中青色、停泊灰色；点击打开船舶详情。 */

import "./cesiumBase";
import { useEffect } from "react";
import {
  Cartesian3, Color, PointPrimitiveCollection, ScreenSpaceEventHandler, ScreenSpaceEventType,
  type Cartesian2,
} from "cesium";
import { useCesium } from "./CesiumContext";
import { useCesiumShips } from "../../hooks/useCesiumShips";
import { useDataStore } from "../../store/dataStore";
import { useMapStore } from "../../store/mapStore";
import { claimPick, PICK_TOLERANCE } from "./cesiumPick";
import { installHorizonCull } from "./horizonCull";

const MOVING = Color.fromCssColorString("#3fd0ff");
const STOPPED = Color.fromCssColorString("#8a9aa8");
const MOVING_KNOTS = 0.5;

export default function CesiumShipsLayer() {
  const viewer = useCesium();
  const active = useMapStore((s) => (s.activeLayerIds.has("ships") || s.activeLayerIds.has("ships-local")));
  const ships = useDisplayedShips();
  const onlineActive = useMapStore((s) => s.activeLayerIds.has("ships"));
  useCesiumShips(viewer, onlineActive);

  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !active) return;
    const coll = viewer.scene.primitives.add(new PointPrimitiveCollection()) as PointPrimitiveCollection;
    for (const s of ships) {
      if (!Number.isFinite(s.longitude) || !Number.isFinite(s.latitude)) continue;
      const moving = (s.sog ?? 0) > MOVING_KNOTS;
      coll.add({
        position: Cartesian3.fromDegrees(s.longitude, s.latitude, 0),
        pixelSize: moving ? 5 : 4, color: (moving ? MOVING : STOPPED).withAlpha(0.85),
        outlineColor: Color.BLACK.withAlpha(0.6), outlineWidth: 1,
        disableDepthTestDistance: Number.POSITIVE_INFINITY, id: { mmsi: s.mmsi },
      });
    }
    const removeCull = installHorizonCull(viewer, coll);

    const canvas = viewer.scene.canvas;
    const handler = new ScreenSpaceEventHandler(canvas);
    const pick = (pos: Cartesian2): number | null => {
      const p = viewer.scene.pick(pos, PICK_TOLERANCE, PICK_TOLERANCE);
      const id = p?.id as { mmsi?: number } | undefined;
      return p?.collection === coll && typeof id?.mmsi === "number" ? id.mmsi : null;
    };
    handler.setInputAction((m: { position: Cartesian2 }) => {
      const mmsi = pick(m.position);
      if (mmsi == null) return;
      claimPick();
      useDataStore.getState().setSelected({ kind: "ship", mmsi, local: ships.find(s => s.mmsi === mmsi)?.source?.startsWith("local-ais") });
    }, ScreenSpaceEventType.LEFT_CLICK);

    return () => {
      removeCull();
      handler.destroy();
      if (!viewer.isDestroyed()) { viewer.scene.primitives.remove(coll); viewer.scene.requestRender(); }
    };
  }, [viewer, active, ships]);

  return null;
}
