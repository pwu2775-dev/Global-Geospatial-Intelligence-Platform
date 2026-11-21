/**
 * 小天体带三维图层：
 *  · 小行星带：SBDB 中 H < 14 的真实根数（约 3.3 万），按时间轴二体传播，按类着色；
 *  · 柯伊伯带：SBDB 全部 TNO（约 8400），按动力学分类着色，另画 30 / 50 AU 参考圆与日球层顶圆；
 *  · 奥尔特云：推断范围的示意点 + 2,000 / 20,000 / 100,000 AU 边界圆、太阳希尔球与比邻星方向。只在相机拉远到 150 AU 以外才显示，
 *    否则这些点会散成满天「假星星」；
 *  · 哈雷彗星：常显整条轨道、当前位置与示意彗尾、近日点 / 远日点（含 JPL 公布的回归日期）。
 */

import {
  ArcType, CallbackProperty, DistanceDisplayCondition, Cartesian2, Cartesian3, Color, ColorMaterialProperty, ConstantPositionProperty, ConstantProperty, LabelStyle, PointPrimitiveCollection, PolylineDashMaterialProperty, VerticalOrigin,
  type Entity, type PointPrimitive, type Viewer,
} from "cesium";
import { ASTEROID_CLASSES, OORT, TNO_COLORS, asteroidClass, oortPoints, propagate } from "./beltsMath";
import { raDecToUnit } from "./solarSky";
import { elementOrbitAu, elementPositionAu, type OrbitElements } from "./solarKepler";
import { HALLEY_EVENTS, tailVector } from "./halleyMath";

export interface BeltsData { asteroids: Float32Array; tnos: Float32Array }
export interface BeltsVisibility { asteroids: boolean; kuiper: boolean; oort: boolean; halley: boolean }
export interface BeltsLayerControl { setData: (d: BeltsData) => void; setHalley: (el: OrbitElements | null) => void; setVisible: (v: BeltsVisibility) => void; destroy: () => void }

const AST_STRIDE = 7, TNO_STRIDE = 8;
const OBL = 23.4392911 * Math.PI / 180;
const ECL_Y = [0, Math.cos(OBL), Math.sin(OBL)];

export function installBeltsLayer(viewer: Viewer, opt: { scale: number; jd: () => number }): BeltsLayerControl {
  const S = opt.scale;
  const ast = viewer.scene.primitives.add(new PointPrimitiveCollection()) as PointPrimitiveCollection;
  const tno = viewer.scene.primitives.add(new PointPrimitiveCollection()) as PointPrimitiveCollection;
  const oort = viewer.scene.primitives.add(new PointPrimitiveCollection()) as PointPrimitiveCollection;
  let vis: BeltsVisibility = { asteroids: false, kuiper: false, oort: false, halley: false };
  let data: BeltsData | null = null;
  let astPts: PointPrimitive[] = [], tnoPts: PointPrimitive[] = [];
  let astXyz = new Float64Array(0), tnoXyz = new Float64Array(0);
  let astJd = NaN, tnoJd = NaN;

  // 奥尔特云示意点：固定
  const o = oortPoints(2500, 4000);
  const cIn = Color.fromCssColorString("#93c5fd").withAlpha(0.55), cOut = Color.fromCssColorString("#c4b5fd").withAlpha(0.4);
  for (let k = 0; k < o.inner.length; k++) {
    oort.add({ position: new Cartesian3(o.xyz[3 * k] * S, o.xyz[3 * k + 1] * S, o.xyz[3 * k + 2] * S), pixelSize: 1.6, color: o.inner[k] ? cIn : cOut });
  }

  const entities: { e: Entity; group: keyof BeltsVisibility; far?: boolean }[] = [];
  const ring = (au: number, css: string, label: string, group: keyof BeltsVisibility, dashed = false) => {
    const pos: Cartesian3[] = [];
    for (let k = 0; k <= 180; k++) {
      const a = (k / 180) * 2 * Math.PI, c = Math.cos(a) * au * S, s = Math.sin(a) * au * S;
      pos.push(new Cartesian3(c, s * ECL_Y[1], s * ECL_Y[2]));
    }
    const color = Color.fromCssColorString(css);
    entities.push({ group, e: viewer.entities.add({
      polyline: { positions: pos, arcType: ArcType.NONE, width: 1.2, material: dashed ? new PolylineDashMaterialProperty({ color: color.withAlpha(0.7), dashLength: 18 }) : color.withAlpha(0.45) },
    }) });
    entities.push({ group, e: viewer.entities.add({
      position: new Cartesian3(0, -au * S * ECL_Y[1], -au * S * ECL_Y[2]),
      label: { text: label, font: "11px sans-serif", fillColor: color, outlineColor: Color.BLACK, outlineWidth: 2, style: LabelStyle.FILL_AND_OUTLINE,
        verticalOrigin: VerticalOrigin.TOP, pixelOffset: new Cartesian2(0, 4),
        // 拉远后小圆的标注会全部挤到太阳上：相机离标注超过圆半径约 60 倍就不画
        distanceDisplayCondition: new DistanceDisplayCondition(0, au * S * 60) },
    }) });
  };
  ring(30, "#38bdf8", "柯伊伯带内缘 30 AU（海王星）", "kuiper");
  ring(50, "#38bdf8", "柯伊伯带外缘 50 AU", "kuiper");
  ring(121.6, "#fbbf24", "日球层顶 ≈ 120 AU（旅行者 1 号 2012 年穿越）", "kuiper", true);
  ring(OORT.innerMin, "#93c5fd", "内奥尔特云（希尔斯云）内缘 ≈ 2,000 AU", "oort");
  ring(OORT.innerMax, "#a5b4fc", "内 / 外奥尔特云分界 ≈ 20,000 AU", "oort");
  ring(OORT.outerMax, "#c4b5fd", "外奥尔特云外缘 ≈ 100,000 AU（1.6 光年）", "oort");
  ring(OORT.sunHill, "#f472b6", "太阳在银河潮汐下的希尔球 ≈ 1 pc（20 万 AU）", "oort", true);
  const px = raDecToUnit(217.4289, -62.6795);
  entities.push({ group: "oort", e: viewer.entities.add({
    position: new Cartesian3(px[0] * OORT.proxima * S, px[1] * OORT.proxima * S, px[2] * OORT.proxima * S),
    point: { pixelSize: 6, color: Color.fromCssColorString("#fca5a5") },
    label: { text: "比邻星 4.25 光年（26.9 万 AU）", font: "11px sans-serif", fillColor: Color.fromCssColorString("#fca5a5"), outlineColor: Color.BLACK,
      outlineWidth: 2, style: LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cartesian2(8, -8) },
  }) });

  // 哈雷彗星：整条轨道常显 + 当前位置（带背向太阳的示意彗尾）+ 近日点 / 远日点标注
  let halley: OrbitElements | null = null;
  const hc = Color.fromCssColorString("#7dd3fc");
  const hPos = () => { const p = halley && elementPositionAu(halley, opt.jd()); return p ? new Cartesian3(p[0] * S, p[1] * S, p[2] * S) : undefined; };
  const fmtD = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const hEntities: Entity[] = [];
  const hOrbit = viewer.entities.add({ polyline: { positions: [], arcType: ArcType.NONE, width: 1.4, material: hc.withAlpha(0.65) } });
  const hBody = viewer.entities.add({
    position: new CallbackProperty(hPos, false) as never,
    point: { pixelSize: 6, color: hc, outlineColor: Color.WHITE, outlineWidth: 1 },
    label: { text: new CallbackProperty(() => { const p = hPos(); return p ? `哈雷彗星 · ${(Cartesian3.magnitude(p) / S).toFixed(2)} AU` : ""; }, false) as never,
      font: "12px sans-serif", fillColor: hc, outlineColor: Color.BLACK, outlineWidth: 2, style: LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cartesian2(10, -10), distanceDisplayCondition: new DistanceDisplayCondition(0, 2500 * S) },
  });
  const hTail = viewer.entities.add({ polyline: { arcType: ArcType.NONE, width: 3,
    positions: new CallbackProperty(() => {
      const p = halley && elementPositionAu(halley, opt.jd()); const t = p && tailVector(p);
      return p && t ? [new Cartesian3(p[0] * S, p[1] * S, p[2] * S), new Cartesian3((p[0] + t[0]) * S, (p[1] + t[1]) * S, (p[2] + t[2]) * S)] : [];
    }, false) as never,
    material: new ColorMaterialProperty(Color.fromCssColorString("#e0f2fe").withAlpha(0.6)) } });
  const hPeri = viewer.entities.add({ label: { text: `近日点 0.57 AU（${fmtD(HALLEY_EVENTS.lastPerihelion)} · 下次 ${fmtD(HALLEY_EVENTS.nextPerihelion)}）`, font: "11px sans-serif",
    fillColor: hc, outlineColor: Color.BLACK, outlineWidth: 2, style: LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cartesian2(8, 10), distanceDisplayCondition: new DistanceDisplayCondition(0, 2500 * S) }, point: { pixelSize: 4, color: hc } });
  const hAph = viewer.entities.add({ label: { text: `远日点 35 AU（${fmtD(HALLEY_EVENTS.aphelion)} 已过，正在返回）`, font: "11px sans-serif",
    fillColor: hc, outlineColor: Color.BLACK, outlineWidth: 2, style: LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cartesian2(8, 10), distanceDisplayCondition: new DistanceDisplayCondition(0, 2500 * S) }, point: { pixelSize: 4, color: hc } });
  hEntities.push(hOrbit, hBody, hTail, hPeri, hAph);
  const setHalley = (el: OrbitElements | null) => {
    halley = el;
    if (!el) return;
    const pts = elementOrbitAu(el, 1024, 40);
    hOrbit.polyline!.positions = new ConstantProperty(pts.map((p) => new Cartesian3(p[0] * S, p[1] * S, p[2] * S)));
    const peri = elementPositionAu(el, el.tp_jd!), aph = elementPositionAu(el, el.tp_jd! + (el.period_days ?? 27728) / 2);
    if (peri) hPeri.position = new ConstantPositionProperty(new Cartesian3(peri[0] * S, peri[1] * S, peri[2] * S));
    if (aph) hAph.position = new ConstantPositionProperty(new Cartesian3(aph[0] * S, aph[1] * S, aph[2] * S));
  };

  const rebuild = () => {
    ast.removeAll(); tno.removeAll(); astPts = []; tnoPts = [];
    if (!data) return;
    const na = Math.floor(data.asteroids.length / AST_STRIDE), nt = Math.floor(data.tnos.length / TNO_STRIDE);
    const ac = ASTEROID_CLASSES.map((c) => Color.fromCssColorString(c.color).withAlpha(0.75));
    for (let k = 0; k < na; k++) {
      const c = asteroidClass(data.asteroids[k * AST_STRIDE], data.asteroids[k * AST_STRIDE + 1]);
      astPts.push(ast.add({ position: Cartesian3.ZERO, pixelSize: c === 0 ? 2.2 : 1.5, color: ac[c] }));
    }
    const tc = TNO_COLORS.map((c) => Color.fromCssColorString(c).withAlpha(0.85));
    for (let k = 0; k < nt; k++) tnoPts.push(tno.add({ position: Cartesian3.ZERO, pixelSize: 2, color: tc[data.tnos[k * TNO_STRIDE + 7]] ?? tc[5] }));
    astXyz = new Float64Array(3 * na); tnoXyz = new Float64Array(3 * nt); astJd = tnoJd = NaN;
  };
  const scratch = new Cartesian3();
  const apply = (pts: PointPrimitive[], xyz: Float64Array) => {
    for (let k = 0; k < pts.length; k++) { scratch.x = xyz[3 * k] * S; scratch.y = xyz[3 * k + 1] * S; scratch.z = xyz[3 * k + 2] * S; pts[k].position = scratch; }
  };

  const remove = viewer.scene.preRender.addEventListener(() => {
    const farOut = Cartesian3.magnitude(viewer.camera.positionWC) > 150 * S;
    ast.show = vis.asteroids && !!data;
    tno.show = vis.kuiper && !!data;
    oort.show = vis.oort && farOut;
    for (const it of entities) it.e.show = vis[it.group] && (it.group !== "oort" || farOut);
    for (const e of hEntities) e.show = vis.halley && !!halley;
    if (!data) return;
    const jd = opt.jd();
    // 小行星每过 1 天、TNO 每过 10 天重算一次（TNO 一天只走千分之几度）
    if (vis.asteroids && !(Math.abs(jd - astJd) < 1)) { propagate(data.asteroids, AST_STRIDE, jd, astXyz); apply(astPts, astXyz); astJd = jd; }
    if (vis.kuiper && !(Math.abs(jd - tnoJd) < 10)) { propagate(data.tnos, TNO_STRIDE, jd, tnoXyz); apply(tnoPts, tnoXyz); tnoJd = jd; }
  });

  return {
    setHalley(el) { setHalley(el); viewer.scene.requestRender(); },
    setData(d) { data = d; rebuild(); viewer.scene.requestRender(); },
    setVisible(v) { vis = v; viewer.scene.requestRender(); },
    destroy() {
      remove();
      if (viewer.isDestroyed()) return;
      for (const c of [ast, tno, oort]) viewer.scene.primitives.remove(c);
      for (const it of entities) viewer.entities.remove(it.e);
      for (const e of hEntities) viewer.entities.remove(e);
    },
  };
}
