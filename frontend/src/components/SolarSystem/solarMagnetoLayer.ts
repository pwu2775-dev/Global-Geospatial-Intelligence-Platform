/**
 * 地球磁层三维示意：磁层顶（Shue 1998）、弓激波、内外辐射带与等离子体层顶（偶极场线）、地球静止轨道环。
 * 几何按地球半径建在局部坐标系里，只在磁层状态变化时重建；地球位置与朝向每帧改 modelMatrix，不重建。
 *   · 磁层顶 / 弓激波：X 指向太阳、Z 近黄道北（GSE 近似，忽略约 4° 的太阳风像差）；
 *   · 辐射带：Z 为磁偶极轴（随地球自转）；
 *   · GEO 环：地球赤道面（ICRF xy，忽略岁差）。
 */

import {
  Cartesian2, Cartesian3, Color, DistanceDisplayCondition, LabelStyle, Material, Matrix3, Matrix4, PolylineCollection,
  type Entity, type Viewer, CallbackProperty, NearFarScalar,
} from "cesium";
import {
  GEO_RE, RE_KM, bowShockR, dipoleAxisIcrf, dipoleFieldLine, shueR, type MagnetoState,
} from "../../utils/magnetosphere";
import { AU_KM } from "./helioCoords";
import { ui } from "../../utils/fonts";
import { textOf, fill } from "../../i18n/catalog";

import { currentLanguage } from "../../i18n/store";

import { P6C_SOLAR_DATA } from "../../i18n/catalogs/p6cSolarData";


const D2R = Math.PI / 180;
const ECL_POLE: [number, number, number] = [0, -Math.sin(23.4392911 * D2R), Math.cos(23.4392911 * D2R)];

export interface MagnetoLayerOptions {
  scale: number; simNow: () => number; earth: () => Cartesian3 | undefined;
}
export interface MagnetoLayerControl { set: (state: MagnetoState | null, visible: boolean) => void; destroy: () => void }

type V = [number, number, number];
const norm = (a: V): V => { const n = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function frameMatrix(x: V, y: V, z: V, origin: Cartesian3, s: number, out: Matrix4): Matrix4 {
  const rot = new Matrix3(x[0] * s, y[0] * s, z[0] * s, x[1] * s, y[1] * s, z[1] * s, x[2] * s, y[2] * s, z[2] * s);
  return Matrix4.fromRotationTranslation(rot, origin, out);
}

export function installMagnetoLayer(viewer: Viewer, opt: MagnetoLayerOptions): MagnetoLayerControl {
  const reScene = (RE_KM / AU_KM) * opt.scale;                    // 1 Re 对应的场景单位
  // 离地球 0.03 AU（约 700 Re）以外不画。不能用折线自带的 distanceDisplayCondition：它按未经 modelMatrix 变换的包围球
  // 算距离（局部原点 = 场景原点 = 太阳），于是永远「太远」。改为每帧按相机到地球的距离开关。
  const FAR = 0.03 * opt.scale;
  const far = new DistanceDisplayCondition(0, FAR);
  const mp = viewer.scene.primitives.add(new PolylineCollection()) as PolylineCollection;     // 磁层顶 + 弓激波
  const belts = viewer.scene.primitives.add(new PolylineCollection()) as PolylineCollection;  // 辐射带 + 等离子体层顶
  const eq = viewer.scene.primitives.add(new PolylineCollection()) as PolylineCollection;    // GEO 环
  let state: MagnetoState | null = null;
  let visible = false;
  const mat = (css: string, a: number) => Material.fromType("Color", { color: Color.fromCssColorString(css).withAlpha(a) });
  const add = (c: PolylineCollection, pts: V[], css: string, a: number, w = 1) => {
    if (pts.length > 1) c.add({ positions: pts.map((p) => new Cartesian3(p[0], p[1], p[2])), width: w, material: mat(css, a) });
  };

  // GEO 环：固定几何
  const ring: V[] = [];
  for (let k = 0; k <= 96; k++) { const a = (k / 96) * 2 * Math.PI; ring.push([GEO_RE * Math.cos(a), GEO_RE * Math.sin(a), 0]); }
  add(eq, ring, "#cbd5e1", 0.5, 1);

  const label: Entity = viewer.entities.add({
    position: new CallbackProperty(() => {
      const e = opt.earth();
      if (!e || !state?.r0) return e;
      const s = norm([-e.x, -e.y, -e.z]);
      return new Cartesian3(e.x + s[0] * state.r0 * reScene, e.y + s[1] * state.r0 * reScene, e.z + s[2] * state.r0 * reScene);
    }, false) as never,
    show: new CallbackProperty(() => visible && !!state?.r0, false) as never,
    label: {
      text: new CallbackProperty(() => (state?.r0 ? fill(textOf(currentLanguage(), P6C_SOLAR_DATA.solarMagnetoLabel, "p6cSolarData", "solarMagnetoLabel"), { r0: state.r0.toFixed(1), geo: state.geoExposed ? textOf(currentLanguage(), P6C_SOLAR_DATA.solarMagnetoGeoExposed, "p6cSolarData", "solarMagnetoGeoExposed") : "" }) : ""), false) as never,
      font: ui("11px"), fillColor: Color.fromCssColorString("#67e8f9"), outlineColor: Color.BLACK, outlineWidth: 2,
      style: LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cartesian2(8, -8), distanceDisplayCondition: far,
      scaleByDistance: new NearFarScalar(reScene * 20, 1, reScene * 600, 0.6),
    },
  });

  const rebuild = () => {
    mp.removeAll(); belts.removeAll();
    if (!state) return;
    if (state.r0 != null && state.alpha != null) {
      const m = { r0: state.r0, alpha: state.alpha };
      const surf = (r: (t: number) => number | null, thetaMax: number, phiStep: number, css: string, a: number) => {
        for (let phi = 0; phi < 360; phi += phiStep) {
          const line: V[] = [];
          for (let th = 0; th <= thetaMax; th += 3) {
            const rr = r(th * D2R);
            if (rr == null) break;
            line.push([rr * Math.cos(th * D2R), rr * Math.sin(th * D2R) * Math.cos(phi * D2R), rr * Math.sin(th * D2R) * Math.sin(phi * D2R)]);
          }
          add(mp, line, css, a);
        }
      };
      surf((t) => shueR(m, t), 150, 30, "#67e8f9", 0.55);
      for (const th of [60, 90, 120]) {
        const rr = shueR(m, th * D2R), pts: V[] = [];
        for (let k = 0; k <= 72; k++) { const p = (k / 72) * 2 * Math.PI; pts.push([rr * Math.cos(th * D2R), rr * Math.sin(th * D2R) * Math.cos(p), rr * Math.sin(th * D2R) * Math.sin(p)]); }
        add(mp, pts, "#67e8f9", 0.35);
      }
      if (state.bowShock != null) surf((t) => bowShockR(state!.bowShock!, t), 135, 45, "#fbbf24", 0.45);
    }
    const lpp = state.lpp ?? 4.5;
    for (let phi = 0; phi < 360; phi += 30) {
      for (const L of [1.4, 1.8, 2.2]) add(belts, dipoleFieldLine(L, phi * D2R), "#ff8a65", 0.4);
      for (let L = Math.max(3, lpp + 0.3); L <= 6.6; L += 0.7) add(belts, dipoleFieldLine(L, phi * D2R), "#60a5fa", 0.35);
      if (phi % 60 === 0) add(belts, dipoleFieldLine(lpp, phi * D2R), "#f8fafc", 0.6, 1.4);
    }
  };

  const m1 = new Matrix4(), m2 = new Matrix4(), m3 = new Matrix4();
  const remove = viewer.scene.preRender.addEventListener(() => {
    const show = visible && !!state;
    mp.show = belts.show = eq.show = show;
    if (!show) return;
    const e = opt.earth();
    if (!e || Cartesian3.distance(viewer.camera.positionWC, e) > FAR) { mp.show = belts.show = eq.show = false; return; }
    const x = norm([-e.x, -e.y, -e.z]);
    const y = norm(cross(ECL_POLE, x));
    mp.modelMatrix = frameMatrix(x, y, cross(x, y), e, reScene, m1);
    const z = dipoleAxisIcrf(opt.simNow());
    const bx = norm(cross(y, z)), by = cross(z, bx);
    belts.modelMatrix = frameMatrix(bx, by, z, e, reScene, m2);
    eq.modelMatrix = frameMatrix([1, 0, 0], [0, 1, 0], [0, 0, 1], e, reScene, m3);
  });

  return {
    set(next, vis) {
      const changed = !next || !state || next.r0 !== state.r0 || next.lpp !== state.lpp || next.bowShock !== state.bowShock;
      state = next; visible = vis;
      if (changed) rebuild();
      viewer.scene.requestRender();
    },
    destroy() {
      remove();
      viewer.entities.remove(label);
      if (!viewer.isDestroyed()) for (const c of [mp, belts, eq]) viewer.scene.primitives.remove(c);
    },
  };
}
