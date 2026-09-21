/** 手动选区绘制的共享动作（图层与侧栏「完成/撤销/取消」共用）。 */

import { useUrbanThermalStore } from "../../store/urbanThermalStore";
import { ringBBox } from "./polygonMask";

/** 以当前草稿顶点闭合多边形；顶点 < 3 返回 false，不做任何改动。 */
export function finishPolygonDraft(): boolean {
  const st = useUrbanThermalStore.getState();
  if (st.drawingArea !== "polygon" || st.draftRing.length < 3) return false;
  const ring = st.draftRing.map((p) => [p[0], p[1]] as [number, number]);
  st.setDrawnArea({ kind: "polygon", bbox: ringBBox(ring), ring });
  st.setDrawingArea(null); // 同时清空草稿并退出绘制（并恢复双击缩放）
  return true;
}

export function undoDraftVertex(): void {
  const st = useUrbanThermalStore.getState();
  if (st.draftRing.length) st.setDraftRing(st.draftRing.slice(0, -1));
}

export function cancelAreaDraw(): void {
  useUrbanThermalStore.getState().setDrawingArea(null);
}
