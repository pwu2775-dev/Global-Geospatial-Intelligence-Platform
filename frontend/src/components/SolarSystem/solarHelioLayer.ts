/**
 * 太阳系场景里的日球层空间天气图形：CME 球冠锥体、帕克螺旋场线、耀斑方向标记。
 *
 * · CME：DONKI 最准分析的方向（HEEQ，按发射时刻的地球位置定轴）与半角；前沿距离按 DBM 随模拟时间推进，
 *   从 21.5 R☉ 时刻显示到前沿越过 MAX_AU（2 AU）。前沿是以太阳为心的球冠（EllipsoidGraphics 的 maximumCone 裁出锥角）。
 * · 帕克螺旋：每个观测者（行星、航天器）一条，风速取该时刻实测（缺测用 400 km/s 典型值）；
 *   每 250 ms 现实时间重算一次，PolylineCollection 原地改点，不重建实体。
 * · 耀斑：日面源方向上一段 0.12 AU 的短射线（太阳在全景里只有几个像素，真实比例的日面点看不见，故为放大示意）。
 */

import {
  ArcType, CallbackProperty, Cartesian2, Cartesian3, Color, ColorMaterialProperty, ConstantPositionProperty, ConstantProperty, HorizontalOrigin,
  LabelStyle, Material, NearFarScalar, PolylineCollection, Quaternion, VerticalOrigin, type Entity, type Polyline, type Viewer,
} from "cesium";
import { AU_KM, heeqBasis, heeqToIcrf, parseSourceLocation, unit, type Vec3 } from "./helioCoords";
import { DEFAULT_WIND, dbmDistanceKm, dbmSpeed } from "./helioDbm";
import { parkerLine } from "./helioParker";
import type { HelioEvent } from "../../store/spaceWeatherStore";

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

function perpendiculars(d: Vec3): [Vec3, Vec3] {
  const a: Vec3 = Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const u = unit([d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]]);
  const v: Vec3 = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
  return [u, v];
}

export function installHelioLayer(viewer: Viewer, opt: HelioLayerOptions): HelioLayerControl {
  let state: HelioLayerState = { events: [], visible: false, parker: false, selected: null };
  const cmeEntities = new Map<string, Entity[]>();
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
    const [u, v] = perpendiculars(d);
    const edge = (theta: number, r: number) => {
      const c = Math.cos(half), s = Math.sin(half);
      return toScene([
        r * (c * d[0] + s * (Math.cos(theta) * u[0] + Math.sin(theta) * v[0])),
        r * (c * d[1] + s * (Math.cos(theta) * u[1] + Math.sin(theta) * v[1])),
        r * (c * d[2] + s * (Math.cos(theta) * u[2] + Math.sin(theta) * v[2])),
      ]);
    };
    const es: Entity[] = [];
    es.push(viewer.entities.add({
      id: `helio-cme-${e.id}`, name: `CME ${e.id}`,
      position: new ConstantPositionProperty(Cartesian3.ZERO),
      orientation: new ConstantProperty(q),
      // 半透明球冠只给选中的和快速 CME；其余只画前沿圆环，避免几十个壳叠成一团
      show: new CallbackProperty(() => shown() && (sel() || g.speed >= 1000), false) as never,
      ellipsoid: {
        radii: new CallbackProperty(() => { const r = (front()?.au ?? 0.01) * S; return new Cartesian3(r, r, r); }, false) as never,
        innerRadii: new CallbackProperty(() => { const r = (front()?.au ?? 0.01) * S * 0.965; return new Cartesian3(r, r, r); }, false) as never,
        minimumCone: 0, maximumCone: half,
        material: new ColorMaterialProperty(new CallbackProperty(() => color.withAlpha(sel() ? 0.34 : 0.1), false) as never),
        outline: false,
      },
    }));
    const ring = new CallbackProperty(() => {
      const f = front(); if (!f) return [];
      const pts: Cartesian3[] = [];
      for (let i = 0; i <= 48; i++) pts.push(edge((i / 48) * Math.PI * 2, f.au));
      return pts;
    }, false);
    es.push(viewer.entities.add({
      id: `helio-cme-ring-${e.id}`, show: new CallbackProperty(shown, false) as never,
      polyline: { arcType: ArcType.NONE, positions: ring as never, width: new CallbackProperty(() => (sel() ? 2.4 : 1.2), false) as never, material: color.withAlpha(0.75) },
    }));
    for (let k = 0; k < 4; k++) {
      const th = (k / 4) * Math.PI * 2;
      es.push(viewer.entities.add({
        id: `helio-cme-gen-${e.id}-${k}`, show: new CallbackProperty(() => shown() && (sel() || g.speed >= 1000), false) as never,
        polyline: {
          arcType: ArcType.NONE,
          positions: new CallbackProperty(() => { const f = front(); return f ? [Cartesian3.ZERO, edge(th, f.au)] : []; }, false) as never,
          width: 1, material: color.withAlpha(0.3),
        },
      }));
    }
    es.push(viewer.entities.add({
      id: `helio-cme-tip-${e.id}`,
      show: new CallbackProperty(() => shown() && (sel() || g.speed >= 1000), false) as never,
      position: new CallbackProperty(() => { const f = front(); return toScene([d[0] * (f?.au ?? 0), d[1] * (f?.au ?? 0), d[2] * (f?.au ?? 0)]); }, false) as never,
      label: {
        text: new CallbackProperty(() => { const f = front(); return f ? `CME · ${Math.round(f.speed)} km/s` : ""; }, false) as never,
        font: "11px sans-serif", fillColor: color, outlineColor: Color.BLACK, outlineWidth: 2, style: LabelStyle.FILL_AND_OUTLINE,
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
      id: `helio-flare-${e.id}`, name: `耀斑 ${e.class ?? ""}`,
      show: new CallbackProperty(shown, false) as never,
      position: tip,
      polyline: { arcType: ArcType.NONE, positions: [Cartesian3.ZERO, tip], width: strong ? 3 : 2, material: color },
      point: { pixelSize: strong ? 8 : 6, color },
      label: {
        text: `${e.class ?? "耀斑"} ${e.source_location ?? ""}`, font: "11px sans-serif", fillColor: color, outlineColor: Color.BLACK,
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
  const remove = viewer.scene.preRender.addEventListener(updateParker);

  return {
    set(next) {
      const changed = next.events !== state.events;
      state = next;
      if (changed) {
        removeAll(cmeEntities); removeAll(flareEntities);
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
      if (!viewer.isDestroyed()) viewer.scene.primitives.remove(lines);
    },
  };
}
