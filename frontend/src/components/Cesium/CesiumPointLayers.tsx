/**
 * Cesium 点要素图层：事故记录、地震、火山、港口在港船舶、机场。数据复用二维已有的后端接口。
 * 点用 PointPrimitiveCollection（量级几千，足够轻）；近距离（<500 km）关闭深度测试，免得被地形吞掉，
 * 远处保持深度测试，地球背面的点不会透出来。点击：机场交给详情面板（与二维一致），其余弹出信息卡。
 */

import "./cesiumBase";
import { useEffect, useState } from "react";
import {
  Cartesian3, Color, PointPrimitiveCollection, ScreenSpaceEventHandler, ScreenSpaceEventType,
  type Cartesian2, type PointPrimitive,
} from "cesium";
import apiClient from "../../api/client";
import { useCesium } from "./CesiumContext";
import { useMapStore } from "../../store/mapStore";
import { useDataStore } from "../../store/dataStore";
import { claimPick, PICK_TOLERANCE } from "./cesiumPick";
import { UI_TEXT } from "./cesiumUi";
import { installHorizonCull } from "./horizonCull";
import { POINT_LAYERS, infoRows, localizedPointLayerLabel, normalizeFeatures, pointStyle, type PointDef, type PointItem } from "../../utils/cesium/overlays";
import { useCatalog } from "../../i18n/catalog";
import { P6A_CESIUM_CONTROLS } from "../../i18n/catalogs/p6aCesiumControls";

/** 点始终不做深度测试（否则会被地形/大地水准面嵌进地下），背面的点由 installHorizonCull 剔除 */
const DEPTH_OFF_M = Number.POSITIVE_INFINITY;

interface Picked { def: PointDef; item: PointItem }
interface PickId { layer: string; i: number }

function PointLayer({ def, onPick }: { def: PointDef; onPick: (p: Picked | null) => void }) {
  const viewer = useCesium();
  const on = useMapStore((s) => s.activeLayerIds.has(def.id));

  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !on) return;
    let alive = true;
    let handler: ScreenSpaceEventHandler | null = null;
    let removeCull: (() => void) | null = null;
    const coll = viewer.scene.primitives.add(new PointPrimitiveCollection()) as PointPrimitiveCollection;
    let items: PointItem[] = [];

    apiClient.get<GeoJSON.FeatureCollection>(def.endpoint, { params: def.params, timeout: 120000 })
      .then((r) => {
        if (!alive || viewer.isDestroyed()) return;
        items = normalizeFeatures(def, r.data);
        items.forEach((it, i) => {
          const s = pointStyle(def, it.props);
          coll.add({
            position: Cartesian3.fromDegrees(it.lon, it.lat, 0),
            pixelSize: s.size, color: Color.fromCssColorString(s.color).withAlpha(0.75),
            outlineColor: Color.fromCssColorString(s.outline), outlineWidth: 1,
            disableDepthTestDistance: DEPTH_OFF_M, id: { layer: def.id, i } satisfies PickId,
          });
        });
        removeCull = installHorizonCull(viewer, coll);
      })
      .catch(() => { /* 拦截器已在图层面板标红 */ });

    const canvas = viewer.scene.canvas;
    handler = new ScreenSpaceEventHandler(canvas);
    const pick = (pos: Cartesian2): PickId | null => {
      const p = viewer.scene.pick(pos, PICK_TOLERANCE, PICK_TOLERANCE);
      const id = p?.id as PickId | undefined;
      return p?.collection === coll && id?.layer === def.id ? id : null;
    };
    handler.setInputAction((m: { position: Cartesian2 }) => {
      const hit = pick(m.position);
      if (!hit || !items[hit.i]) return;
      claimPick();
      const item = items[hit.i];
      if (def.selectKind === "airport") {
        useDataStore.getState().setSelected({ kind: "airport", props: { ...item.props, _lon: item.lon, _lat: item.lat } });
      } else {
        onPick({ def, item });
      }
    }, ScreenSpaceEventType.LEFT_CLICK);
    let last = 0;
    handler.setInputAction((m: { endPosition: Cartesian2 }) => {
      const now = performance.now();
      if (now - last < 60) return;
      last = now;
      if (pick(m.endPosition)) canvas.style.cursor = "pointer";
      else if (canvas.style.cursor === "pointer" && !viewer.scene.pick(m.endPosition)) canvas.style.cursor = "";
    }, ScreenSpaceEventType.MOUSE_MOVE);

    return () => {
      alive = false;
      removeCull?.();
      handler?.destroy();
      onPick(null);
      if (!viewer.isDestroyed()) { viewer.scene.primitives.remove(coll); viewer.scene.requestRender(); }
    };
  }, [viewer, on, def, onPick]);

  return null;
}

export type { PointPrimitive };

export default function CesiumPointLayers() {
  const tx = useCatalog(P6A_CESIUM_CONTROLS, "p6aCesiumControls");
  const [picked, setPicked] = useState<Picked | null>(null);
  const info = picked ? infoRows(picked.def, picked.item.props) : null;
  return (
    <>
      {POINT_LAYERS.map((d) => <PointLayer key={d.id} def={d} onPick={setPicked} />)}
      {picked && info && (
        <div role="dialog" aria-label={tx("pointInfoAria")} style={{
          position: "absolute", right: "calc(var(--right-panel-w, 0px) + 68px)", top: 68, zIndex: 20, width: 250, padding: "10px 12px",
          background: "var(--bg-0)", border: "1px solid var(--border-2)", color: "var(--text-2)", ...UI_TEXT, fontSize: 13,
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
            <b style={{ color: "var(--text-1)" }}>{info.title}</b>
            <button onClick={() => setPicked(null)} aria-label={tx("pointCloseAria")} style={{ background: "none", border: "none", color: "var(--text-3)", cursor: "pointer" }}>×</button>
          </div>
          <div style={{ fontSize: 9, color: "var(--text-3)", margin: "2px 0 6px" }}>{localizedPointLayerLabel(picked.def)}</div>
          {info.rows.map(([k, v]) => (
            <div key={k} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "2px 0" }}>
              <span style={{ color: "var(--text-3)" }}>{k}</span><span style={{ color: "var(--text-1)", textAlign: "right" }}>{v}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
