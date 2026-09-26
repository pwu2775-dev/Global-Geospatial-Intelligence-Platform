/**
 * /osint/roads3d 的 GeoJSON 响应 → deck.gl PathLayer 可直接消费的数据行。
 * 纯数据转换，不依赖 deck.gl（不引入其类型/运行时），供 Road3DLayer.tsx 消费。
 */

import { LANE_WIDTH_M, crosswalkStripes, dashPath, laneLines, type Crossing, type P2 } from "./roadDetail";

export interface RoadPathDatum {
  /** [lon, lat, elevation]，elevation 单位米，正值=高架、负值=隧道、0=地面 */
  path: [number, number, number][];
  color: [number, number, number, number];
  width: number;
  elevation: number;
  bridge: boolean;
  tunnel: boolean;
  name: string | null;
  lanes: number;
  lanesTagged: boolean;
  oneway: boolean;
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

/** 贴在路面上方的抬升量（米），避免与路面同高时深度冲突。 */
const MARK_LIFT_M = 0.65;

export interface MarkingDatum { path: [number, number, number][]; kind: "divider" | "center" | "zebra"; elevation: number }

/** 真实路宽（米）：车道数×单车道宽。 */
export const realRoadWidth = (r: RoadPathDatum) => r.lanes * LANE_WIDTH_M;

/** 车道线：分隔线切成 4m 实/6m 空的虚线，双向路中线为连续实线。 */
export function buildLaneMarkings(roads: RoadPathDatum[]): MarkingDatum[] {
  const out: MarkingDatum[] = [];
  for (const r of roads) {
    if (r.lanes < 2 || r.tunnel) continue;
    const base: P2[] = r.path.map(([lo, la]) => [lo, la] as P2);
    const z = r.elevation + MARK_LIFT_M;
    for (const ln of laneLines(base, r.lanes, r.oneway)) {
      if (ln.kind === "center") out.push({ kind: "center", elevation: r.elevation, path: ln.path.map(([lo, la]) => [lo, la, z]) });
      else for (const seg of dashPath(ln.path, 4, 6)) out.push({ kind: "divider", elevation: r.elevation, path: seg.map(([lo, la]) => [lo, la, z]) });
    }
  }
  return out;
}

/** 人行横道斑马线（后端 kind=crossing 的 Point 要素）。 */
export function buildCrosswalks(fc: GeoJSON.FeatureCollection | null | undefined): MarkingDatum[] {
  const out: MarkingDatum[] = [];
  for (const f of fc?.features ?? []) {
    if (f.geometry?.type !== "Point") continue;
    const p = (f.properties ?? {}) as Record<string, unknown>;
    if (p.kind !== "crossing") continue;
    const [lon, lat] = f.geometry.coordinates as [number, number];
    const c: Crossing = { lon, lat, walk_bearing: Number(p.walk_bearing) || 0, length_m: Number(p.length_m) || 6, elevation: Number(p.elevation) || 0 };
    for (const seg of crosswalkStripes(c)) out.push({ kind: "zebra", elevation: c.elevation, path: seg.map(([lo, la]) => [lo, la, c.elevation + MARK_LIFT_M] as [number, number, number]) });
  }
  return out;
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
      lanes: Number.isFinite(Number(props.lanes)) && Number(props.lanes) >= 1 ? Number(props.lanes) : 2,
      lanesTagged: props.lanes_tagged === true,
      oneway: props.oneway === true,
    });
  }
  return out;
}
