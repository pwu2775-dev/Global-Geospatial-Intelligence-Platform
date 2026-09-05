/**
 * /osint/roads3d 的 GeoJSON 响应 → deck.gl PathLayer 可直接消费的数据行。
 * 纯数据转换，不依赖 deck.gl（不引入其类型/运行时），供 Road3DLayer.tsx 消费。
 */

export interface RoadPathDatum {
  /** [lon, lat, elevation]，elevation 单位米，正值=高架、负值=隧道、0=地面 */
  path: [number, number, number][];
  color: [number, number, number, number];
  width: number;
  elevation: number;
  bridge: boolean;
  tunnel: boolean;
  name: string | null;
}

/**
 * 按高度分档着色：地面灰、隧道紫（偏暗）、高架从橙到品红随层级加深——
 * 层级越高越显眼，便于在密集立交处区分上下层。elevation 是 OSM layer 标签
 * 换算出的示意高度（见后端 _road3d_elevation），不是精确米数。
 */
export function roadColorForElevation(elevationM: number): [number, number, number, number] {
  if (elevationM < 0) return [130, 100, 210, 190];
  if (elevationM === 0) return [150, 160, 172, 175];
  if (elevationM <= 6) return [255, 179, 0, 220];
  if (elevationM <= 12) return [255, 96, 64, 230];
  return [255, 45, 130, 240];
}

export function buildRoadPaths(fc: GeoJSON.FeatureCollection | null | undefined): RoadPathDatum[] {
  const out: RoadPathDatum[] = [];
  for (const f of fc?.features ?? []) {
    if (f.geometry?.type !== "LineString") continue;
    const props = (f.properties ?? {}) as Record<string, unknown>;
    const elevation = Number.isFinite(Number(props.elevation)) ? Number(props.elevation) : 0;
    const width = Number.isFinite(Number(props.width)) && Number(props.width) > 0 ? Number(props.width) : 5;
    const path: [number, number, number][] = [];
    for (const c of f.geometry.coordinates as unknown as [number, number][]) {
      if (!Array.isArray(c) || c.length < 2) continue;
      const [lon, lat] = c;
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
      path.push([lon, lat, elevation]);
    }
    if (path.length < 2) continue;
    out.push({
      path, elevation, width,
      color: roadColorForElevation(elevation),
      bridge: props.bridge === true,
      tunnel: props.tunnel === true,
      name: typeof props.name === "string" ? props.name : null,
    });
  }
  return out;
}
