/**
 * 导入文件的 GeoJSON 解析与归一化（纯函数，无 DOM / 地图依赖）。
 *
 * 把用户导入的任意 GeoJSON（FeatureCollection / Feature / 单个 Geometry，含
 * Point / MultiPoint / LineString / MultiLineString / Polygon / MultiPolygon /
 * GeometryCollection）拆成一份**可落图、可计数、可求边界、可逐条看属性**的
 * 原子要素列表（Point / LineString / Polygon 三类）。Multi* 会拆成多个原子
 * 要素，每个都保留原始 properties，方便 popup 逐条查看字段。
 */

import { textOf } from "../i18n/catalog";
import { P6D_MISC_TEXT } from "../i18n/catalogs/p6dMisc";
import { currentLanguage } from "../i18n/store";

const tx = (id: string) => textOf(currentLanguage(), P6D_MISC_TEXT[id], "p6dMisc", id);

export interface AtomicFeature {
  type: "Feature";
  geometry: GeoJSON.Point | GeoJSON.LineString | GeoJSON.Polygon;
  properties: Record<string, unknown>;
}

export interface ParsedImport {
  features: AtomicFeature[];
  count: number;
  /** [min_lon, min_lat, max_lon, max_lat]，无有效坐标时为 null */
  bounds: [number, number, number, number] | null;
  geomTypes: ("Point" | "LineString" | "Polygon")[];
  /** 属性字段名去重列表（供「按字段着色」与属性表），最多 24 个 */
  propertyKeys: string[];
}

type AtomicGeom = GeoJSON.Point | GeoJSON.LineString | GeoJSON.Polygon;

function isFiniteCoord(coord: unknown): coord is [number, number] {
  return (
    Array.isArray(coord) &&
    coord.length >= 2 &&
    Number.isFinite(coord[0]) &&
    Number.isFinite(coord[1])
  );
}

class Bounds {
  lo = 180; la = 90; hi = -180; ha = -90;
  push(lon: number, lat: number): void {
    if (lon < this.lo) this.lo = lon;
    if (lon > this.hi) this.hi = lon;
    if (lat < this.la) this.la = lat;
    if (lat > this.ha) this.ha = lat;
  }
  get tuple(): [number, number, number, number] | null {
    return this.hi >= this.lo && this.ha >= this.la
      ? [this.lo, this.la, this.hi, this.ha]
      : null;
  }
}

/** 把单个 geometry 拆进三类原子几何桶，并累计边界。 */
function splitGeometry(
  geometry: GeoJSON.Geometry | null | undefined,
  out: { points: GeoJSON.Point[]; lines: GeoJSON.LineString[]; polys: GeoJSON.Polygon[] },
  bounds: Bounds,
): void {
  if (!geometry || typeof geometry !== "object") return;
  const t = geometry.type;

  if (t === "Point") {
    const p = geometry as GeoJSON.Point;
    if (isFiniteCoord(p.coordinates)) {
      out.points.push(p);
      bounds.push(p.coordinates[0], p.coordinates[1]);
    }
  } else if (t === "MultiPoint") {
    for (const c of (geometry as GeoJSON.MultiPoint).coordinates) {
      if (!isFiniteCoord(c)) continue;
      out.points.push({ type: "Point", coordinates: c });
      bounds.push(c[0], c[1]);
    }
  } else if (t === "LineString") {
    const coords = (geometry as GeoJSON.LineString).coordinates.filter(isFiniteCoord);
    if (coords.length >= 2) {
      out.lines.push({ type: "LineString", coordinates: coords });
      for (const c of coords) bounds.push(c[0], c[1]);
    }
  } else if (t === "MultiLineString") {
    for (const line of (geometry as GeoJSON.MultiLineString).coordinates) {
      const coords = line.filter(isFiniteCoord);
      if (coords.length >= 2) {
        out.lines.push({ type: "LineString", coordinates: coords });
        for (const c of coords) bounds.push(c[0], c[1]);
      }
    }
  } else if (t === "Polygon") {
    const ring = ((geometry as GeoJSON.Polygon).coordinates[0] ?? []).filter(isFiniteCoord);
    if (ring.length >= 3) {
      out.polys.push({ type: "Polygon", coordinates: [ring] });
      for (const c of ring) bounds.push(c[0], c[1]);
    }
  } else if (t === "MultiPolygon") {
    for (const poly of (geometry as GeoJSON.MultiPolygon).coordinates) {
      const ring = (poly[0] ?? []).filter(isFiniteCoord);
      if (ring.length >= 3) {
        out.polys.push({ type: "Polygon", coordinates: [ring] });
        for (const c of ring) bounds.push(c[0], c[1]);
      }
    }
  } else if (t === "GeometryCollection") {
    for (const g of (geometry as GeoJSON.GeometryCollection).geometries) {
      splitGeometry(g, out, bounds);
    }
  }
}

function collectPropertyKeys(features: AtomicFeature[]): string[] {
  const keys: string[] = [];
  const seen = new Set<string>();
  for (const f of features) {
    for (const k of Object.keys(f.properties)) {
      if (seen.has(k)) continue;
      const v = f.properties[k];
      if (v === null || v === undefined || v === "") continue;
      seen.add(k);
      keys.push(k);
      if (keys.length >= 24) return keys;
    }
  }
  return keys;
}

/** 把任意 GeoJSON 输入（FC / Feature / Geometry）解析为原子要素列表。 */
export function parseImportGeoJSON(input: unknown): ParsedImport {
  const raw = input as GeoJSON.GeoJsonObject | null | undefined;
  if (!raw || typeof raw !== "object" || typeof raw.type !== "string") {
    throw new Error(tx("geojsonNotParseable"));
  }

  const bounds = new Bounds();
  const buckets: { points: GeoJSON.Point[]; lines: GeoJSON.LineString[]; polys: GeoJSON.Polygon[] } =
    { points: [], lines: [], polys: [] };

  const features: AtomicFeature[] = [];
  const pushFeature = (geometry: AtomicGeom, props: Record<string, unknown>) => {
    features.push({ type: "Feature", geometry, properties: props });
  };

  const consume = (geometry: GeoJSON.Geometry | null | undefined, props: Record<string, unknown>) => {
    const before = { p: buckets.points.length, l: buckets.lines.length, s: buckets.polys.length };
    splitGeometry(geometry, buckets, bounds);
    // 把本次拆出的新几何都挂上同一份 properties
    for (const p of buckets.points.slice(before.p)) pushFeature(p, props);
    for (const l of buckets.lines.slice(before.l)) pushFeature(l, props);
    for (const s of buckets.polys.slice(before.s)) pushFeature(s, props);
  };

  if (raw.type === "FeatureCollection") {
    if (!Array.isArray((raw as GeoJSON.FeatureCollection).features)) {
      throw new Error(tx("geojsonFeaturesNotArray"));
    }
    for (const entry of (raw as GeoJSON.FeatureCollection).features) {
      const f = entry as GeoJSON.Feature;
      consume(f?.geometry, (f?.properties ?? {}) as Record<string, unknown>);
    }
  } else if (raw.type === "Feature") {
    const f = raw as GeoJSON.Feature;
    consume(f.geometry, (f.properties ?? {}) as Record<string, unknown>);
  } else {
    consume(raw as GeoJSON.Geometry, {});
  }

  const geomTypesSet = new Set<"Point" | "LineString" | "Polygon">();
  for (const f of features) geomTypesSet.add(f.geometry.type as "Point" | "LineString" | "Polygon");

  return {
    features,
    count: features.length,
    bounds: bounds.tuple,
    geomTypes: Array.from(geomTypesSet),
    propertyKeys: collectPropertyKeys(features),
  };
}