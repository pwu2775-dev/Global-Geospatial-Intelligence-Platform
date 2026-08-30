/** Pure geographic statistics for selected-region analysis. */

export interface SpatialAnalysisPoint {
  source: string;
  lon: number;
  lat: number;
  id?: string;
  label?: string;
}

const isCoordinate = (value: unknown): value is [number, number] =>
  Array.isArray(value)
  && value.length >= 2
  && typeof value[0] === "number"
  && typeof value[1] === "number"
  && Number.isFinite(value[0])
  && Number.isFinite(value[1]);

const ringCenter = (ring: unknown): [number, number] | null => {
  if (!Array.isArray(ring)) return null;
  const coordinates = ring.filter(isCoordinate);
  if (!coordinates.length) return null;
  const unique = coordinates.length > 1
    && coordinates[0][0] === coordinates[coordinates.length - 1][0]
    && coordinates[0][1] === coordinates[coordinates.length - 1][1]
    ? coordinates.slice(0, -1)
    : coordinates;
  if (!unique.length) return null;
  return [
    unique.reduce((sum, coordinate) => sum + coordinate[0], 0) / unique.length,
    unique.reduce((sum, coordinate) => sum + coordinate[1], 0) / unique.length,
  ];
};

export function spatialPointsFromFeature(
  feature: GeoJSON.Feature,
  source: string,
  idField: string,
  labelField = idField,
): SpatialAnalysisPoint[] {
  const properties = feature.properties || {};
  const rawId = properties[idField];
  const rawLabel = properties[labelField];
  const id = rawId == null ? undefined : String(rawId);
  const label = rawLabel == null ? undefined : String(rawLabel);
  const makePoint = ([lon, lat]: [number, number]): SpatialAnalysisPoint => ({ source, lon, lat, id, label });
  const geometry = feature.geometry;
  if (!geometry) return [];
  if (geometry.type === "Point") return isCoordinate(geometry.coordinates) ? [makePoint(geometry.coordinates)] : [];
  if (geometry.type === "MultiPoint") return geometry.coordinates.filter(isCoordinate).map(makePoint);
  if (geometry.type === "Polygon") {
    const center = ringCenter(geometry.coordinates[0]);
    return center ? [makePoint(center)] : [];
  }
  if (geometry.type === "MultiPolygon") {
    const centers = geometry.coordinates
      .map((polygon) => ringCenter(polygon[0]))
      .filter((center): center is [number, number] => center !== null);
    if (!centers.length) return [];
    return [makePoint([
      centers.reduce((sum, center) => sum + center[0], 0) / centers.length,
      centers.reduce((sum, center) => sum + center[1], 0) / centers.length,
    ])];
  }
  return [];
}

export interface RegionPointAnalysis {
  total: number;
  sourceCount: number;
  diversity: number;
  dominant: { source: string; count: number; share: number } | null;
  centroid: [number, number] | null;
  quadrants: { nw: number; ne: number; sw: number; se: number };
  meanDistanceKm: number;
  maxDistanceKm: number;
}

export interface CrossSourcePair {
  sourceA: string;
  sourceB: string;
  idA?: string;
  idB?: string;
  labelA?: string;
  labelB?: string;
  distanceKm: number;
  midpoint: [number, number];
}

const toRad = (value: number) => value * Math.PI / 180;

export function distanceKm(a: SpatialAnalysisPoint, b: SpatialAnalysisPoint): number {
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.max(0, Math.min(1, h))));
}

export function analyzeRegionPoints(
  points: SpatialAnalysisPoint[],
  regionCenter?: [number, number],
): RegionPointAnalysis {
  const quadrants = { nw: 0, ne: 0, sw: 0, se: 0 };
  if (!points.length) return {
    total: 0, sourceCount: 0, diversity: 0, dominant: null, centroid: null,
    quadrants, meanDistanceKm: 0, maxDistanceKm: 0,
  };

  const centroid: [number, number] = [
    points.reduce((sum, p) => sum + p.lon, 0) / points.length,
    points.reduce((sum, p) => sum + p.lat, 0) / points.length,
  ];
  const center = regionCenter || centroid;
  const counts = new Map<string, number>();
  let distanceTotal = 0, maxDistanceKm = 0;
  for (const point of points) {
    counts.set(point.source, (counts.get(point.source) || 0) + 1);
    if (point.lat >= center[1]) {
      if (point.lon < center[0]) quadrants.nw++; else quadrants.ne++;
    } else if (point.lon < center[0]) quadrants.sw++; else quadrants.se++;
    const d = distanceKm(point, { source: "center", lon: centroid[0], lat: centroid[1] });
    distanceTotal += d;
    maxDistanceKm = Math.max(maxDistanceKm, d);
  }
  const sorted = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const [dominantSource, dominantCount] = sorted[0];
  // Effective number of source types (inverse Simpson index): 1 means one type.
  const concentration = sorted.reduce((sum, [, count]) => sum + (count / points.length) ** 2, 0);
  return {
    total: points.length,
    sourceCount: counts.size,
    diversity: concentration ? 1 / concentration : 0,
    dominant: { source: dominantSource, count: dominantCount, share: dominantCount / points.length },
    centroid, quadrants,
    meanDistanceKm: distanceTotal / points.length,
    maxDistanceKm,
  };
}

export function nearestCrossSourcePairs(
  points: SpatialAnalysisPoint[],
  thresholdKm: number,
  limit = 20,
): { pairs: CrossSourcePair[]; totalWithinThreshold: number; sourcePairCounts: [string, number][] } {
  const pairs: CrossSourcePair[] = [];
  const counts = new Map<string, number>();
  let totalWithinThreshold = 0;
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const a = points[i], b = points[j];
      if (a.source === b.source) continue;
      const d = distanceKm(a, b);
      if (d > thresholdKm) continue;
      totalWithinThreshold++;
      const sourceKey = [a.source, b.source].sort().join(" ↔ ");
      counts.set(sourceKey, (counts.get(sourceKey) || 0) + 1);
      pairs.push({
        sourceA: a.source, sourceB: b.source,
        idA: a.id, idB: b.id, labelA: a.label, labelB: b.label,
        distanceKm: d,
        midpoint: [(a.lon + b.lon) / 2, (a.lat + b.lat) / 2],
      });
    }
  }
  pairs.sort((a, b) => a.distanceKm - b.distanceKm);
  return {
    pairs: pairs.slice(0, Math.max(0, limit)), totalWithinThreshold,
    sourcePairCounts: [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
  };
}

/** 射线法：点是否在外环内（lon/lat 平面近似，极区不适用——分析口径已声明）。 */
export function pointInRing(
  point: [number, number],
  ring: ReadonlyArray<readonly [number, number] | number[]>,
): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1];
    const xj = ring[j][0], yj = ring[j][1];
    const crosses = (yi > point[1]) !== (yj > point[1])
      && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

/**
 * 统计代表点落在任一环内的要素数（暴露面分析口径：按要素代表点，
 * 与区域统计同一套几何归一化，不是逐顶点精确相交）。
 */
export function countFeaturesInRings(
  features: GeoJSON.Feature[],
  rings: ReadonlyArray<ReadonlyArray<readonly [number, number] | number[]>>,
  source: string,
  idField = "id",
  labelField = idField,
): { total: number; labels: string[] } {
  let total = 0;
  const labels: string[] = [];
  if (!rings.length) return { total, labels };
  for (const feature of features) {
    const points = spatialPointsFromFeature(feature, source, idField, labelField);
    if (points.some((p) => rings.some((ring) => pointInRing([p.lon, p.lat], ring)))) {
      total++;
      const label = pointLabelOf(feature, labelField);
      if (label) labels.push(label);
    }
  }
  return { total, labels };
}

const pointLabelOf = (feature: GeoJSON.Feature, labelField: string): string | undefined => {
  const raw = (feature.properties || {})[labelField];
  return raw == null || raw === "" ? undefined : String(raw);
};
