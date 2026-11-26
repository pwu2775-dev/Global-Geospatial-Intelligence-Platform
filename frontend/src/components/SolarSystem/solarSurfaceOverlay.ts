/**
 * 月球 / 火星表面叠加层：IAU 地名（海、撞击坑、山脉、峡谷…）、航天器着陆点、两点测距。
 * 地名数据由 backend/scripts/build_surface_names.py 从 USGS 行星命名表生成，放在 public/solar/surface/。
 */
import {
  ArcType, CallbackPositionProperty, Cartesian2, Material, Matrix3, Matrix4, PolylineCollection, Cartesian3, Cartographic, Color, DistanceDisplayCondition, EllipsoidGeodesic, HeightReference, HorizontalOrigin, LabelStyle,
  Math as CMath, NearFarScalar, PolylineDashMaterialProperty, ScreenSpaceEventHandler, ScreenSpaceEventType, VerticalOrigin, type Ellipsoid, type Entity, type Viewer,
} from "cesium";
import { SITE_KIND_COLOR, landingSiteName, type LandingSite, type SiteBody, type SiteKind } from "./solarLandingSites";
import type { Language } from "../../i18n/types";
import { orbiterAt, type OrbiterTrack } from "./solarOrbiters";
import { axisNorthLabel, axisSouthLabel, type AxisInfo } from "./solarAxis";
import { ui } from "../../utils/fonts";
import { textOf } from "../../i18n/catalog";

import { currentLanguage } from "../../i18n/store";

import { P6C_SOLAR_DATA } from "../../i18n/catalogs/p6cSolarData";

import { SOLAR_SURFACE_LAYERS_TEXT } from "../../i18n/catalogs/solarSystemWorkspaceUi";


export type NameKind = "m" | "c" | "r" | "v" | "t";
const NAME_KIND_KEY: Record<NameKind, string> = { m: "kindM", c: "kindC", r: "kindR", v: "kindV", t: "kindT" };
export const NAME_KIND_LABEL: Record<NameKind, string> = new Proxy({} as Record<NameKind, string>, {
  get(_, prop: string) {
    const k = NAME_KIND_KEY[prop as NameKind];
    return k ? textOf(currentLanguage(), SOLAR_SURFACE_LAYERS_TEXT[k], "solarSystemWorkspace", k, prop) : prop;
  },
});
const NAME_KIND_COLOR: Record<NameKind, string> = { m: "#ffe9a8", c: "#d7e3f4", r: "#f3b48f", v: "#9ed0ff", t: "#cfe8c0" };
export const NAME_KINDS: NameKind[] = ["m", "c", "r", "v", "t"];

export interface FeatureName { name: string; kind: NameKind; lon: number; lat: number; diameterKm: number; zh: string }

export type PickedFeature =
  | { type: "name"; feature: FeatureName }
  | { type: "site"; site: LandingSite }
  | { type: "orbiter"; orbiter: OrbiterTrack };

export interface OverlayState {
  names: boolean;
  nameKinds: Record<NameKind, boolean>;
  sites: boolean;
  siteKinds: Record<SiteKind, boolean>;
  orbiters: boolean;
  /** 自转轴与轴倾角；旧存档里没有这个字段，按关闭处理 */
  axis: boolean;
}

export const DEFAULT_OVERLAY: OverlayState = {
  names: true,
  nameKinds: { m: true, c: true, r: true, v: true, t: true },
  sites: true,
  siteKinds: { crewed: true, lander: true, rover: true, sample: true, crash: true, impact: true },
  orbiters: true,
  axis: false,
};

export async function loadFeatureNames(body: SiteBody, signal?: AbortSignal): Promise<FeatureName[]> {
  const res = await fetch(`/solar/surface/${body}_names.json`, { signal });
  if (!res.ok) throw new Error(`names ${res.status}`);
  const rows = (await res.json()) as [string, NameKind, number, number, number, string][];
  return rows.map(([name, kind, lon, lat, diameterKm, zh]) => ({ name, kind, lon, lat, diameterKm, zh }));
}

const iconCache = new Map<string, string>();
/** 着陆点图标：深色底圆 + 彩色环 + 类别符号，画在 canvas 上缓存为 data URL。 */
function siteIcon(kind: SiteKind): string {
  const cached = iconCache.get(kind);
  if (cached) return cached;
  const size = 44, c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  if (!g) return "";
  const color = SITE_KIND_COLOR[kind], mid = size / 2;
  g.fillStyle = "rgba(6,10,18,0.9)"; g.beginPath(); g.arc(mid, mid, 17, 0, Math.PI * 2); g.fill();
  g.strokeStyle = color; g.lineWidth = 3; g.beginPath(); g.arc(mid, mid, 17, 0, Math.PI * 2); g.stroke();
  g.fillStyle = color; g.strokeStyle = color; g.lineWidth = 2.6; g.lineCap = "round";
  if (kind === "crewed") { // 旗
    g.beginPath(); g.moveTo(mid - 5, mid + 9); g.lineTo(mid - 5, mid - 9); g.stroke();
    g.beginPath(); g.moveTo(mid - 5, mid - 9); g.lineTo(mid + 8, mid - 5); g.lineTo(mid - 5, mid - 1); g.closePath(); g.fill();
  } else if (kind === "rover") { // 车
    g.fillRect(mid - 8, mid - 3, 16, 6); g.beginPath(); g.arc(mid - 6, mid + 6, 3, 0, 7); g.arc(mid + 6, mid + 6, 3, 0, 7); g.fill();
  } else if (kind === "sample") { // 向上箭头
    g.beginPath(); g.moveTo(mid, mid + 8); g.lineTo(mid, mid - 7); g.stroke();
    g.beginPath(); g.moveTo(mid - 6, mid - 2); g.lineTo(mid, mid - 9); g.lineTo(mid + 6, mid - 2); g.stroke();
  } else if (kind === "crash") { // ×
    g.beginPath(); g.moveTo(mid - 7, mid - 7); g.lineTo(mid + 7, mid + 7); g.moveTo(mid + 7, mid - 7); g.lineTo(mid - 7, mid + 7); g.stroke();
  } else if (kind === "impact") { // 同心环
    g.beginPath(); g.arc(mid, mid, 4, 0, 7); g.stroke(); g.beginPath(); g.arc(mid, mid, 9, 0, 7); g.stroke();
  } else { // lander：三角腿
    g.beginPath(); g.moveTo(mid, mid - 8); g.lineTo(mid + 8, mid + 8); g.lineTo(mid - 8, mid + 8); g.closePath(); g.fill();
  }
  const url = c.toDataURL("image/png");
  iconCache.set(kind, url);
  return url;
}

/** 轨道器图标：菱形 + 两侧太阳翼。 */
function orbiterIcon(): string {
  const cached = iconCache.get("orbiter");
  if (cached) return cached;
  const size = 44, c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  if (!g) return "";
  const color = "#ffb454", mid = size / 2;
  g.fillStyle = "rgba(6,10,18,0.9)"; g.beginPath(); g.arc(mid, mid, 17, 0, Math.PI * 2); g.fill();
  g.strokeStyle = color; g.fillStyle = color; g.lineWidth = 3; g.beginPath(); g.arc(mid, mid, 17, 0, Math.PI * 2); g.stroke();
  g.fillRect(mid - 13, mid - 3, 8, 6); g.fillRect(mid + 5, mid - 3, 8, 6);
  g.beginPath(); g.moveTo(mid, mid - 7); g.lineTo(mid + 4, mid); g.lineTo(mid, mid + 7); g.lineTo(mid - 4, mid); g.closePath(); g.fill();
  const url = c.toDataURL("image/png");
  iconCache.set("orbiter", url);
  return url;
}

const nameId = (i: number) => `sf-name:${i}`;
const siteId = (id: string) => `sf-site:${id}`;

export interface SurfaceOverlayControl {
  /** 高亮并飞到一个地名或着陆点。 */
  focus(p: PickedFeature, opts?: { fly?: boolean }): void;
  clearFocus(): void;
  dispose(): void;
}

/** 以 center 为中心、半径 radiusM 的大圆圈（球面等距近似，足够画地名范围圈）。 */
function ringPositions(ellipsoid: Ellipsoid, lonDeg: number, latDeg: number, radiusM: number): Cartesian3[] {
  const R = ellipsoid.maximumRadius, ang = radiusM / R;
  const lat0 = CMath.toRadians(latDeg), lon0 = CMath.toRadians(lonDeg);
  const pts: Cartesian3[] = [];
  for (let k = 0; k <= 96; k++) {
    const brg = (k / 96) * Math.PI * 2;
    const lat = Math.asin(Math.sin(lat0) * Math.cos(ang) + Math.cos(lat0) * Math.sin(ang) * Math.cos(brg));
    const lon = lon0 + Math.atan2(Math.sin(brg) * Math.sin(ang) * Math.cos(lat0), Math.cos(ang) - Math.sin(lat0) * Math.sin(lat));
    pts.push(Cartesian3.fromRadians(lon, lat, 0, ellipsoid));
  }
  return pts;
}

export function installSurfaceOverlay(viewer: Viewer, ellipsoid: Ellipsoid, data: { names: FeatureName[]; sites: LandingSite[]; orbiters: OrbiterTrack[]; spinDegPerDay: number; axis?: AxisInfo | null }, state: OverlayState, onPick: (p: PickedFeature | null) => void, language: Language = "zh-CN"): SurfaceOverlayControl {
  const entities: Entity[] = [];
  const byEntity = new Map<string, PickedFeature>();
  let ring: Entity | null = null;
  // 背面剔除：标签和图标关了深度测试（否则会被地形吃掉），所以要自己按地平线判断，免得透过球体显示在另一面。
  const culled: { entity: Entity; position: () => Cartesian3 | undefined }[] = [];
  const radius = ellipsoid.maximumRadius;
  const orbitLines: { col: PolylineCollection; t0: number; w: number }[] = [];

  if (state.names) {
    data.names.forEach((f, i) => {
      if (!state.nameKinds[f.kind]) return;
      const span = f.diameterKm * 1000;
      // 大地貌（海、盆地）在全球视角就可见；坑与山脉要靠近才出名字，避免满屏文字。
      const far = Math.min(6e7, Math.max(span * (f.kind === "c" ? 7 : 5), 3.5e5));
      const big = f.kind === "m" || f.kind === "t";
      const e = viewer.entities.add({
        id: nameId(i), name: f.name,
        position: Cartesian3.fromDegrees(f.lon, f.lat, 0, ellipsoid),
        label: {
          text: language === "zh-CN" && f.zh ? f.zh : f.name, font: big ? ui("600 14px") : f.zh ? ui("12px") : ui("italic 11px"),
          fillColor: Color.fromCssColorString(NAME_KIND_COLOR[f.kind]).withAlpha(big ? 0.95 : 0.88), outlineColor: Color.fromAlpha(Color.BLACK, 0.85), outlineWidth: 3, style: LabelStyle.FILL_AND_OUTLINE,
          horizontalOrigin: HorizontalOrigin.CENTER, verticalOrigin: VerticalOrigin.CENTER,
          heightReference: HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY,
          distanceDisplayCondition: new DistanceDisplayCondition(0, far),
          translucencyByDistance: new NearFarScalar(far * 0.6, 1, far, 0.15),
        },
      });
      entities.push(e);
      const np = Cartesian3.fromDegrees(f.lon, f.lat, 0, ellipsoid);
      culled.push({ entity: e, position: () => np });
      byEntity.set(e.id, { type: "name", feature: f });
    });
  }
  if (state.sites) {
    for (const s of data.sites) {
      if (!state.siteKinds[s.kind]) continue;
      const flagship = s.kind === "crewed";
      const e = viewer.entities.add({
        id: siteId(s.id), name: landingSiteName(s, language),
        position: Cartesian3.fromDegrees(s.lon, s.lat, 0, ellipsoid),
        billboard: {
          image: siteIcon(s.kind), width: flagship ? 26 : 22, height: flagship ? 26 : 22,
          heightReference: HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY,
          verticalOrigin: VerticalOrigin.CENTER,
        },
        label: {
          text: landingSiteName(s, language), font: ui("600 12px"), fillColor: Color.fromCssColorString(SITE_KIND_COLOR[s.kind]), outlineColor: Color.fromAlpha(Color.BLACK, 0.9), outlineWidth: 3,
          style: LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cartesian2(16, 0), horizontalOrigin: HorizontalOrigin.LEFT, verticalOrigin: VerticalOrigin.CENTER,
          heightReference: HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY,
          distanceDisplayCondition: new DistanceDisplayCondition(0, flagship ? 9e6 : 3.2e6),
        },
      });
      entities.push(e);
      const sp = Cartesian3.fromDegrees(s.lon, s.lat, 0, ellipsoid);
      culled.push({ entity: e, position: () => sp });
      byEntity.set(e.id, { type: "site", site: s });
    }
  }
  if (state.orbiters) {
    for (const o of data.orbiters) {
      const radiusKm = radius / 1000;
      const live = new Cartesian3();
      let have = false;
      const update = () => {
        const fix = orbiterAt(o.samples, Date.now(), radiusKm);
        have = fix !== null;
        if (fix) Cartesian3.fromDegrees(fix.lon, fix.lat, fix.altKm * 1000, ellipsoid, live);
        return have ? live : undefined;
      };
      const e = viewer.entities.add({
        id: `sf-orb:${o.id}`, name: o.name,
        position: new CallbackPositionProperty(() => update(), false),
        billboard: { image: orbiterIcon(), width: 26, height: 26, disableDepthTestDistance: Number.POSITIVE_INFINITY, verticalOrigin: VerticalOrigin.CENTER },
        label: {
          text: o.name, font: ui("600 12px"), fillColor: Color.fromCssColorString("#ffb454"), outlineColor: Color.fromAlpha(Color.BLACK, 0.9), outlineWidth: 3,
          style: LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cartesian2(18, 0), horizontalOrigin: HorizontalOrigin.LEFT, verticalOrigin: VerticalOrigin.CENTER,
          disableDepthTestDistance: Number.POSITIVE_INFINITY, distanceDisplayCondition: new DistanceDisplayCondition(0, 2.2e7),
        },
      });
      entities.push(e);
      culled.push({ entity: e, position: () => update() });
      byEntity.set(e.id, { type: "orbiter", orbiter: o });
      // 整圈轨道（惯性系椭圆）：把 [t0−P/2, t0+P/2] 内每个样本的星下点经度加上 ω·(t−t0)，还原成「t0 时刻固定在空间里」的位置；
      // 画成一条闭合曲线，之后每帧让整条线绕极轴反向转 ω·(now−t0) 跟上天体自转，航天器始终落在线上。
      const t0 = Date.now() / 1000, half = (o.periodH * 3600 * 1.04) / 2, w = data.spinDegPerDay / 86400;
      const pts: number[] = [];
      for (const [t, lon, lat, alt] of o.samples) {
        if (t < t0 - half || t > t0 + half) continue;
        pts.push(lon + w * (t - t0), lat, alt * 1000);
      }
      if (pts.length >= 6) {
        const col = new PolylineCollection();
        col.add({ positions: Cartesian3.fromDegreesArrayHeights(pts, ellipsoid), width: 1.6, material: Material.fromType("Color", { color: Color.fromCssColorString("#ffb454").withAlpha(0.55) }) });
        viewer.scene.primitives.add(col);
        orbitLines.push({ col, t0, w });
      }
    }
  }
  if (state.axis && data.axis) {
    // 自转轴：本体固连系里就是 z 轴，从球心穿出两极、各向外延伸 0.7 个极半径；穿过球体的部分被地球自己遮住，只露出两端
    const polar = ellipsoid.radii.z, tip = polar * 1.7;
    const north = new Cartesian3(0, 0, tip), south = new Cartesian3(0, 0, -tip);
    const color = Color.fromCssColorString("#8fe3ff");
    entities.push(viewer.entities.add({
      id: "sf-axis", name: textOf(currentLanguage(), P6C_SOLAR_DATA.solarSurfaceAxis, "p6cSolarData", "solarSurfaceAxis"),
      polyline: { positions: [south, north], width: 2.2, arcType: ArcType.NONE, material: new PolylineDashMaterialProperty({ color: color.withAlpha(0.92), gapColor: Color.TRANSPARENT, dashLength: 16 }) },
    }));
    const end = (id: string, at: Cartesian3, text: string, up: number) => {
      const e = viewer.entities.add({
        id, name: text.split("\n")[0], position: at,
        point: { pixelSize: 7, color, outlineColor: Color.fromAlpha(Color.BLACK, 0.85), outlineWidth: 2, disableDepthTestDistance: Number.POSITIVE_INFINITY },
        label: {
          text, font: ui("600 12px"), fillColor: color, outlineColor: Color.fromAlpha(Color.BLACK, 0.9), outlineWidth: 3, style: LabelStyle.FILL_AND_OUTLINE,
          pixelOffset: new Cartesian2(12, up), horizontalOrigin: HorizontalOrigin.LEFT, verticalOrigin: VerticalOrigin.CENTER, disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
      });
      entities.push(e);
      culled.push({ entity: e, position: () => at });
    };
    end("sf-axis-n", north, axisNorthLabel(data.axis, language), -18);
    end("sf-axis-s", south, axisSouthLabel(language), 8);
  }
  const cullFrame = () => {
    if (viewer.isDestroyed()) return;
    const nowS = Date.now() / 1000;
    for (const l of orbitLines) Matrix4.fromRotationTranslation(Matrix3.fromRotationZ(-CMath.toRadians(l.w * (nowS - l.t0)), new Matrix3()), Cartesian3.ZERO, l.col.modelMatrix);
    const c = viewer.camera.positionWC, cc = Cartesian3.magnitudeSquared(c);
    if (cc <= radius * radius) return;
    const horizonC = Math.sqrt(cc - radius * radius);
    for (const item of culled) {
      const p = item.position();
      if (!p) { item.entity.show = false; continue; }
      const pp = Cartesian3.magnitudeSquared(p);
      const horizonP = pp > radius * radius ? Math.sqrt(pp - radius * radius) : 0;
      // 点与相机的连线不穿过球体：c·p ≥ R² − √(|c|²−R²)·√(|p|²−R²)；留 1.5% 余量避免边缘闪烁。
      item.entity.show = Cartesian3.dot(c, p) >= radius * radius * 0.985 - horizonC * horizonP;
    }
  };
  const removeCull = viewer.scene.preRender.addEventListener(cullFrame);

  const handler = new ScreenSpaceEventHandler(viewer.scene.canvas);
  handler.setInputAction((e: { position: Cartesian2 }) => {
    const picked = viewer.scene.pick(e.position) as { id?: Entity } | undefined;
    const hit = picked?.id ? byEntity.get(picked.id.id) : undefined;
    onPick(hit ?? null);
  }, ScreenSpaceEventType.LEFT_CLICK);

  const clearRing = () => { if (ring) { viewer.entities.remove(ring); ring = null; } };
  return {
    focus(p, opts) {
      clearRing();
      let lon: number, lat: number;
      if (p.type === "orbiter") {
        const fix = orbiterAt(p.orbiter.samples, Date.now(), ellipsoid.maximumRadius / 1000);
        if (!fix) return;
        lon = fix.lon; lat = fix.lat;
      } else { lon = p.type === "name" ? p.feature.lon : p.site.lon; lat = p.type === "name" ? p.feature.lat : p.site.lat; }
      const diameterM = p.type === "name" ? p.feature.diameterKm * 1000 : 0;
      if (diameterM > 0) {
        ring = viewer.entities.add({ polyline: { positions: ringPositions(ellipsoid, lon, lat, diameterM / 2), width: 2, clampToGround: true, material: Color.fromCssColorString("#7ee787").withAlpha(0.9) } });
      }
      if (opts?.fly !== false) {
        const height = p.type === "name" ? Math.min(2.5e7, Math.max(diameterM * 2.4, 6000)) : p.type === "orbiter" ? ellipsoid.maximumRadius * 1.6 : 9000;
        viewer.camera.flyTo({
          destination: Cartesian3.fromDegrees(lon, lat, height, ellipsoid), duration: 1.8,
          orientation: { heading: 0, pitch: CMath.toRadians(-90), roll: 0 },
        });
      }
      viewer.scene.requestRender();
    },
    clearFocus: clearRing,
    dispose() {
      removeCull();
      if (!viewer.isDestroyed()) for (const l of orbitLines) viewer.scene.primitives.remove(l.col);
      if (!handler.isDestroyed()) handler.destroy();
      if (viewer.isDestroyed()) return;
      for (const e of entities) viewer.entities.remove(e);
      clearRing();
    },
  };
}

// ── 两点测距 ──
export interface SurfacePoint { lon: number; lat: number; heightM: number }
export interface SurfaceMeasureResult { a: SurfacePoint; b?: SurfacePoint; distanceKm?: number; bearingDeg?: number; straightKm?: number }

export function installSurfaceMeasure(viewer: Viewer, ellipsoid: Ellipsoid, onResult: (r: SurfaceMeasureResult | null) => void): () => void {
  const entities: Entity[] = [];
  const points: SurfacePoint[] = [];
  const canvas = viewer.scene.canvas;
  const previousCursor = canvas.style.cursor;
  canvas.style.cursor = "crosshair";
  const clear = () => { for (const e of entities.splice(0)) viewer.entities.remove(e); points.length = 0; };
  const handler = new ScreenSpaceEventHandler(canvas);
  handler.setInputAction((e: { position: Cartesian2 }) => {
    const ray = viewer.camera.getPickRay(e.position);
    const hit = (ray && viewer.scene.globe.pick(ray, viewer.scene)) ?? viewer.camera.pickEllipsoid(e.position, ellipsoid);
    if (!hit) return;
    const c = Cartographic.fromCartesian(hit, ellipsoid);
    if (points.length >= 2) { clear(); onResult(null); }
    const pt: SurfacePoint = { lon: CMath.toDegrees(c.longitude), lat: CMath.toDegrees(c.latitude), heightM: c.height };
    points.push(pt);
    entities.push(viewer.entities.add({ position: Cartesian3.fromDegrees(pt.lon, pt.lat, 0, ellipsoid), point: { pixelSize: 9, color: Color.fromCssColorString("#7ee787"), outlineColor: Color.BLACK, outlineWidth: 2, heightReference: HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY } }));
    if (points.length === 1) { onResult({ a: pt }); return; }
    const [a, b] = points;
    const ca = Cartographic.fromDegrees(a.lon, a.lat), cb = Cartographic.fromDegrees(b.lon, b.lat);
    const geodesic = new EllipsoidGeodesic(ca, cb, ellipsoid);
    const path: number[] = [];
    for (let k = 0; k <= 64; k++) { const p = geodesic.interpolateUsingFraction(k / 64); path.push(CMath.toDegrees(p.longitude), CMath.toDegrees(p.latitude)); }
    entities.push(viewer.entities.add({ polyline: { positions: Cartesian3.fromDegreesArray(path, ellipsoid), width: 3, clampToGround: true, material: Color.fromCssColorString("#7ee787") } }));
    const straight = Cartesian3.distance(Cartesian3.fromDegrees(a.lon, a.lat, a.heightM, ellipsoid), Cartesian3.fromDegrees(b.lon, b.lat, b.heightM, ellipsoid));
    onResult({ a, b, distanceKm: geodesic.surfaceDistance / 1000, bearingDeg: (CMath.toDegrees(geodesic.startHeading) + 360) % 360, straightKm: straight / 1000 });
    viewer.scene.requestRender();
  }, ScreenSpaceEventType.LEFT_CLICK);
  return () => {
    if (!handler.isDestroyed()) handler.destroy();
    if (viewer.isDestroyed()) return;
    canvas.style.cursor = previousCursor;
    clear();
    onResult(null);
  };
}
