/**
 * 小天体带三维图层：
 *  · 小行星带：SBDB 中 H < 14 的真实根数（约 3.3 万），按时间轴二体传播，按类着色、按 H 定大小，底下垫一层由位置撒点得到的密度光晕；
 *  · 柯伊伯带：SBDB 全部 TNO（约 8400），按动力学分类着色，另画 30 / 50 AU 参考圆与日球层顶圆；
 *  · 奥尔特云：推断范围的示意点 + 2,000 / 20,000 / 100,000 AU 边界圆、太阳希尔球与比邻星方向。只在相机拉远到 150 AU 以外才显示，
 *    否则这些点会散成满天「假星星」；
 *  · 哈雷彗星：常显整条轨道、当前位置与示意彗尾、近日点 / 远日点（含 JPL 公布的回归日期）。
 */

import {
  ArcType, DistanceDisplayCondition, Cartesian2, Cartesian3, Color, LabelCollection, Material, PolylineCollection, ConstantPositionProperty, ConstantProperty, LabelStyle, PointPrimitiveCollection, PolylineDashMaterialProperty, VerticalOrigin, BlendOption, NearFarScalar,
  type Entity, type PointPrimitive, type Viewer,
} from "cesium";
import { AST_STRIDE, ASTEROID_CLASSES, H_COL, OORT, TNO_CLS_COL, TNO_COLORS, TNO_STRIDE, asteroidClass, KeplerBatch, oortPoints, splatDensity } from "./beltsMath";
import { installHaze } from "./solarBeltHaze";
import { raDecToUnit } from "./solarSky";
import { elementOrbitAu, elementPositionAu, type OrbitElements } from "./solarKepler";
import { HALLEY_EVENTS, tailVector } from "./halleyMath";
import { ui } from "../../utils/fonts";
import { textOf, fill } from "../../i18n/catalog";

import { currentLanguage } from "../../i18n/store";

import { P6C_SOLAR_DATA } from "../../i18n/catalogs/p6cSolarData";


export interface BeltsData { asteroids: Float32Array; tnos: Float32Array }
export interface BeltsVisibility { asteroids: boolean; kuiper: boolean; oort: boolean; halley: boolean }
export interface BeltsLayerControl { setData: (d: BeltsData) => void; setHalley: (el: OrbitElements | null) => void; setVisible: (v: BeltsVisibility) => void; destroy: () => void }

const OBL = 23.4392911 * Math.PI / 180;
const ECL_Y = [0, Math.cos(OBL), Math.sin(OBL)];

export function installBeltsLayer(viewer: Viewer, opt: { scale: number; jd: () => number }): BeltsLayerControl {
  const S = opt.scale;
  // 全是半透明点：只走半透明一遍（默认 OPAQUE_AND_TRANSLUCENT 要画两遍）
  const points = () => viewer.scene.primitives.add(new PointPrimitiveCollection({ blendOption: BlendOption.TRANSLUCENT })) as PointPrimitiveCollection;
  // 密度光晕先加，画在点的下面
  const astHaze = installHaze(viewer, { radius: 5.8 * S, n: 512, rgb: [214, 190, 150], maxAlpha: 0.42 });
  const tnoHaze = installHaze(viewer, { radius: 62 * S, n: 512, rgb: [130, 170, 220], maxAlpha: 0.26, gamma: 0.8 });
  const ast = points(), tno = points(), oort = points();
  let vis: BeltsVisibility = { asteroids: false, kuiper: false, oort: false, halley: false };
  let data: BeltsData | null = null;
  let astPts: PointPrimitive[] = [], tnoPts: PointPrimitive[] = [];
  let astXyz = new Float64Array(0), tnoXyz = new Float64Array(0);
  let astJd = NaN, tnoJd = NaN, astHazeJd = NaN, tnoHazeJd = NaN;
  let astKb: KeplerBatch | null = null, tnoKb: KeplerBatch | null = null;
  // 墙钟节流（OPT-003）：点位至多每 40 ms 改写一次（快速播放时每帧都过期，3.3 万点每帧重写顶点）；光晕重撒至多每秒一次
  let astWall = 0, tnoWall = 0, astHazeWall = 0, tnoHazeWall = 0;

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
      label: { text: label, font: ui("11px"), fillColor: color, outlineColor: Color.BLACK, outlineWidth: 2, style: LabelStyle.FILL_AND_OUTLINE,
        verticalOrigin: VerticalOrigin.TOP, pixelOffset: new Cartesian2(0, 4),
        // 拉远后小圆的标注会全部挤到太阳上：相机离标注超过圆半径约 60 倍就不画
        distanceDisplayCondition: new DistanceDisplayCondition(0, au * S * 60) },
    }) });
  };
  ring(30, "#38bdf8", "", "kuiper");
  ring(50, "#38bdf8", textOf(currentLanguage(), P6C_SOLAR_DATA.beltsKuiperOuter, "p6cSolarData", "beltsKuiperOuter"), "kuiper");
  ring(121.6, "#fbbf24", textOf(currentLanguage(), P6C_SOLAR_DATA.beltsHeliopause, "p6cSolarData", "beltsHeliopause"), "kuiper", true);
  ring(OORT.innerMin, "#93c5fd", textOf(currentLanguage(), P6C_SOLAR_DATA.beltsOortInner, "p6cSolarData", "beltsOortInner"), "oort");
  ring(OORT.innerMax, "#a5b4fc", textOf(currentLanguage(), P6C_SOLAR_DATA.beltsOortDivide, "p6cSolarData", "beltsOortDivide"), "oort");
  ring(OORT.outerMax, "#c4b5fd", textOf(currentLanguage(), P6C_SOLAR_DATA.beltsOortOuter, "p6cSolarData", "beltsOortOuter"), "oort");
  ring(OORT.sunHill, "#f472b6", textOf(currentLanguage(), P6C_SOLAR_DATA.beltsSunHill, "p6cSolarData", "beltsSunHill"), "oort", true);
  const px = raDecToUnit(217.4289, -62.6795);
  entities.push({ group: "oort", e: viewer.entities.add({
    position: new Cartesian3(px[0] * OORT.proxima * S, px[1] * OORT.proxima * S, px[2] * OORT.proxima * S),
    point: { pixelSize: 6, color: Color.fromCssColorString("#fca5a5") },
    label: { text: textOf(currentLanguage(), P6C_SOLAR_DATA.beltsProxima, "p6cSolarData", "beltsProxima"), font: ui("11px"), fillColor: Color.fromCssColorString("#fca5a5"), outlineColor: Color.BLACK,
      outlineWidth: 2, style: LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cartesian2(8, -8) },
  }) });

  // 哈雷彗星：整条轨道常显 + 当前位置（带背向太阳的示意彗尾）+ 近日点 / 远日点标注
  let halley: OrbitElements | null = null;
  const hc = Color.fromCssColorString("#7dd3fc");
  const fmtD = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const hEntities: Entity[] = [];
  const hOrbit = viewer.entities.add({ polyline: { positions: [], arcType: ArcType.NONE, width: 1.4, material: hc.withAlpha(0.65) } });
  // 彗核点、读数标签与彗尾用图元，只在模拟时刻变化时改写（OPT-003：原先是 CallbackProperty 实体，每帧求值并重写折线顶点）
  const hPoints = viewer.scene.primitives.add(new PointPrimitiveCollection()) as PointPrimitiveCollection;
  const hLabels = viewer.scene.primitives.add(new LabelCollection()) as LabelCollection;
  const hLines = viewer.scene.primitives.add(new PolylineCollection()) as PolylineCollection;
  const hDot = hPoints.add({ position: Cartesian3.ZERO, pixelSize: 6, color: hc, outlineColor: Color.WHITE, outlineWidth: 1, show: false });
  const hText = hLabels.add({ position: Cartesian3.ZERO, text: "", font: ui("12px"), fillColor: hc, outlineColor: Color.BLACK, outlineWidth: 2,
    style: LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cartesian2(10, -10), distanceDisplayCondition: new DistanceDisplayCondition(0, 2500 * S), show: false });
  const hTail = hLines.add({ positions: [Cartesian3.ZERO, Cartesian3.UNIT_X], width: 3, show: false,
    material: Material.fromType("Color", { color: Color.fromCssColorString("#e0f2fe").withAlpha(0.6) }) });
  let hJd = NaN;
  const updateHalley = (on: boolean) => {
    hPoints.show = hLabels.show = hLines.show = on;
    const jd = opt.jd();
    if (!on || !halley || jd === hJd) return;
    hJd = jd;
    const p = elementPositionAu(halley, jd);
    hDot.show = hText.show = !!p;
    if (!p) { hTail.show = false; return; }
    const pos = new Cartesian3(p[0] * S, p[1] * S, p[2] * S);
    hDot.position = pos; hText.position = pos;
    const text = fill(textOf(currentLanguage(), P6C_SOLAR_DATA.beltsHalleyLabel, "p6cSolarData", "beltsHalleyLabel"), { dist: Math.hypot(...p).toFixed(2) });
    if (hText.text !== text) hText.text = text;
    const t = tailVector(p);
    hTail.show = !!t;
    if (t) hTail.positions = [pos, new Cartesian3((p[0] + t[0]) * S, (p[1] + t[1]) * S, (p[2] + t[2]) * S)];
  };
  const hPeri = viewer.entities.add({ label: { text: fill(textOf(currentLanguage(), P6C_SOLAR_DATA.beltsHalleyPerihelion, "p6cSolarData", "beltsHalleyPerihelion"), { last: fmtD(HALLEY_EVENTS.lastPerihelion), next: fmtD(HALLEY_EVENTS.nextPerihelion) }), font: ui("11px"),
    fillColor: hc, outlineColor: Color.BLACK, outlineWidth: 2, style: LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cartesian2(8, 10), distanceDisplayCondition: new DistanceDisplayCondition(0, 2500 * S) }, point: { pixelSize: 4, color: hc } });
  const hAph = viewer.entities.add({ label: { text: fill(textOf(currentLanguage(), P6C_SOLAR_DATA.beltsHalleyAphelion, "p6cSolarData", "beltsHalleyAphelion"), { date: fmtD(HALLEY_EVENTS.aphelion) }), font: ui("11px"),
    fillColor: hc, outlineColor: Color.BLACK, outlineWidth: 2, style: LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cartesian2(8, 10), distanceDisplayCondition: new DistanceDisplayCondition(0, 2500 * S) }, point: { pixelSize: 4, color: hc } });
  hEntities.push(hOrbit, hPeri, hAph);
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
    // 点的大小按绝对星等 H（直径的代理）：谷神星、灶神星这类大天体醒目，H 13 的小天体只是一粒尘
    const sizeOf = (H: number, big: number, mid: number, small: number) => (H < big ? 3.6 : H < mid ? 2.5 : H < small ? 1.9 : 1.5);
    const alphaOf = (H: number, cut: number) => (H < cut ? 0.95 : 0.7);
    const ac = ASTEROID_CLASSES.map((c) => Color.fromCssColorString(c.color));
    const near = new NearFarScalar(0.6 * S, 1.25, 40 * S, 0.6);
    for (let k = 0; k < na; k++) {
      const o = k * AST_STRIDE, H = data.asteroids[o + H_COL];
      const c = asteroidClass(data.asteroids[o], data.asteroids[o + 1]);
      astPts.push(ast.add({ position: Cartesian3.ZERO, pixelSize: sizeOf(H, 6, 9.5, 12), color: ac[c].withAlpha(alphaOf(H, 12)), scaleByDistance: near }));
    }
    const tc = TNO_COLORS.map((c) => Color.fromCssColorString(c));
    const far = new NearFarScalar(5 * S, 1.2, 400 * S, 0.6);
    for (let k = 0; k < nt; k++) {
      const o = k * TNO_STRIDE, H = data.tnos[o + H_COL];
      tnoPts.push(tno.add({ position: Cartesian3.ZERO, pixelSize: sizeOf(H, 3, 5, 7), color: (tc[data.tnos[o + TNO_CLS_COL]] ?? tc[5]).withAlpha(alphaOf(H, 7)), scaleByDistance: far }));
    }
    astXyz = new Float64Array(3 * na); tnoXyz = new Float64Array(3 * nt); astJd = tnoJd = astHazeJd = tnoHazeJd = NaN;
    astKb = new KeplerBatch(data.asteroids, AST_STRIDE); tnoKb = new KeplerBatch(data.tnos, TNO_STRIDE);
  };
  const scratch = new Cartesian3();
  const apply = (pts: PointPrimitive[], xyz: Float64Array) => {
    for (let k = 0; k < pts.length; k++) { scratch.x = xyz[3 * k] * S; scratch.y = xyz[3 * k + 1] * S; scratch.z = xyz[3 * k + 2] * S; pts[k].position = scratch; }
  };

  const remove = viewer.scene.preRender.addEventListener(() => {
    const farOut = Cartesian3.magnitude(viewer.camera.positionWC) > 150 * S;
    ast.show = vis.asteroids && !!data;
    tno.show = vis.kuiper && !!data;
    astHaze.setShow(ast.show); tnoHaze.setShow(tno.show);
    oort.show = vis.oort && farOut;
    for (const it of entities) it.e.show = vis[it.group] && (it.group !== "oort" || farOut);
    for (const e of hEntities) e.show = vis.halley && !!halley;
    updateHalley(vis.halley && !!halley);
    if (!data) return;
    const jd = opt.jd();
    // 小行星每过 1 天、TNO 每过 10 天重算一次（TNO 一天只走千分之几度）
    const now = performance.now();
    if (vis.asteroids && astKb && !(Math.abs(jd - astJd) < 1) && now - astWall >= 40) {
      astKb.propagate(jd, astXyz); apply(astPts, astXyz); astJd = jd; astWall = now;
      // 光晕比点粗得多，几十天才明显变化：偏离上次 20 天以上、且距上次重撒超过 1 s 才重撒
      if (!(Math.abs(jd - astHazeJd) < 20) && now - astHazeWall >= 1000) { astHaze.update(splatDensity(astXyz, 5.8, 512, 2)); astHazeJd = jd; astHazeWall = now; }
    }
    if (vis.kuiper && tnoKb && !(Math.abs(jd - tnoJd) < 10) && now - tnoWall >= 40) {
      tnoKb.propagate(jd, tnoXyz); apply(tnoPts, tnoXyz); tnoJd = jd; tnoWall = now;
      if (!(Math.abs(jd - tnoHazeJd) < 365) && now - tnoHazeWall >= 1000) { tnoHaze.update(splatDensity(tnoXyz, 62, 512, 6)); tnoHazeJd = jd; tnoHazeWall = now; }
    }
  });

  return {
    setHalley(el) { setHalley(el); hJd = NaN; viewer.scene.requestRender(); },
    setData(d) { data = d; rebuild(); viewer.scene.requestRender(); },
    setVisible(v) { vis = v; viewer.scene.requestRender(); },
    destroy() {
      remove();
      if (viewer.isDestroyed()) return;
      for (const c of [ast, tno, oort]) viewer.scene.primitives.remove(c);
      astHaze.destroy(); tnoHaze.destroy();
      for (const it of entities) viewer.entities.remove(it.e);
      for (const e of hEntities) viewer.entities.remove(e);
      for (const c of [hPoints, hLabels, hLines]) viewer.scene.primitives.remove(c);
    },
  };
}
