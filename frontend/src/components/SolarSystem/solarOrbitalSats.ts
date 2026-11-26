/**
 * 行星周围的人造天体层：地球轨道的空间站 / 卫星（TLE + SGP4），月球 / 火星轨道器（Horizons 惯性系样本）。
 * 位置 = 母星当前场景位置 + 相对状态向量（km → 场景单位）；相对向量按模拟时刻现算，
 * 所有读取者（标记、近景模型、相机跟随）共用同一份按需缓存，避免各读各的造成的漂移抖动。
 * 选中母星或其任一卫星时，显示该母星所有卫星的轨道（一圈，母星惯性系）；被选中者加亮。
 */
import {
  BillboardCollection, LabelCollection, Cartesian2, Cartesian3, Color, ConstantProperty, CallbackPositionProperty, DistanceDisplayCondition, HorizontalOrigin, LabelStyle,
  Material, Matrix4, PolylineCollection, VerticalOrigin, type Entity, type Viewer,
} from "cesium";
import { follow, newFollow, type FollowState } from "./solarFollow";
import { AU_KM } from "./solarKepler";
import { hermiteState, inclinationDeg, parseTle, rangeOf, speedOf, tleState, type InertialSample, type StateVector, type TleBody, type Vec3 } from "./solarOrbitalMath";
import { CRAFT_MODELS, earthSatId, planetOrbiterId, registerEyesModel } from "./solarTextures";
import { bodyPole } from "./solarRotation";
import { ui } from "../../utils/fonts";
import { textOf } from "../../i18n/catalog";

import { currentLanguage } from "../../i18n/store";

import { SOLAR_SAT_TEXT, SOLAR_BODY_TEXT } from "../../i18n/catalogs/solarSystemWorkspaceUi";

import { P6C_SOLAR_DATA } from "../../i18n/catalogs/p6cSolarData";


const UNIT_KM = AU_KM / 100_000_000; // 一个场景单位 = 1.496 km
export const SAT_KIND_COLOR: Record<string, string> = {
  station: "#ffd166", observatory: "#9ecbff", earth: "#7ee787", weather: "#ffb454", science: "#c4a7ff", orbiter: "#ffb454",
};
const SAT_KIND_KEY: Record<string, string> = {
  station: "kindStation", observatory: "kindObservatory", earth: "kindEarth", weather: "kindWeather", science: "kindScience", orbiter: "kindOrbiter",
};
export const SAT_KIND_LABEL: Record<string, string> = new Proxy({} as Record<string, string>, {
  get(_, prop: string) {
    const k = SAT_KIND_KEY[prop];
    return k ? textOf(currentLanguage(), SOLAR_SAT_TEXT[k], "solarSystemWorkspace", k, prop) : prop;
  },
});

export interface OrbitalSat {
  id: number;
  name: string;
  en?: string;
  agency: string;
  country?: string;
  kind: string;
  parentId: number;
  parentName: string;
  source: string;
  periodMin: number;
  /** TLE 平均轨道倾角（度，相对地球赤道）；轨道器没有则由状态向量即时计算（相对母星赤道）。 */
  meanInclinationDeg?: number;
  /** 母星质心相对状态（ICRF，km、km/s）；窗口外 / 传播失败返回 null。 */
  state: (ms: number) => StateVector | null;
  hasModel: boolean;
}

export interface EarthSatApi { norad: number; name: string; en: string; agency: string; country: string; kind: string; model: string | null; tle: [string, string] }
export interface OrbiterApi { id: number; name: string; agency: string; period_h?: number; inertial?: InertialSample[] }

export function satsFromEarthApi(items: EarthSatApi[]): OrbitalSat[] {
  const earthName = textOf(currentLanguage(), SOLAR_BODY_TEXT["399"], "solarSystemWorkspace", "399");
  const out: OrbitalSat[] = [];
  for (const it of items) {
    const body: TleBody | null = parseTle(it.tle[0], it.tle[1]);
    if (!body) continue;
    const id = earthSatId(it.norad);
    registerEyesModel(id, it.model);
    out.push({ id, name: it.name, en: it.en, agency: it.agency, country: it.country, kind: it.kind, parentId: 399, parentName: earthName,
      source: "NORAD TLE · SGP4", periodMin: body.periodMin, meanInclinationDeg: body.inclinationDeg, state: ms => tleState(body, ms), hasModel: Boolean(it.model) });
  }
  return out;
}

export function satsFromOrbiterApi(items: OrbiterApi[], parentId: number, parentName: string): OrbitalSat[] {
  const out: OrbitalSat[] = [];
  for (const it of items) {
    if (!it.inertial || it.inertial.length < 10) continue;
    const samples = it.inertial;
    const id = planetOrbiterId(it.id);
    out.push({ id, name: it.name, agency: it.agency, kind: "orbiter", parentId, parentName, source: `JPL Horizons ${it.id}（${textOf(currentLanguage(), P6C_SOLAR_DATA.ephemeris, "p6cSolarData", "ephemeris")}）`,
      periodMin: (it.period_h ?? 2) * 60, state: ms => hermiteState(samples, ms), hasModel: Boolean(CRAFT_MODELS[id]) });
  }
  return out;
}

let dotCache: string | null = null;
function dotUrl(): string {
  if (dotCache !== null) return dotCache;
  if (typeof document === "undefined") return (dotCache = "");
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const g = c.getContext("2d");
  if (!g) return (dotCache = "");
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 15);
  grad.addColorStop(0, "rgba(255,255,255,1)"); grad.addColorStop(0.4, "rgba(255,255,255,.95)");
  grad.addColorStop(0.55, "rgba(255,255,255,.3)"); grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 32, 32);
  return (dotCache = c.toDataURL("image/png"));
}

export interface SatInfo { altKm: number; speedKmS: number; rangeKm: number; inclinationDeg: number | null }
export interface OrbitalSatsControl {
  positionOf(id: number): Cartesian3 | undefined;
  has(id: number): boolean;
  sat(id: number): OrbitalSat | undefined;
  /** 距母星质心的距离、速度；高度 = 距离 − 母星半径。 */
  info(id: number): SatInfo | undefined;
  /** 姿态所需：母星当前位置与归一化的轨道速度方向。 */
  frameOf(id: number): { parent: Cartesian3; velocity: Cartesian3 } | undefined;
  setSelected(id: number | null): void;
  /** 帧起点调用：作废本帧位置缓存（由工作区在 clock.onTick 里统一调用，保证先于相机跟随与实体更新）。 */
  invalidate(): void;
  /** 帧起点调用：同步轨道线与选中标记的位置（先于实体更新，保证与相机同帧）。 */
  syncFrame(): void;
  setVisible(show: boolean): void;
  dispose(): void;
}

/** 相机进入母星这个距离（场景单位）内才显示卫星；半径之外按系统尺度取值。 */
const PARENT_RADIUS_KM: Record<number, number> = { 399: 6378.1, 301: 1737.4, 499: 3396.2 };
const REACH: Record<number, number> = { 399: 120_000, 301: 25_000, 499: 40_000 };

export function installOrbitalSats(viewer: Viewer, sats: OrbitalSat[], options: {
  epochMs: () => number;
  parentPosition: (id: number) => Cartesian3 | undefined;
  selectedMarker: string;
}): OrbitalSatsControl {
  const byId = new Map(sats.map(s => [s.id, s]));
  const entities = new Map<number, Entity>();
  const positions = new Map<number, Cartesian3>();
  const states = new Map<number, StateVector>();
  const dot = dotUrl();
  let selected: number | null = null;
  let visible = true;
  let lastEpoch = Number.NaN;
  // 每帧（Cesium clock.onTick）作废一次缓存：暂停播放时模拟时刻不变，但母星位置仍会随采样混合移动，
  // 只按模拟时刻缓存会让卫星停在旧的母星位置上；母星位置同时存下来，轨道线平移也用同一份，保证一帧内一致。
  let frame = 0, lastFrame = -1;
  const parents = new Map<number, Cartesian3>();

  const refresh = () => {
    const ms = options.epochMs();
    if (ms === lastEpoch && frame === lastFrame) return;
    lastEpoch = ms; lastFrame = frame;
    for (const sat of sats) {
      const st = sat.state(ms), parent = options.parentPosition(sat.parentId);
      if (parent) parents.set(sat.parentId, Cartesian3.clone(parent, parents.get(sat.parentId)));
      if (!st || !parent) { positions.delete(sat.id); states.delete(sat.id); continue; }
      states.set(sat.id, st);
      let out = positions.get(sat.id);
      if (!out) { out = new Cartesian3(); positions.set(sat.id, out); }
      out.x = parent.x + st.r[0] / UNIT_KM; out.y = parent.y + st.r[1] / UNIT_KM; out.z = parent.z + st.r[2] / UNIT_KM;
    }
  };

  for (const sat of sats) {
    const color = Color.fromCssColorString(SAT_KIND_COLOR[sat.kind] ?? "#cfd9e6");
    const reach = REACH[sat.parentId] ?? 30_000;
    const entity = viewer.entities.add({
      id: String(sat.id), name: sat.name,
      position: new CallbackPositionProperty(() => { refresh(); return positions.get(sat.id); }, false),
      billboard: dot ? { image: dot, width: sat.kind === "station" ? 12 : 9, height: sat.kind === "station" ? 12 : 9, color, distanceDisplayCondition: new DistanceDisplayCondition(0, reach) } : undefined,
      point: dot ? undefined : { pixelSize: 4, color },
      label: {
        text: sat.name.replace(/\s*[（(].*$/, ""), font: ui("11px"), fillColor: Color.fromCssColorString("#cfd9e6"), outlineColor: Color.BLACK, outlineWidth: 2,
        style: LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cartesian2(9, -8), horizontalOrigin: HorizontalOrigin.LEFT, verticalOrigin: VerticalOrigin.CENTER,
        distanceDisplayCondition: new DistanceDisplayCondition(0, reach * 0.3),
      },
    });
    entities.set(sat.id, entity);
  }

  // ── 选中卫星的标记 / 标签：独立的图元集合，锚在卫星当前位置（modelMatrix 平移，本地坐标恒为 0）──
  // ⚠️ Cesium 的 billboard / label 在 GPU 里用「高位 + 低位」float32 编码世界坐标，低位按 65536 取模，精度约 4 mm。
  // 本场景把 1 个单位（≈1.5 km）当 1 米用，国际空间站只有 7.5 cm 大、相机离它 6 cm：
  // 实体 billboard 的位置舍入误差（几毫米）相当于几十个像素，标记和文字随卫星移动一跳一跳地抖。
  // 模型走 CPU 双精度 modelView 所以不抖。改成锚在卫星上的集合后，相对坐标恒为 0，没有舍入误差。
  const markCol = viewer.scene.primitives.add(new BillboardCollection({ scene: viewer.scene })) as BillboardCollection;
  const labelCol = viewer.scene.primitives.add(new LabelCollection({ scene: viewer.scene })) as LabelCollection;
  const mark = markCol.add({ position: Cartesian3.ZERO, image: options.selectedMarker, width: 30, height: 30, show: false, disableDepthTestDistance: Number.POSITIVE_INFINITY });
  const markLabel = labelCol.add({
    position: Cartesian3.ZERO, text: "", font: ui("600 12px"), fillColor: Color.WHITE, outlineColor: Color.BLACK, outlineWidth: 3, style: LabelStyle.FILL_AND_OUTLINE,
    pixelOffset: new Cartesian2(20, -10), horizontalOrigin: HorizontalOrigin.LEFT, verticalOrigin: VerticalOrigin.CENTER, show: false, disableDepthTestDistance: Number.POSITIVE_INFINITY,
  });

  // ── 轨道线：每个母星一个 PolylineCollection（modelMatrix 平移到母星），相对母星质心的惯性系折线 ──
  interface Line { sat: OrbitalSat; poly: { show: boolean; positions: Cartesian3[]; material: Material; width: number }; builtAt: number; active: boolean }
  const collections = new Map<number, PolylineCollection>();
  const lines = new Map<number, Line>();
  const want = new Set<number>();
  const rebuildIds = new Set<number>();
  const REBUILD_BUDGET = 2;   // 一条线 221 次 SGP4；GEO 走深空分支（dspace）更贵，快速播放时每帧至多重建 2 条
  const colFollow = new Map<number, FollowState>();
  const COUNT = 220;
  const buildPoints = (sat: OrbitalSat, ms: number): Cartesian3[] => {
    const periodMs = sat.periodMin * 60_000;
    // 窗口以当前时刻为中心：轨道样本只覆盖一个窗口时（行星轨道器）两侧都有数据；TLE 则任何时刻都能传播
    const start = ms - periodMs * 0.5;
    const pts: Cartesian3[] = [];
    for (let k = 0; k <= COUNT; k++) {
      const st = sat.state(start + (periodMs * k) / COUNT);
      if (st) pts.push(new Cartesian3(st.r[0] / UNIT_KM, st.r[1] / UNIT_KM, st.r[2] / UNIT_KM));
    }
    return pts;
  };
  const materialFor = (sat: OrbitalSat, active: boolean) =>
    Material.fromType("Color", { color: Color.fromCssColorString(SAT_KIND_COLOR[sat.kind] ?? "#cfd9e6").withAlpha(active ? 0.9 : 0.4) });
  const ensureLine = (sat: OrbitalSat, ms: number, active: boolean) => {
    let collection = collections.get(sat.parentId);
    if (!collection) { collection = viewer.scene.primitives.add(new PolylineCollection()) as PolylineCollection; collections.set(sat.parentId, collection); }
    let line = lines.get(sat.id);
    const stale = !line || Math.abs(ms - line.builtAt) > Math.min(sat.periodMin * 60_000 * 0.2, 30 * 60_000);
    // 快速播放时每条线几乎每帧都「过期」：76 条 × 221 次 SGP4 一帧就是 1.7 万次（OPT-003）。
    // 已有的线按预算轮换重建（最旧的优先，见 compute），新线照常立即建。
    if (stale && line && !rebuildIds.has(sat.id)) { want.add(sat.id); return; }
    if (stale) {
      const pts = buildPoints(sat, ms);
      if (pts.length < 8) { if (line) line.poly.show = false; return; }
      if (!line) {
        const poly = collection.add({ positions: pts, width: active ? 2.2 : 1.2, material: materialFor(sat, active) });
        line = { sat, poly: poly as unknown as Line["poly"], builtAt: ms, active };
        lines.set(sat.id, line);
      } else { line.poly.positions = pts; line.builtAt = ms; }
    }
    if (line) {
      if (line.active !== active) { line.poly.width = active ? 2.2 : 1.2; line.poly.material = materialFor(sat, active); line.active = active; }
      want.add(sat.id);
    }
  };

  // 选中卫星的轨道线：同样锚在卫星上（折线点 = 轨道点 − 卫星位置，modelMatrix 平移到卫星），
  // 卫星附近的线段本地坐标很小，避开 GPU 高低位编码在 ~4600 单位量级上约 0.3 mm 的舍入（贴近时会让线微微抖）。
  // 代价是每帧重写一条 221 点折线的顶点，量很小。
  const activeCol = viewer.scene.primitives.add(new PolylineCollection()) as PolylineCollection;
  let activeLine: { id: number; poly: Line["poly"]; base: Cartesian3[]; builtAt: number } | null = null;
  const syncActiveLine = (ms: number, sat: OrbitalSat | undefined, at: Cartesian3 | undefined) => {
    const parent = sat ? parents.get(sat.parentId) : undefined;
    const st = sat ? states.get(sat.id) : undefined;
    if (!visible || !sat || !at || !parent || !st) { activeCol.show = false; return; }
    const stale = !activeLine || activeLine.id !== sat.id || Math.abs(ms - activeLine.builtAt) > Math.min(sat.periodMin * 60_000 * 0.2, 30 * 60_000);
    if (stale) {
      const base = buildPoints(sat, ms);
      if (base.length < 8) { activeCol.show = false; return; }
      if (!activeLine) {
        const poly = activeCol.add({ positions: base, width: 2.2, material: materialFor(sat, true) }) as unknown as Line["poly"];
        activeLine = { id: sat.id, poly, base, builtAt: ms };
      } else {
        if (activeLine.id !== sat.id) activeLine.poly.material = materialFor(sat, true);
        activeLine.id = sat.id; activeLine.base = base; activeLine.builtAt = ms;
      }
    }
    if (!activeLine) return;
    const ax = st.r[0] / UNIT_KM, ay = st.r[1] / UNIT_KM, az = st.r[2] / UNIT_KM;
    activeLine.poly.positions = activeLine.base.map(p => new Cartesian3(p.x - ax, p.y - ay, p.z - az));
    activeCol.modelMatrix = Matrix4.fromTranslation(at, activeCol.modelMatrix);
    activeCol.show = true;
  };

  const compute = () => {
    refresh();
    const ms = lastEpoch;
    const focusParent = selected !== null ? (byId.get(selected)?.parentId ?? (PARENT_RADIUS_KM[selected] ? selected : null)) : null;
    // 先算出这一帧要显示哪些线，再只改变化了的：以前先全部置 false 再逐条置 true，每条线每帧都被标脏，
    // 聚焦地球时 76 条 × 221 点每帧整组重写（OPT-003）
    want.clear();
    if (visible && focusParent !== null) {
      // 每帧至多重建 REBUILD_BUDGET 条已过期的线，按上次重建时刻从旧到新
      rebuildIds.clear();
      const stale: Line[] = [];
      for (const sat of sats) {
        if (sat.parentId !== focusParent || sat.id === selected) continue;
        const line = lines.get(sat.id);
        if (line && Math.abs(ms - line.builtAt) > Math.min(sat.periodMin * 60_000 * 0.2, 30 * 60_000)) stale.push(line);
      }
      stale.sort((a, b) => Math.abs(ms - b.builtAt) - Math.abs(ms - a.builtAt));
      for (const l of stale.slice(0, REBUILD_BUDGET)) rebuildIds.add(l.sat.id);
      for (const sat of sats) if (sat.parentId === focusParent && sat.id !== selected) ensureLine(sat, ms, false);
    }
    for (const [id, line] of lines) { const v = want.has(id); if (line.poly.show !== v) line.poly.show = v; }
    syncActiveLine(ms, selected !== null ? byId.get(selected) : undefined, selected !== null ? positions.get(selected) : undefined);
    for (const [parentId, collection] of collections) {
      const parent = parents.get(parentId);
      collection.show = Boolean(parent) && visible;
      if (parent && collection.show) {
        let st = colFollow.get(parentId); if (!st) { st = newFollow(); colFollow.set(parentId, st); }
        follow(viewer, collection, st, parent);
      }
    }
    const at = selected !== null && byId.has(selected) ? positions.get(selected) : undefined;
    const show = Boolean(at) && visible;
    mark.show = show; markLabel.show = show;
    if (at) {
      Matrix4.fromTranslation(at, markCol.modelMatrix);
      Matrix4.fromTranslation(at, labelCol.modelMatrix);
      // ⚠️ SCENE3D 下 BillboardCollection 只在「内容变化」时才用 modelMatrix 重算裁剪包围球（_boundingVolumeDirty），
      // 单独改 modelMatrix 不会刷新：包围球停在旧位置，集合被视锥剔除，标记与文字在放大后整个消失。
      // 每帧手动置脏，让包围球跟着新的 modelMatrix 走（Label 内部是两个 BillboardCollection）。
      const touch = (c: unknown) => { if (c && typeof c === "object" && "_boundingVolumeDirty" in c) (c as { _boundingVolumeDirty: boolean })._boundingVolumeDirty = true; };
      touch(markCol);
      const inner = labelCol as unknown as { _glyphBillboardCollection?: unknown; _backgroundBillboardCollection?: unknown };
      touch(inner._glyphBillboardCollection);
      touch(inner._backgroundBillboardCollection);
    }
  };
  // 兜底：工作区会在每帧开头（clock.onTick，实体更新之前）调用 syncFrame；没调用时也在 preRender 同步一次。
  const remove = viewer.scene.preRender.addEventListener(compute);

  const apply = () => {
    for (const sat of sats) {
      const entity = entities.get(sat.id);
      if (!entity) continue;
      const active = sat.id === selected;
      entity.show = visible;
      // 选中的卫星由上面的锚定集合画标记与标签，实体自己的 billboard / label 隐藏（避免两套重叠）
      if (entity.label) entity.label.show = new ConstantProperty(visible && !active);
      // 选中的卫星：标记 / 标签的锚点就是模型原点（在模型几何内部），带深度测试会和模型表面互相「打架」一闪一闪；
      // 选中时关掉深度测试（标记画在最上层），未选中的仍参与深度测试，躲在母星背面时被遮住。
      const depth = new ConstantProperty(active ? Number.POSITIVE_INFINITY : 0);
      if (entity.billboard) { entity.billboard.disableDepthTestDistance = depth; entity.billboard.show = new ConstantProperty(!active); }
      if (entity.label) entity.label.disableDepthTestDistance = depth;
      if (entity.billboard && dot) {
        (entity.billboard.image as ConstantProperty).setValue(active ? options.selectedMarker : dot);
        const size = active ? 30 : sat.kind === "station" ? 12 : 9;
        (entity.billboard.width as ConstantProperty).setValue(size);
        (entity.billboard.height as ConstantProperty).setValue(size);
      }
    }
  };
  apply();

  return {
    positionOf: id => { refresh(); return positions.get(id); },
    has: id => byId.has(id),
    sat: id => byId.get(id),
    info(id) {
      refresh();
      const st = states.get(id), sat = byId.get(id);
      if (!st || !sat) return undefined;
      const rangeKm = rangeOf(st.r);
      const pole = bodyPole(sat.parentId);
      const incl = sat.meanInclinationDeg ?? (pole ? inclinationDeg(st, pole) : null);
      return { altKm: rangeKm - (PARENT_RADIUS_KM[sat.parentId] ?? 0), speedKmS: speedOf(st.v as Vec3), rangeKm, inclinationDeg: incl };
    },
    frameOf(id) {
      refresh();
      const st = states.get(id), sat = byId.get(id);
      const parent = sat ? options.parentPosition(sat.parentId) : undefined;
      if (!st || !parent) return undefined;
      return { parent, velocity: new Cartesian3(st.v[0], st.v[1], st.v[2]) };
    },
    invalidate() { frame += 1; },
    syncFrame() { compute(); },
    setSelected(id) {
      selected = id; apply();
      const sat = id !== null ? byId.get(id) : undefined;
      if (sat) {
        markLabel.text = sat.name.replace(/\s*[（(].*$/, "");
        mark.color = Color.fromCssColorString(SAT_KIND_COLOR[sat.kind] ?? "#cfd9e6");
      }
    },
    setVisible(show) { visible = show; apply(); },
    dispose() {
      remove();
      if (viewer.isDestroyed()) return;
      for (const e of entities.values()) viewer.entities.remove(e);
      for (const c of collections.values()) viewer.scene.primitives.remove(c);
      viewer.scene.primitives.remove(activeCol);
      viewer.scene.primitives.remove(markCol);
      viewer.scene.primitives.remove(labelCol);
    },
  };
}
