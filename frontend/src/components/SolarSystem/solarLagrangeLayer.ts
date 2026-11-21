/**
 * 拉格朗日点与希尔球三维图层：日–八大行星与地–月系统的 L1–L5（随主、次天体瞬时位置每帧计算）与黄道面希尔圆。
 * 所有实体用世界坐标，距离显示条件可以直接按相机距离生效。只有面板选中的系统画标签，其余只画点。
 */

import {
  ArcType, CallbackProperty, Cartesian2, Cartesian3, Color, ColorMaterialProperty, DistanceDisplayCondition, LabelStyle, NearFarScalar, VerticalOrigin,
  type Entity, type Viewer,
} from "cesium";
import { SYSTEMS, hillRadius, massRatio, placePoints, type Vec3 } from "./lagrangeMath";

const ECL_X: Vec3 = [1, 0, 0];
const ECL_Y: Vec3 = [0, Math.cos(23.4392911 * Math.PI / 180), Math.sin(23.4392911 * Math.PI / 180)];
const NAMES = ["L1", "L2", "L3", "L4", "L5"];

export interface LagrangeLayerOptions { positionOf: (id: number) => Cartesian3 | undefined; selected: () => string }
export interface LagrangeLayerControl { setVisible: (v: boolean) => void; destroy: () => void }

const toV = (c: Cartesian3): Vec3 => [c.x, c.y, c.z];

export function installLagrangeLayer(viewer: Viewer, opt: LagrangeLayerOptions): LagrangeLayerControl {
  let visible = false;
  const entities: Entity[] = [];
  // 每帧缓存一次各系统的位置，避免每个实体的回调各算一遍
  let frame = -1, frameNo = 0;
  const removeTick = viewer.scene.preRender.addEventListener(() => { frameNo++; });
  const cache = new Map<string, { pts: Vec3[]; sec: Vec3; r: number; hill: number } | null>();
  const compute = () => {
    const f = frameNo;
    if (f === frame) return;
    frame = f; cache.clear();
    for (const s of SYSTEMS) {
      const p = opt.positionOf(s.primaryId), q = opt.positionOf(s.secondaryId);
      if (!p || !q) { cache.set(s.key, null); continue; }
      const mu = massRatio(s.gm1, s.gm2), r = Cartesian3.distance(p, q);
      cache.set(s.key, { pts: placePoints(toV(p), toV(q), mu), sec: toV(q), r, hill: hillRadius(r, mu) });
    }
  };
  const get = (key: string) => { compute(); return cache.get(key) ?? null; };

  for (const s of SYSTEMS) {
    const em = s.key === "earth-moon";
    const base = Color.fromCssColorString(em ? "#a5b4fc" : "#c4b5fd");
    const isSel = () => opt.selected() === s.key;
    NAMES.forEach((name, i) => {
      // 近次天体的 L1/L2 只在相机靠近时显示，否则和行星挤在一起；L3–L5 离得远，整幅图都能看
      const far = new CallbackProperty(() => {
        const g = get(s.key);
        if (!g) return new DistanceDisplayCondition(0, 0);
        return new DistanceDisplayCondition(0, i < 2 ? Math.max(g.hill * 60, em ? 0 : g.r * 0.25) : em ? g.r * 8 : Number.POSITIVE_INFINITY);
      }, false);
      entities.push(viewer.entities.add({
        position: new CallbackProperty(() => { const g = get(s.key); return g ? new Cartesian3(...g.pts[i]) : undefined; }, false) as never,
        show: new CallbackProperty(() => visible && !!get(s.key), false) as never,
        point: {
          pixelSize: new CallbackProperty(() => (isSel() ? 7 : 4), false) as never,
          color: new CallbackProperty(() => (isSel() ? Color.fromCssColorString("#facc15") : base.withAlpha(0.75)), false) as never,
          outlineColor: Color.BLACK, outlineWidth: 1, distanceDisplayCondition: far as never,
        },
        label: {
          text: `${s.label} ${name}`, font: "11px sans-serif", fillColor: Color.fromCssColorString("#fde68a"),
          outlineColor: Color.BLACK, outlineWidth: 2, style: LabelStyle.FILL_AND_OUTLINE, verticalOrigin: VerticalOrigin.BOTTOM,
          pixelOffset: new Cartesian2(6, -6), show: new CallbackProperty(() => isSel(), false) as never,
          distanceDisplayCondition: far as never, scaleByDistance: new NearFarScalar(1e3, 1, 1e9, 0.75),
        },
      }));
    });
    // 希尔圆（黄道面）
    entities.push(viewer.entities.add({
      show: new CallbackProperty(() => visible && !!get(s.key), false) as never,
      polyline: {
        arcType: ArcType.NONE, width: 1,
        positions: new CallbackProperty(() => {
          const g = get(s.key);
          if (!g) return [];
          const out: Cartesian3[] = [];
          for (let k = 0; k <= 72; k++) {
            const a = (k / 72) * 2 * Math.PI, c = Math.cos(a) * g.hill, d = Math.sin(a) * g.hill;
            out.push(new Cartesian3(g.sec[0] + c * ECL_X[0] + d * ECL_Y[0], g.sec[1] + c * ECL_X[1] + d * ECL_Y[1], g.sec[2] + c * ECL_X[2] + d * ECL_Y[2]));
          }
          return out;
        }, false) as never,
        material: new ColorMaterialProperty(new CallbackProperty(() => (isSel() ? Color.fromCssColorString("#facc15").withAlpha(0.7) : base.withAlpha(0.3)), false)),
      },
    }));
  }

  return {
    setVisible(v) { visible = v; viewer.scene.requestRender(); },
    destroy() { removeTick(); if (!viewer.isDestroyed()) for (const e of entities) viewer.entities.remove(e); },
  };
}
