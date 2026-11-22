/**
 * 轨道根数驱动的目标层：卫星 / 矮行星 / 小行星 / 彗星。
 * 位置每帧按连续模拟时钟做二体传播（不走轮询），卫星叠加在母星的实时位置上。
 * 全景下只显示矮行星与彗星的小标记，标签与卫星按相机距离渐显，避免把内太阳系糊成一片。
 */
import {
  ArcType, CallbackPositionProperty, Cartesian2, Cartesian3, Color, ConstantProperty, DistanceDisplayCondition,
  HorizontalOrigin, LabelStyle, Material, Matrix4, NearFarScalar, PolylineCollection, VerticalOrigin,
  type Entity, type Viewer,
} from "cesium";
import { follow, newFollow, type FollowState } from "./solarFollow";
import { elementOrbitAu, elementOrbitLocalAu, elementPositionAu, jdFromMs, meanMotionRadPerDay, type OrbitElements } from "./solarKepler";
import type { CatalogEntry } from "./solarTypes";
import { ui } from "../../utils/fonts";

export const SCENE_SCALE = 100_000_000;
export type ElementKind = "moon" | "dwarf" | "asteroid" | "comet";
export interface ElementLayers { moons: boolean; dwarfs: boolean; asteroids: boolean; comets: boolean; labels: boolean }
export interface ElementBody { id: number; name: string; kind: ElementKind; color: string; elements: OrbitElements; radiusKm?: number; parentId?: number }

/** 目录条目 → 可定位的根数目标；没有根数或 id 非数字的条目被忽略。 */
export function elementBodiesFromCatalog(entries: CatalogEntry[]): ElementBody[] {
  const result: ElementBody[] = [];
  for (const entry of entries) {
    if (typeof entry.id !== "number" || !entry.elements) continue;
    const kind = entry.type as ElementKind;
    if (kind !== "moon" && kind !== "dwarf" && kind !== "asteroid" && kind !== "comet") continue;
    result.push({ id: entry.id, name: shortName(entry.name), kind, color: entry.color ?? "#b9b2a6", elements: entry.elements,
      radiusKm: entry.radius_km ?? undefined, parentId: kind === "moon" ? entry.parent_id : undefined });
  }
  // 日心目标在前：冥王星的位置要先于冥卫一算出来。
  return result.sort((a, b) => Number(a.kind === "moon") - Number(b.kind === "moon"));
}

/** 场景标签用短名：「木卫一 Io」→「木卫一」，纯编号或外文名保持原样。 */
export function shortName(name: string): string {
  const head = name.split(" ")[0];
  return /[一-鿿]/.test(head) ? head : name;
}

let dotMarker: string | null = null;
function dotUrl(): string {
  if (dotMarker !== null) return dotMarker;
  if (typeof document === "undefined") return (dotMarker = "");
  const canvas = document.createElement("canvas");
  canvas.width = 32; canvas.height = 32;
  const ctx = canvas.getContext("2d");
  if (!ctx) return (dotMarker = "");
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 15);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.32, "rgba(255,255,255,.95)");
  g.addColorStop(0.45, "rgba(255,255,255,.28)"); g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 32, 32);
  return (dotMarker = canvas.toDataURL("image/png"));
}

export interface ElementBodiesControl {
  /** 当前帧位置（场景单位，日心）。 */
  positionOf(id: number): Cartesian3 | undefined;
  has(id: number): boolean;
  body(id: number): ElementBody | undefined;
  setLayers(layers: ElementLayers): void;
  setSelected(id: number | null): void;
  dispose(): void;
}

const aphelionAu = (el: OrbitElements) => el.q_au !== undefined && el.e < 1 ? (el.q_au * (1 + el.e)) / (1 - el.e) : Infinity;

const layerOn = (kind: ElementKind, layers: ElementLayers) =>
  kind === "moon" ? layers.moons : kind === "dwarf" ? layers.dwarfs : kind === "asteroid" ? layers.asteroids : layers.comets;

export function installElementBodies(viewer: Viewer, bodies: ElementBody[], options: {
  epochMs: () => number;
  /** 行星等非根数母星的当前位置（场景单位）。 */
  parentPosition: (id: number) => Cartesian3 | undefined;
  selectedMarker: string;
}): ElementBodiesControl {
  const positions = new Map<number, Cartesian3>();
  const byId = new Map(bodies.map(b => [b.id, b]));
  const entities = new Map<number, Entity>();
  const orbitEntities = new Map<number, Entity>();
  const moonOrbits = new Map<number, PolylineCollection>();
  const moonFollow = new Map<number, FollowState>();
  // PolylineCollection 的 distanceDisplayCondition 按未乘 modelMatrix 的局部坐标算距离，
  // 跟着母星平移的轨道环会被永久判为「太远」。这里自己按相机到母星的距离控制显隐。
  const moonRings = new Map<number, { line: { show: boolean }; reach: number }[]>();
  let layers: ElementLayers = { moons: true, dwarfs: true, asteroids: true, comets: true, labels: true };
  let selected: number | null = null;
  const localBuilt = new Map<number, number>();
  let localLine: { id: number; col: PolylineCollection } | null = null;
  const dot = dotUrl();

  // 位置只在「模拟时刻变化」时重算，且任何读取者（实体标记、近景球、相机跟随）读取前都会先 refresh：
  // 之前位置只在 preRender 里更新，实体标记与近景球在它之前读到的是上一帧的值，而相机跟随读到的是本帧值——
  // 贴着小卫星（离它只有几公里）时，母行星每帧移动零点几个单位就变成可见的抖动与漂移。
  let lastEpoch = Number.NaN;
  const refresh = () => {
    const ms = options.epochMs();
    if (ms === lastEpoch) return;
    lastEpoch = ms;
    const jd = jdFromMs(ms);
    for (const body of bodies) {
      const rel = elementPositionAu(body.elements, jd);
      if (!rel) continue;
      let out = positions.get(body.id);
      if (!out) { out = new Cartesian3(); positions.set(body.id, out); }
      out.x = rel[0] * SCENE_SCALE; out.y = rel[1] * SCENE_SCALE; out.z = rel[2] * SCENE_SCALE;
      if (body.parentId !== undefined) {
        const parent = positions.get(body.parentId) ?? options.parentPosition(body.parentId);
        if (!parent) { positions.delete(body.id); continue; }
        Cartesian3.add(out, parent, out);
      }
    }
  };

  const compute = () => {
    refresh();
    const jd = jdFromMs(lastEpoch);
    // 选中的小天体：轨道改为以当前位置为中心的局部加密折线，并用「相对锚点的小数值 + modelMatrix 平移」绘制——
    // 实体折线在几十 AU 外（场景坐标约 1e10）按 float32 取整，贴近时线会偏离天体几十像素；相对坐标就没有这个问题。
    if (selected !== null) {
      const body = byId.get(selected);
      if (body && body.kind !== "moon") {
        const last = localBuilt.get(selected);
        const stale = !localLine || localLine.id !== selected || !last || Math.abs(jd - last) * meanMotionRadPerDay(body.elements) > 0.002;
        if (stale) {
          const local = elementOrbitLocalAu(body.elements, jd);
          if (local) {
            const pts = local.map(([x, y, z]) => new Cartesian3(x * SCENE_SCALE, y * SCENE_SCALE, z * SCENE_SCALE));
            const anchor = Cartesian3.clone(pts[(pts.length - 1) >> 1]);
            const rel = pts.map(p => Cartesian3.subtract(p, anchor, new Cartesian3()));
            if (!localLine || localLine.id !== selected) {
              if (localLine) viewer.scene.primitives.remove(localLine.col);
              localLine = { id: selected, col: viewer.scene.primitives.add(new PolylineCollection()) as PolylineCollection };
            }
            localLine.col.removeAll();
            localLine.col.add({ positions: rel, width: 1.6, material: Material.fromType("Color", { color: Color.fromCssColorString(body.color).withAlpha(0.7) }) });
            localLine.col.modelMatrix = Matrix4.fromTranslation(anchor, localLine.col.modelMatrix);
            localBuilt.set(selected, jd);
            const entityOrbit = orbitEntities.get(selected);
            if (entityOrbit) entityOrbit.show = false;
          }
        }
      }
    } else if (localLine) { viewer.scene.primitives.remove(localLine.col); localLine = null; }
    for (const [parentId, collection] of moonOrbits) {
      const parent = positions.get(parentId) ?? options.parentPosition(parentId);
      collection.show = layers.moons && Boolean(parent);
      if (!parent) continue;
      const distance = Cartesian3.distance(viewer.camera.positionWC, parent);
      // 改 modelMatrix 会让 Cesium 整组重写顶点（见 solarFollow）：只在有圆环可见、且母星在屏幕上挪动超过亚像素阈值时才改
      const rings = moonRings.get(parentId) ?? [];
      if (collection.show && rings.some((r) => distance < r.reach)) {
        let st = moonFollow.get(parentId); if (!st) { st = newFollow(); moonFollow.set(parentId, st); }
        follow(viewer, collection, st, parent);
      }
      for (const ring of moonRings.get(parentId) ?? []) {
        const visible = distance < ring.reach;
        if (ring.line.show !== visible) ring.line.show = visible;
      }
    }
  };
  compute();

  for (const body of bodies) {
    const color = Color.fromCssColorString(body.color);
    const isMoon = body.kind === "moon";
    const major = body.kind === "dwarf";
    // 卫星只在相机靠近母星系统时出现；小行星/彗星的名字在拉近后才显示。
    const reach = isMoon ? Math.max(4_000_000, (body.elements.a_km ?? 1e6) * 0.668 * 45) : Number.MAX_VALUE;
    const labelReach = isMoon ? reach : major ? Number.MAX_VALUE : SCENE_SCALE * 9;
    const entity = viewer.entities.add({
      id: String(body.id), name: body.name,
      position: new CallbackPositionProperty(() => { refresh(); return positions.get(body.id); }, false),
      billboard: dot ? {
        image: dot, width: major ? 13 : 10, height: major ? 13 : 10, color,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        distanceDisplayCondition: new DistanceDisplayCondition(0, reach),
        scaleByDistance: isMoon ? undefined : new NearFarScalar(SCENE_SCALE * 2, 1.15, SCENE_SCALE * 160, 0.7),
      } : undefined,
      point: dot ? undefined : { pixelSize: 4, color },
      label: {
        text: body.name, font: ui("11px"), fillColor: Color.fromCssColorString("#cfd9e6"),
        outlineColor: Color.BLACK, outlineWidth: 2, style: LabelStyle.FILL_AND_OUTLINE,
        pixelOffset: new Cartesian2(10, -9), horizontalOrigin: HorizontalOrigin.LEFT, verticalOrigin: VerticalOrigin.CENTER,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        distanceDisplayCondition: new DistanceDisplayCondition(0, labelReach),
        translucencyByDistance: major ? new NearFarScalar(SCENE_SCALE * 20, 0.95, SCENE_SCALE * 220, 0.5) : undefined,
      },
    });
    entities.set(body.id, entity);

    const path = elementOrbitAu(body.elements, isMoon ? 720 : 3000).map(([x, y, z]) => new Cartesian3(x * SCENE_SCALE, y * SCENE_SCALE, z * SCENE_SCALE));
    if (path.length < 2) continue;
    if (isMoon && body.parentId !== undefined) {
      let collection = moonOrbits.get(body.parentId);
      if (!collection) {
        collection = viewer.scene.primitives.add(new PolylineCollection()) as PolylineCollection;
        moonOrbits.set(body.parentId, collection);
      }
      const line = collection.add({ positions: path, width: 1, material: Material.fromType("Color", { color: color.withAlpha(0.5) }) });
      (moonRings.get(body.parentId) ?? moonRings.set(body.parentId, []).get(body.parentId)!).push({ line, reach });
    } else {
      orbitEntities.set(body.id, viewer.entities.add({
        id: `element-orbit-${body.id}`, show: false,
        polyline: { positions: path, arcType: ArcType.NONE, width: 1, material: color.withAlpha(major ? 0.16 : 0.55) },
      }));
    }
  }

  const apply = () => {
    for (const body of bodies) {
      const visible = layerOn(body.kind, layers) || body.id === selected;
      const entity = entities.get(body.id);
      if (entity) {
        entity.show = visible;
        if (entity.label) entity.label.show = new ConstantProperty(layers.labels || body.id === selected);
        const active = body.id === selected;
        if (entity.billboard && dot) {
          (entity.billboard.image as ConstantProperty).setValue(active ? options.selectedMarker : dot);
          const size = active ? 34 : body.kind === "dwarf" ? 13 : 10;
          (entity.billboard.width as ConstantProperty).setValue(size);
          (entity.billboard.height as ConstantProperty).setValue(size);
        }
      }
      const orbit = orbitEntities.get(body.id);
      // 矮行星轨道随图层常显；小行星与彗星只在选中时画轨道，避免全景被高偏心率轨道切碎。
      // 塞德娜这类远日点上千 AU 的轨道在全景里会变成横穿画面的直线，只在选中时画。
      if (orbit) orbit.show = body.id === selected ? localLine?.id !== body.id : (body.kind === "dwarf" && layers.dwarfs && aphelionAu(body.elements) < 130);
    }
  };
  apply();
  const remove = viewer.scene.preRender.addEventListener(compute);

  return {
    positionOf: id => { refresh(); return positions.get(id); },
    has: id => byId.has(id),
    body: id => byId.get(id),
    setLayers(next) { layers = next; apply(); },
    setSelected(id) { selected = id; apply(); },
    dispose() {
      remove();
      if (viewer.isDestroyed()) return;
      for (const entity of entities.values()) viewer.entities.remove(entity);
      for (const entity of orbitEntities.values()) viewer.entities.remove(entity);
      for (const collection of moonOrbits.values()) viewer.scene.primitives.remove(collection);
      if (localLine) viewer.scene.primitives.remove(localLine.col);
    },
  };
}
