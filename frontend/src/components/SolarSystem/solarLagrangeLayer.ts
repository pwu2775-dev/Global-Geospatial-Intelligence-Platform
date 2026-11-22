/**
 * 拉格朗日点与希尔球三维图层：日–八大行星与地–月系统的 L1–L5（随主、次天体瞬时位置计算）与黄道面希尔圆。
 * 只有面板选中的系统画标签，其余只画点。
 *
 * 性能（OPT-003）：全部用图元而不是 Entity + CallbackProperty——后者每帧都被当作动态属性重新求值，
 * 希尔圆的动态折线还会每帧重写顶点缓冲。现在：
 *  · 点 / 标签：PointPrimitiveCollection + LabelCollection，只在主、次天体位置或选中系统变化时改写；
 *  · 希尔圆：每个系统一个单位圆 PolylineCollection，用 modelMatrix 平移到次天体并按希尔半径缩放，不重建顶点。
 */

import {
  Cartesian2, Cartesian3, Color, DistanceDisplayCondition, LabelCollection, LabelStyle, Material, Matrix4, NearFarScalar,
  PointPrimitiveCollection, PolylineCollection, Quaternion, VerticalOrigin, type Label, type PointPrimitive, type Viewer,
} from "cesium";
import { SYSTEMS, hillRadius, massRatio, placePoints, type Vec3 } from "./lagrangeMath";
import { pixelSizeAt } from "./solarFollow";
import { ui } from "../../utils/fonts";

const OBL = 23.4392911 * Math.PI / 180;
const NAMES = ["L1", "L2", "L3", "L4", "L5"];

export interface LagrangeLayerOptions { positionOf: (id: number) => Cartesian3 | undefined; selected: () => string }
export interface LagrangeLayerControl { setVisible: (v: boolean) => void; destroy: () => void }

export function installLagrangeLayer(viewer: Viewer, opt: LagrangeLayerOptions): LagrangeLayerControl {
  let visible = false;
  const points = viewer.scene.primitives.add(new PointPrimitiveCollection()) as PointPrimitiveCollection;
  const labels = viewer.scene.primitives.add(new LabelCollection()) as LabelCollection;
  const yellow = Color.fromCssColorString("#facc15");
  // 黄道面单位圆（ICRF）
  const unitCircle: Cartesian3[] = [];
  for (let k = 0; k <= 72; k++) {
    const a = (k / 72) * 2 * Math.PI;
    unitCircle.push(new Cartesian3(Math.cos(a), Math.sin(a) * Math.cos(OBL), Math.sin(a) * Math.sin(OBL)));
  }

  interface Sys {
    def: (typeof SYSTEMS)[number]; em: boolean; base: Color; mu: number; pts: PointPrimitive[]; lbs: Label[];
    circle: PolylineCollection; last: { p: Cartesian3; q: Cartesian3 } | null; sel: boolean | null;
  }
  const systems: Sys[] = SYSTEMS.map((s) => {
    const em = s.key === "earth-moon";
    const base = Color.fromCssColorString(em ? "#a5b4fc" : "#c4b5fd");
    const circle = viewer.scene.primitives.add(new PolylineCollection({ show: false })) as PolylineCollection;
    circle.add({ positions: unitCircle, width: 1, material: Material.fromType("Color", { color: base.withAlpha(0.3) }) });
    return {
      def: s, em, base, mu: massRatio(s.gm1, s.gm2), circle, last: null, sel: null,
      pts: NAMES.map(() => points.add({ position: Cartesian3.ZERO, pixelSize: 4, color: base.withAlpha(0.75), outlineColor: Color.BLACK, outlineWidth: 1, show: false })),
      lbs: NAMES.map((n) => labels.add({
        position: Cartesian3.ZERO, text: `${s.label} ${n}`, font: ui("11px"), fillColor: Color.fromCssColorString("#fde68a"),
        outlineColor: Color.BLACK, outlineWidth: 2, style: LabelStyle.FILL_AND_OUTLINE, verticalOrigin: VerticalOrigin.BOTTOM,
        pixelOffset: new Cartesian2(6, -6), scaleByDistance: new NearFarScalar(1e3, 1, 1e9, 0.75), show: false,
      })),
    };
  });

  const hide = (s: Sys) => { for (const x of s.pts) x.show = false; for (const l of s.lbs) l.show = false; s.circle.show = false; s.last = null; s.sel = null; };
  const m = new Matrix4(), sc = new Cartesian3();
  const remove = viewer.scene.preRender.addEventListener(() => {
    const selKey = opt.selected();
    for (const s of systems) {
      const p = visible ? opt.positionOf(s.def.primaryId) : undefined, q = visible ? opt.positionOf(s.def.secondaryId) : undefined;
      if (!p || !q) { if (s.last || s.circle.show) hide(s); continue; }
      const sel = selKey === s.def.key;
      // 主、次天体在屏幕上挪动不到 0.3 像素就不改（实时 1× 下几乎每帧都会挪一点点）
      const tol = pixelSizeAt(viewer, q) * 0.3;
      const moved = !s.last || Cartesian3.distance(s.last.p, p) > tol || Cartesian3.distance(s.last.q, q) > tol;
      if (!moved && s.sel === sel) continue;
      // 位置或选中状态变了才改写（暂停时整层零开销）
      const r = Cartesian3.distance(p, q), hill = hillRadius(r, s.mu);
      const L = placePoints([p.x, p.y, p.z] as Vec3, [q.x, q.y, q.z] as Vec3, s.mu);
      L.forEach((v, i) => {
        const pos = new Cartesian3(v[0], v[1], v[2]);
        // 靠近次天体的 L1/L2 只在相机靠近时显示，否则和行星挤在一起；L3–L5 离得远，整幅图都能看
        const far = i < 2 ? Math.max(hill * 60, s.em ? 0 : r * 0.25) : s.em ? r * 8 : Number.POSITIVE_INFINITY;
        const ddc = new DistanceDisplayCondition(0, far);
        const pt = s.pts[i];
        pt.position = pos; pt.show = true; pt.distanceDisplayCondition = ddc;
        if (s.sel !== sel) { pt.pixelSize = sel ? 7 : 4; pt.color = sel ? yellow : s.base.withAlpha(0.75); }
        const lb = s.lbs[i];
        lb.position = pos; lb.show = sel; lb.distanceDisplayCondition = ddc;
      });
      Matrix4.fromTranslationQuaternionRotationScale(q, Quaternion.IDENTITY, Cartesian3.fromElements(hill, hill, hill, sc), m);
      s.circle.modelMatrix = m;
      s.circle.show = true;
      if (s.sel !== sel) s.circle.get(0).material.uniforms.color = sel ? yellow.withAlpha(0.7) : s.base.withAlpha(0.3);
      s.last = { p: Cartesian3.clone(p), q: Cartesian3.clone(q) };
      s.sel = sel;
    }
  });

  return {
    setVisible(v) { visible = v; viewer.scene.requestRender(); },
    destroy() {
      remove();
      if (viewer.isDestroyed()) return;
      viewer.scene.primitives.remove(points); viewer.scene.primitives.remove(labels);
      for (const s of systems) viewer.scene.primitives.remove(s.circle);
    },
  };
}
