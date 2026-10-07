/** GeoJSON（Polygon/MultiPolygon/LineString/MultiLineString）→ 折线环的扁平 [lon,lat,lon,lat,…] 数组列表（纯函数）。 */

const ok = (c: unknown): c is number[] => Array.isArray(c) && c.length >= 2 && Number.isFinite(c[0]) && Number.isFinite(c[1]);

function flat(line: unknown): number[] | null {
  if (!Array.isArray(line)) return null;
  const pts = line.filter(ok);
  if (pts.length < 2) return null;
  return pts.flatMap((p) => [p[0], p[1]]);
}

export function extractRings(fc: GeoJSON.FeatureCollection | undefined): number[][] {
  const out: number[][] = [];
  const push = (l: unknown) => { const f = flat(l); if (f) out.push(f); };
  for (const feat of fc?.features ?? []) {
    const g = feat.geometry as GeoJSON.Geometry | null;
    if (!g) continue;
    if (g.type === "LineString") push(g.coordinates);
    else if (g.type === "MultiLineString") g.coordinates.forEach(push);
    else if (g.type === "Polygon") g.coordinates.forEach(push);
    else if (g.type === "MultiPolygon") g.coordinates.forEach((poly) => poly.forEach(push));
  }
  return out;
}
