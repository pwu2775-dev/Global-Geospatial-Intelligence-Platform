/** 选中的转移轨道：一条折线 + 出发/到达端点标注（ICRF，AU → 场景单位）。 */
import { Cartesian2, Cartesian3, Color, LabelStyle, Material, PolylineCollection, type Entity, type Viewer } from "cesium";
import { ui } from "../../utils/fonts";
import { textOf, fill } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6C_SOLAR_DATA } from "../../i18n/catalogs/p6cSolarData";

export interface TransferControl { set: (t: { points_au: number[][]; label: string } | null) => void; destroy: () => void }

export function installTransferLayer(viewer: Viewer, scale: number): TransferControl {
  const lines = viewer.scene.primitives.add(new PolylineCollection()) as PolylineCollection;
  let ends: Entity[] = [];
  const clear = () => { lines.removeAll(); for (const e of ends) viewer.entities.remove(e); ends = []; };
  return {
    set(t) {
      clear();
      if (t && t.points_au.length > 1) {
        const pts = t.points_au.map(([x, y, z]) => new Cartesian3(x * scale, y * scale, z * scale));
        lines.add({ positions: pts, width: 2, material: Material.fromType("PolylineDash", { color: Color.fromCssColorString("#5dff9a"), dashLength: 14 }) });
        const mk = (p: Cartesian3, text: string) => viewer.entities.add({
          position: p, point: { pixelSize: 7, color: Color.fromCssColorString("#5dff9a") },
          label: { text, font: ui("11px"), fillColor: Color.fromCssColorString("#5dff9a"), outlineColor: Color.BLACK, outlineWidth: 2,
            style: LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cartesian2(10, -10) },
        });
        ends = [mk(pts[0], fill(textOf(currentLanguage(), P6C_SOLAR_DATA.solarTransferDepart, "p6cSolarData", "solarTransferDepart"), { label: t.label })), mk(pts[pts.length - 1], textOf(currentLanguage(), P6C_SOLAR_DATA.solarTransferArrive, "p6cSolarData", "solarTransferArrive"))];
      }
      viewer.scene.requestRender();
    },
    destroy() { clear(); if (!viewer.isDestroyed()) viewer.scene.primitives.remove(lines); },
  };
}
