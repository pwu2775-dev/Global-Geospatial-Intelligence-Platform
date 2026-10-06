/**
 * Cesium 图层间的点击协调（对应二维的 satPick/acPick 时间戳机制）。
 * 命中图层先 claimPick() 再 setSelected；点空白处由 handleBlankClick 统一落到"位置检查器"，
 * 延迟一个宏任务判断是否已被别的图层认领，避免覆盖刚选中的飞机/卫星。
 */

import { Cartographic, Math as CMath, type Cartesian2, type Viewer } from "cesium";
import { useDataStore } from "../../store/dataStore";

let lastClaim = 0;
export const claimPick = () => { lastClaim = Date.now(); };
export const recentlyClaimed = () => Date.now() - lastClaim < 350;

/** scene.pick 的容差（像素）：飞机/卫星图元都很小，默认 3px 太难点中。 */
export const PICK_TOLERANCE = 11;

/** 与 MapInteractions 一致：点在球面上的空白处 -> 位置检查器；点在天空/球体外 -> 忽略。 */
export function handleBlankClick(viewer: Viewer, position: Cartesian2) {
  setTimeout(() => {
    if (viewer.isDestroyed() || recentlyClaimed()) return;
    const hit = viewer.camera.pickEllipsoid(position, viewer.scene.globe.ellipsoid);
    if (!hit) return;
    const c = Cartographic.fromCartesian(hit);
    useDataStore.getState().setSelected({
      kind: "location", lat: CMath.toDegrees(c.latitude), lon: CMath.toDegrees(c.longitude),
    });
  }, 0);
}
