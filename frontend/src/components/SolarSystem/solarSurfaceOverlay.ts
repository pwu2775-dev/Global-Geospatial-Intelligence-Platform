/**
 * 月球 / 火星表面叠加层：IAU 地名（海、撞击坑、山脉、峡谷…）、航天器着陆点、两点测距。
 * 地名数据由 backend/scripts/build_surface_names.py 从 USGS 行星命名表生成，放在 public/solar/surface/。
 */
import {
  Cartesian2, Cartesian3, Cartographic, Color, DistanceDisplayCondition, EllipsoidGeodesic, HeightReference, HorizontalOrigin, LabelStyle,
  Math as CMath, NearFarScalar, ScreenSpaceEventHandler, ScreenSpaceEventType, VerticalOrigin, type Ellipsoid, type Entity, type Viewer,
} from "cesium";
import { SITE_KIND_COLOR, type LandingSite, type SiteBody, type SiteKind } from "./solarLandingSites";

export type NameKind = "m" | "c" | "r" | "v" | "t";
export const NAME_KIND_LABEL: Record<NameKind, string> = { m: "海 · 平原 · 盆地", c: "撞击坑", r: "山脉 · 山峰", v: "峡谷 · 谷地 · 沟槽", t: "高地 · 台地" };
const NAME_KIND_COLOR: Record<NameKind, string> = { m: "#ffe9a8", c: "#d7e3f4", r: "#f3b48f", v: "#9ed0ff", t: "#cfe8c0" };
export const NAME_KINDS: NameKind[] = ["m", "c", "r", "v", "t"];

export interface FeatureName { name: string; kind: NameKind; lon: number; lat: number; diameterKm: number; zh: string }

export type PickedFeature =
  | { type: "name"; feature: FeatureName }
  | { type: "site"; site: LandingSite };

export interface OverlayState {
  names: boolean;
  nameKinds: Record<NameKind, boolean>;
  sites: boolean;
  siteKinds: Record<SiteKind, boolean>;
}

export const DEFAULT_OVERLAY: OverlayState = {
  names: true,
  nameKinds: { m: true, c: true, r: true, v: true, t: true },
  sites: true,
  siteKinds: { crewed: true, lander: true, rover: true, sample: true, crash: true, impact: true },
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

export function installSurfaceOverlay(viewer: Viewer, ellipsoid: Ellipsoid, data: { names: FeatureName[]; sites: LandingSite[] }, state: OverlayState, onPick: (p: PickedFeature | null) => void): SurfaceOverlayControl {
  const entities: Entity[] = [];
  const byEntity = new Map<string, PickedFeature>();
  let ring: Entity | null = null;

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
          text: f.zh || f.name, font: big ? "600 14px sans-serif" : f.zh ? "12px sans-serif" : "italic 11px sans-serif",
          fillColor: Color.fromCssColorString(NAME_KIND_COLOR[f.kind]).withAlpha(big ? 0.95 : 0.88), outlineColor: Color.fromAlpha(Color.BLACK, 0.85), outlineWidth: 3, style: LabelStyle.FILL_AND_OUTLINE,
          horizontalOrigin: HorizontalOrigin.CENTER, verticalOrigin: VerticalOrigin.CENTER,
          heightReference: HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY,
          distanceDisplayCondition: new DistanceDisplayCondition(0, far),
          translucencyByDistance: new NearFarScalar(far * 0.6, 1, far, 0.15),
        },
      });
      entities.push(e);
      byEntity.set(e.id, { type: "name", feature: f });
    });
  }
  if (state.sites) {
    for (const s of data.sites) {
      if (!state.siteKinds[s.kind]) continue;
      const flagship = s.kind === "crewed";
      const e = viewer.entities.add({
        id: siteId(s.id), name: s.zh,
        position: Cartesian3.fromDegrees(s.lon, s.lat, 0, ellipsoid),
        billboard: {
          image: siteIcon(s.kind), width: flagship ? 26 : 22, height: flagship ? 26 : 22,
          heightReference: HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY,
          verticalOrigin: VerticalOrigin.CENTER,
        },
        label: {
          text: s.zh, font: "600 12px sans-serif", fillColor: Color.fromCssColorString(SITE_KIND_COLOR[s.kind]), outlineColor: Color.fromAlpha(Color.BLACK, 0.9), outlineWidth: 3,
          style: LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cartesian2(16, 0), horizontalOrigin: HorizontalOrigin.LEFT, verticalOrigin: VerticalOrigin.CENTER,
          heightReference: HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY,
          distanceDisplayCondition: new DistanceDisplayCondition(0, flagship ? 9e6 : 3.2e6),
        },
      });
      entities.push(e);
      byEntity.set(e.id, { type: "site", site: s });
    }
  }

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
      const lon = p.type === "name" ? p.feature.lon : p.site.lon, lat = p.type === "name" ? p.feature.lat : p.site.lat;
      const diameterM = p.type === "name" ? p.feature.diameterKm * 1000 : 0;
      if (diameterM > 0) {
        ring = viewer.entities.add({ polyline: { positions: ringPositions(ellipsoid, lon, lat, diameterM / 2), width: 2, clampToGround: true, material: Color.fromCssColorString("#7ee787").withAlpha(0.9) } });
      }
      if (opts?.fly !== false) {
        const height = p.type === "name" ? Math.min(2.5e7, Math.max(diameterM * 2.4, 6000)) : 9000;
        viewer.camera.flyTo({
          destination: Cartesian3.fromDegrees(lon, lat, height, ellipsoid), duration: 1.8,
          orientation: { heading: 0, pitch: CMath.toRadians(-90), roll: 0 },
        });
      }
      viewer.scene.requestRender();
    },
    clearFocus: clearRing,
    dispose() {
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
