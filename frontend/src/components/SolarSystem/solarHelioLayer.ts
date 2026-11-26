/**
 * 太阳系场景里的日球层空间天气图形：CME 球冠锥体、帕克螺旋场线、耀斑方向标记。
 *
 * · CME：DONKI 最准分析的方向（HEEQ，按发射时刻的地球位置定轴）与半角；前沿距离按 DBM 随模拟时间推进，
 *   从 21.5 R☉ 时刻显示到前沿越过 MAX_AU（2 AU）。前沿是以太阳为心的球冠（单位半径 EllipsoidGeometry 用 maximumCone 裁出锥角，
 *   每帧只改 modelMatrix 缩放，不重建几何）。
 * · 帕克螺旋：每个观测者（行星、航天器）一条，风速取该时刻实测（缺测用 400 km/s 典型值）；
 *   每 250 ms 现实时间重算一次，PolylineCollection 原地改点，不重建实体。
 * · 耀斑：日面源方向上一段 0.12 AU 的短射线（太阳在全景里只有几个像素，真实比例的日面点看不见，故为放大示意）。
 */

import {
  ArcType, CallbackProperty, Cartesian2, Cartesian3, Color, EllipsoidGeometry, GeometryInstance, HorizontalOrigin,
  LabelStyle, Material, MaterialAppearance, NearFarScalar, PolylineCollection, Primitive, Quaternion, VerticalOrigin, type Entity, type Polyline, type Viewer,
} from "cesium";
import { AU_KM, heeqBasis, heeqToIcrf, parseSourceLocation, unit, type Vec3 } from "./helioCoords";
import { DEFAULT_WIND, dbmDistanceKm, dbmSpeed } from "./helioDbm";
import { parkerLine } from "./helioParker";
import { follow, newFollow } from "./solarFollow";
import type { HelioEvent } from "../../store/spaceWeatherStore";
import { ui } from "../../utils/fonts";
import { textOf, fill } from "../../i18n/catalog";

import { currentLanguage } from "../../i18n/store";

import { P6C_SOLAR_DATA } from "../../i18n/catalogs/p6cSolarData";

import { SOLAR_HELIO_TEXT } from "../../i18n/catalogs/solarSystemWorkspaceUi";


/** CME 显示到前沿越过 2 AU（覆盖水星到火星；更远处 DBM 的一维近似也越不可靠，且几十个慢 CME 会叠成一团）。 */
export const MAX_AU = 2;
/** 帕克螺旋只画 6 AU 以内、且不贴着地球（L1/L2 的航天器与地球同一条线）的观测者。 */
const PARKER_MAX_AU = 6;
const FLARE_RAY_AU = 0.12;
const FLARE_WINDOW_MS = 12 * 3_600_000;

export interface HelioObserver { id: number; name: string; color: string }
export interface HelioLayerOptions {
  scale: number;                                       // 1 AU 对应的场景单位
  simNow: () => number;
  positionOf: (id: number) => Cartesian3 | undefined;  // 场景坐标
  observers: () => HelioObserver[];
  windAt: (ms: number) => number | null;               // 实测太阳风速，null = 缺测
}
export interface HelioLayerState {
  events: HelioEvent[]; visible: boolean; parker: boolean; selected: string | null;
}
export interface HelioLayerControl { set: (s: HelioLayerState) => void; destroy: () => void }

export function cmeColor(speed: number): string {
  return speed >= 2000 ? "#ef4444" : speed >= 1000 ? "#f97316" : speed >= 500 ? "#fbbf24" : "#7dd3fc";
}

/** CME 在 ms 时刻的前沿距离（AU）与速度；未发射或已越过 MAX_AU 返回 null。 */
export function cmeFront(e: HelioEvent, ms: number, wind: number): { au: number; speed: number } | null {
  const g = e.geometry;
  if (!g) return null;
  const t0 = Date.parse(g.time21_5);
  if (!Number.isFinite(t0) || ms < t0) return null;
  const t = (ms - t0) / 1000;
  const au = dbmDistanceKm(t, g.speed, wind) / AU_KM;
  return au > MAX_AU ? null : { au, speed: dbmSpeed(t, g.speed, wind) };
}

/** CME 轴线（ICRF 单位向量），按 21.5 R☉ 时刻的 HEEQ 基计算。 */
export function cmeAxis(e: HelioEvent): Vec3 | null {
  const g = e.geometry;
  if (!g) return null;
  const t0 = Date.parse(g.time21_5);
  return unit(heeqToIcrf(g.lon, g.lat, t0, heeqBasis(t0)));
}

export function installHelioLayer(viewer: Viewer, opt: HelioLayerOptions): HelioLayerControl {
  let state: HelioLayerState = { events: [], visible: false, parker: false, selected: null };
  const cmeEntities = new Map<string, Entity[]>();
  const cmePrims = new Map<string, { update: () => void; destroy: () => void }>();
  const flareEntities = new Map<string, Entity[]>();
  const lines = viewer.scene.primitives.add(new PolylineCollection()) as PolylineCollection;
  const lineById = new Map<number, Polyline>();
  const S = opt.scale;
  const toScene = (p: Vec3) => new Cartesian3(p[0] * S, p[1] * S, p[2] * S);
  const wind = (ms: number) => opt.windAt(ms) ?? DEFAULT_WIND;

  const removeAll = (m: Map<string, Entity[]>) => { for (const es of m.values()) for (const e of es) viewer.entities.remove(e); m.clear(); };

  const buildCme = (e: HelioEvent) => {
    const g = e.geometry!, d = cmeAxis(e)!;
    const half = (g.half_angle * Math.PI) / 180;
    const z = Cartesian3.UNIT_Z;
    const dc = new Cartesian3(d[0], d[1], d[2]);
    const axis = Cartesian3.cross(z, dc, new Cartesian3());
    const ang = Math.acos(Math.max(-1, Math.min(1, Cartesian3.dot(z, dc))));
    const q = Cartesian3.magnitude(axis) < 1e-9 ? Quaternion.IDENTITY : Quaternion.fromAxisAngle(Cartesian3.normalize(axis, axis), ang);
    const color = Color.fromCssColorString(cmeColor(g.speed));
    const launchWind = wind(Date.parse(g.time21_5));
    const front = () => cmeFront(e, opt.simNow(), launchWind);
    const shown = () => state.visible && front() !== null;
    const sel = () => state.selected === e.id;
    // 球冠与前沿圆环 / 母线都按「单位半径、z 轴 = CME 轴线」建一次，每帧只改 modelMatrix 的缩放与显隐。
    // 以前用 Entity ellipsoid + CallbackProperty 半径：Cesium 每帧同步重建整个椭球几何（DynamicGeometryUpdater），
    // 加农暴前后同时在途几十个 CME 时单帧 400 ms 以上（OPT-003）。
    // 球冠只给快速 / 选中的 CME 用：第一次需要时才建（一个时间窗里常有上百个 CME，绝大多数永远不画球冠）
    let cap: Primitive | null = null;
    const makeCap = () => viewer.scene.primitives.add(new Primitive({
      geometryInstances: new GeometryInstance({ geometry: new EllipsoidGeometry({
        radii: new Cartesian3(1, 1, 1), innerRadii: new Cartesian3(0.965, 0.965, 0.965), minimumCone: 0, maximumCone: half,
        vertexFormat: MaterialAppearance.MaterialSupport.BASIC.vertexFormat, stackPartitions: 24, slicePartitions: 48,
      }) }),
      appearance: new MaterialAppearance({ material: Material.fromType("Color", { color: color.withAlpha(0.1) }), translucent: true, flat: true, faceForward: true }),
      modelMatrix: outline.modelMatrix, show: false,
    })) as Primitive;
    const outline = viewer.scene.primitives.add(new PolylineCollection({ show: false })) as PolylineCollection;
    const c0 = Math.cos(half), s0 = Math.sin(half);
    const local = (theta: number) => new Cartesian3(s0 * Math.cos(theta), s0 * Math.sin(theta), c0);
    const ringPts: Cartesian3[] = [];
    for (let i = 0; i <= 48; i++) ringPts.push(local((i / 48) * Math.PI * 2));
    const ringLine = outline.add({ positions: ringPts, width: 1.2, material: Material.fromType("Color", { color: color.withAlpha(0.75) }) });
    const gens: Polyline[] = [];
    for (let k = 0; k < 4; k++) gens.push(outline.add({ positions: [Cartesian3.ZERO, local((k / 4) * Math.PI * 2)], width: 1, material: Material.fromType("Color", { color: color.withAlpha(0.3) }) }));
    const fst = newFollow();
    cmePrims.set(e.id, {
      update: () => {
        const f = state.visible ? front() : null;
        const strong = sel() || g.speed >= 1000;
        outline.show = !!f;
        if (f && strong && !cap) cap = makeCap();
        if (cap) cap.show = !!f && strong;
        for (const l of gens) l.show = !!f && strong;
        if (!f) return;
        // 前沿半径变化不到亚像素就不改：PolylineCollection 改 modelMatrix 会整组重写顶点（solarFollow）
        if (follow(viewer, outline, fst, Cartesian3.ZERO, f.au * S, q) && cap) cap.modelMatrix = outline.modelMatrix;
        else if (cap && cap.modelMatrix !== outline.modelMatrix) cap.modelMatrix = outline.modelMatrix;
        const w = sel() ? 2.4 : 1.2;
        if (ringLine.width !== w) ringLine.width = w;
        const a = sel() ? 0.34 : 0.1;
        if (cap) {
          const mat = (cap.appearance as MaterialAppearance).material;
          if ((mat.uniforms.color as Color).alpha !== a) mat.uniforms.color = color.withAlpha(a);
        }
      },
      destroy: () => { if (!viewer.isDestroyed()) { if (cap) viewer.scene.primitives.remove(cap); viewer.scene.primitives.remove(outline); } },
    });
    const es: Entity[] = [];
    es.push(viewer.entities.add({
      id: `helio-cme-tip-${e.id}`,
      show: new CallbackProperty(() => shown() && (sel() || g.speed >= 1000), false) as never,
      position: new CallbackProperty(() => { const f = front(); return toScene([d[0] * (f?.au ?? 0), d[1] * (f?.au ?? 0), d[2] * (f?.au ?? 0)]); }, false) as never,
      label: {
        text: new CallbackProperty(() => { const f = front(); return f ? `CME · ${Math.round(f.speed)} km/s` : ""; }, false) as never,
        font: ui("11px"), fillColor: color, outlineColor: Color.BLACK, outlineWidth: 2, style: LabelStyle.FILL_AND_OUTLINE,
        pixelOffset: new Cartesian2(0, -14), horizontalOrigin: HorizontalOrigin.CENTER, verticalOrigin: VerticalOrigin.BOTTOM,
        scaleByDistance: new NearFarScalar(S * 0.5, 1, S * 60, 0.6),
      },
    }));
    cmeEntities.set(e.id, es);
  };

  const buildFlare = (e: HelioEvent) => {
    const loc = parseSourceLocation(e.source_location);
    const peak = Date.parse(e.peak ?? e.time);
    if (!loc || !Number.isFinite(peak)) return;
    const d = heeqToIcrf(loc.lon, loc.lat, peak);
    const shown = () => state.visible && Math.abs(opt.simNow() - peak) <= FLARE_WINDOW_MS;
    const tip = toScene([d[0] * FLARE_RAY_AU, d[1] * FLARE_RAY_AU, d[2] * FLARE_RAY_AU]);
    const strong = /^[X]/i.test(e.class ?? "");
    const color = Color.fromCssColorString(strong ? "#ff5a36" : "#ffd166");
    flareEntities.set(e.id, [viewer.entities.add({
      id: `helio-flare-${e.id}`, name: fill(textOf(currentLanguage(), P6C_SOLAR_DATA.helioFlareName, "p6cSolarData", "helioFlareName"), { class: e.class ?? "" }),
      show: new CallbackProperty(shown, false) as never,
      position: tip,
      polyline: { arcType: ArcType.NONE, positions: [Cartesian3.ZERO, tip], width: strong ? 3 : 2, material: color },
      point: { pixelSize: strong ? 8 : 6, color },
      label: {
        text: `${e.class ?? textOf(currentLanguage(), SOLAR_HELIO_TEXT.kindFlr, "solarSystemWorkspace", "kindFlr")} ${e.source_location ?? ""}`, font: ui("11px"), fillColor: color, outlineColor: Color.BLACK,
        outlineWidth: 2, style: LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cartesian2(8, 0), horizontalOrigin: HorizontalOrigin.LEFT,
        scaleByDistance: new NearFarScalar(S * 0.5, 1, S * 60, 0.6),
      },
    })]);
  };

  // 帕克螺旋：节流重算
  let lastParker = 0;
  const updateParker = () => {
    const now = performance.now();
    if (now - lastParker < 250) return;
    lastParker = now;
    lines.show = state.visible && state.parker;
    if (!lines.show) return;
    const ms = opt.simNow();
    const V = wind(ms);
    const basis = heeqBasis(ms);
    const live = new Set<number>();
    const earth = opt.positionOf(399);
    for (const o of opt.observers()) {
      const p = opt.positionOf(o.id);
      if (!p) continue;
      const rAu = Cartesian3.magnitude(p) / S;
      if (rAu > PARKER_MAX_AU || rAu < 0.05) continue;
      if (o.id !== 399 && earth && Cartesian3.distance(p, earth) / S < 0.05) continue;
      const pts = parkerLine([p.x / S, p.y / S, p.z / S], V, ms, 32, basis).map(toScene);
      if (pts.length < 2) continue;
      live.add(o.id);
      const existing = lineById.get(o.id);
      if (existing) existing.positions = pts;
      else lineById.set(o.id, lines.add({ positions: pts, width: 1.2, material: Material.fromType("Color", { color: Color.fromCssColorString(o.color).withAlpha(0.55) }) }));
    }
    for (const [id, l] of lineById) if (!live.has(id)) { lines.remove(l); lineById.delete(id); }
  };
  const remove = viewer.scene.preRender.addEventListener(() => { updateParker(); for (const c of cmePrims.values()) c.update(); });

  return {
    set(next) {
      const changed = next.events !== state.events;
      state = next;
      if (changed) {
        removeAll(cmeEntities); removeAll(flareEntities);
        for (const c of cmePrims.values()) c.destroy(); cmePrims.clear();
        for (const e of next.events) {
          if (e.kind === "CME" && e.geometry) buildCme(e);
          else if (e.kind === "FLR") buildFlare(e);
        }
      }
      lastParker = 0;
      viewer.scene.requestRender();
    },
    destroy() {
      remove();
      removeAll(cmeEntities); removeAll(flareEntities);
      for (const c of cmePrims.values()) c.destroy(); cmePrims.clear();
      if (!viewer.isDestroyed()) viewer.scene.primitives.remove(lines);
    },
  };
}
