/**
 * 行星周围的人造天体层：地球轨道的空间站 / 卫星（TLE + SGP4），月球 / 火星轨道器（Horizons 惯性系样本）。
 * 位置 = 母星当前场景位置 + 相对状态向量（km → 场景单位）；相对向量按模拟时刻现算，
 * 所有读取者（标记、近景模型、相机跟随）共用同一份按需缓存，避免各读各的造成的漂移抖动。
 * 选中母星或其任一卫星时，显示该母星所有卫星的轨道（一圈，母星惯性系）；被选中者加亮。
 */
import {
  Cartesian2, Cartesian3, Color, ConstantProperty, CallbackPositionProperty, DistanceDisplayCondition, HorizontalOrigin, LabelStyle,
  Material, Matrix4, PolylineCollection, VerticalOrigin, type Entity, type Viewer,
} from "cesium";
import { AU_KM } from "./solarKepler";
import { hermiteState, inclinationDeg, parseTle, rangeOf, speedOf, tleState, type InertialSample, type StateVector, type TleBody, type Vec3 } from "./solarOrbitalMath";
import { CRAFT_MODELS, earthSatId, planetOrbiterId, registerEyesModel } from "./solarTextures";
import { bodyPole } from "./solarRotation";

const UNIT_KM = AU_KM / 100_000_000; // 一个场景单位 = 1.496 km
export const SAT_KIND_COLOR: Record<string, string> = {
  station: "#ffd166", observatory: "#9ecbff", earth: "#7ee787", weather: "#ffb454", science: "#c4a7ff", orbiter: "#ffb454",
};
export const SAT_KIND_LABEL: Record<string, string> = {
  station: "空间站", observatory: "空间天文台", earth: "对地观测", weather: "气象卫星", science: "科学卫星", orbiter: "行星轨道器",
};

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
  const out: OrbitalSat[] = [];
  for (const it of items) {
    const body: TleBody | null = parseTle(it.tle[0], it.tle[1]);
    if (!body) continue;
    const id = earthSatId(it.norad);
    registerEyesModel(id, it.model);
    out.push({ id, name: it.name, en: it.en, agency: it.agency, country: it.country, kind: it.kind, parentId: 399, parentName: "地球",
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
    out.push({ id, name: it.name, agency: it.agency, kind: "orbiter", parentId, parentName, source: "JPL Horizons 星历",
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
        text: sat.name.replace(/\s*[（(].*$/, ""), font: "11px sans-serif", fillColor: Color.fromCssColorString("#cfd9e6"), outlineColor: Color.BLACK, outlineWidth: 2,
        style: LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cartesian2(9, -8), horizontalOrigin: HorizontalOrigin.LEFT, verticalOrigin: VerticalOrigin.CENTER,
        distanceDisplayCondition: new DistanceDisplayCondition(0, reach * 0.3),
      },
    });
    entities.set(sat.id, entity);
  }

  // ── 轨道线：每个母星一个 PolylineCollection（modelMatrix 平移到母星），相对母星质心的惯性系折线 ──
  interface Line { sat: OrbitalSat; poly: { show: boolean; positions: Cartesian3[]; material: Material; width: number }; builtAt: number; active: boolean }
  const collections = new Map<number, PolylineCollection>();
  const lines = new Map<number, Line>();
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
      line.poly.show = true;
    }
  };

  const compute = () => {
    refresh();
    const ms = lastEpoch;
    const focusParent = selected !== null ? (byId.get(selected)?.parentId ?? (PARENT_RADIUS_KM[selected] ? selected : null)) : null;
    for (const line of lines.values()) line.poly.show = false;
    if (visible && focusParent !== null) {
      for (const sat of sats) if (sat.parentId === focusParent) ensureLine(sat, ms, sat.id === selected);
    }
    for (const [parentId, collection] of collections) {
      const parent = parents.get(parentId);
      collection.show = Boolean(parent) && visible;
      if (parent) collection.modelMatrix = Matrix4.fromTranslation(parent, collection.modelMatrix);
    }
  };
  const remove = viewer.scene.preRender.addEventListener(compute);

  const apply = () => {
    for (const sat of sats) {
      const entity = entities.get(sat.id);
      if (!entity) continue;
      const active = sat.id === selected;
      entity.show = visible;
      if (entity.label) entity.label.show = new ConstantProperty(visible);
      // 选中的卫星：标记 / 标签的锚点就是模型原点（在模型几何内部），带深度测试会和模型表面互相「打架」一闪一闪；
      // 选中时关掉深度测试（标记画在最上层），未选中的仍参与深度测试，躲在母星背面时被遮住。
      const depth = new ConstantProperty(active ? Number.POSITIVE_INFINITY : 0);
      if (entity.billboard) entity.billboard.disableDepthTestDistance = depth;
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
    setSelected(id) { selected = id; apply(); },
    setVisible(show) { visible = show; apply(); },
    dispose() {
      remove();
      if (viewer.isDestroyed()) return;
      for (const e of entities.values()) viewer.entities.remove(e);
      for (const c of collections.values()) viewer.scene.primitives.remove(c);
    },
  };
}
