/** 历史台风路径的纯函数：断线、强度分段着色、路径点特征、包围盒、单风暴与检索统计。
 *  数据来自 IBTrACS 最佳路径(事后分析)，风速单位节(kt)，1 kt = 1.852 km/h。 */

import type { StormPoint, StormSummary } from "./types";

export const KT_TO_KMH = 1.852;
export const NO_DATA_COLOR = "#8a94a3";

/** 节 → km/h，四舍五入取整；null 保持 null(不得当 0)。 */
export function ktToKmh(kt: number | null | undefined): number | null {
  return kt == null || !Number.isFinite(kt) ? null : Math.round(kt * KT_TO_KMH);
}

/** "2013-11-05T12:00:00" / "2013-11-05 12:00:00" → "11-05 12:00"；无法解析原样返回。 */
export function timeLabel(t: string): string {
  const m = /^\d{4}-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(t);
  return m ? `${m[1]}-${m[2]} ${m[3]}:${m[4]}` : t;
}

type LonLat = [number, number];

/** 相邻两点经度差绝对值 >180 视为穿越日期变更线(后端不拆分，由前端断线)。 */
export function crossesDateline(a: StormPoint, b: StormPoint): boolean {
  return Math.abs(b.lon - a.lon) > 180;
}

/** 整条路径按日期变更线断成多段折线(MultiLineString 的 coordinates)；单点段丢弃。 */
export function trackLineStrings(points: StormPoint[]): LonLat[][] {
  const lines: LonLat[][] = [];
  let cur: LonLat[] = [];
  points.forEach((p, i) => {
    if (i > 0 && crossesDateline(points[i - 1], p)) {
      if (cur.length >= 2) lines.push(cur);
      cur = [];
    }
    cur.push([p.lon, p.lat]);
  });
  if (cur.length >= 2) lines.push(cur);
  return lines;
}

export function trackMultiLine(points: StormPoint[]): GeoJSON.Feature<GeoJSON.MultiLineString> {
  return { type: "Feature", geometry: { type: "MultiLineString", coordinates: trackLineStrings(points) }, properties: {} };
}

/** 按强度分段着色：每段(相邻两点)颜色取该段起点的等级色；跨日期变更线的段不绘制(断线)。 */
export function segmentFeatures(points: StormPoint[]): GeoJSON.Feature<GeoJSON.LineString>[] {
  const out: GeoJSON.Feature<GeoJSON.LineString>[] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i], b = points[i + 1];
    if (crossesDateline(a, b)) continue;
    out.push({
      type: "Feature",
      geometry: { type: "LineString", coordinates: [[a.lon, a.lat], [b.lon, b.lat]] },
      properties: { kind: "seg", idx: i, color: a.color || NO_DATA_COLOR },
    });
  }
  return out;
}

/** 峰值点下标：风速最大者(并列取最早)；全部无风速则 -1。 */
export function peakIndex(points: StormPoint[]): number {
  let best = -1;
  points.forEach((p, i) => {
    if (p.wind_kt != null && (best < 0 || p.wind_kt > (points[best].wind_kt as number))) best = i;
  });
  return best;
}

/** 路径点特征：带时间标签、风速(kt 与 km/h)、气压、等级色；peak 标记峰值点。无风速点 wind 为 null。 */
export function pointFeatures(points: StormPoint[]): GeoJSON.Feature<GeoJSON.Point>[] {
  const pk = peakIndex(points);
  return points.map((p, i) => ({
    type: "Feature" as const,
    geometry: { type: "Point" as const, coordinates: [p.lon, p.lat] },
    properties: {
      kind: "pt", idx: i, t: p.t, label: timeLabel(p.t),
      wind_kt: p.wind_kt, wind_kmh: ktToKmh(p.wind_kt), pres_mb: p.pres_mb,
      category: p.category, color: p.color || NO_DATA_COLOR, nature: p.nature, peak: i === pk,
    },
  }));
}

/** 包围盒 [west, south, east, north]。
 *  跨日期变更线的路径：把负经度 +360 后取范围，得到 west>0、east>180 的连续区间，
 *  MapLibre fitBounds 接受 >180 的经度并会走太平洋一侧而不是绕地球一圈。空输入返回 null。 */
export function trackBounds(points: StormPoint[]): [number, number, number, number] | null {
  if (!points.length) return null;
  let crossing = false;
  for (let i = 1; i < points.length; i++) if (crossesDateline(points[i - 1], points[i])) { crossing = true; break; }
  const lons = points.map((p) => (crossing && p.lon < 0 ? p.lon + 360 : p.lon));
  const lats = points.map((p) => p.lat);
  return [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
}

export interface StormStats {
  peakIdx: number;
  peakTime: string | null;
  peakWindKt: number | null;
  minPresMb: number | null;
  durationHours: number | null;
  pointsWithWind: number;
}

/** UTC 时间串 → 毫秒；解析失败 NaN。 */
function ms(t: string): number {
  return Date.parse(t.includes("T") ? t : t.replace(" ", "T") + (t.endsWith("Z") ? "" : "Z"));
}

export function stormStats(points: StormPoint[]): StormStats {
  const pk = peakIndex(points);
  const pres = points.map((p) => p.pres_mb).filter((v): v is number => v != null);
  let dur: number | null = null;
  if (points.length >= 2) {
    const d = (ms(points[points.length - 1].t) - ms(points[0].t)) / 3600000;
    dur = Number.isFinite(d) ? d : null;
  }
  return {
    peakIdx: pk,
    peakTime: pk >= 0 ? points[pk].t : null,
    peakWindKt: pk >= 0 ? (points[pk].wind_kt as number) : null,
    minPresMb: pres.length ? Math.min(...pres) : null,
    durationHours: dur,
    pointsWithWind: points.filter((p) => p.wind_kt != null).length,
  };
}

export interface SearchSummary {
  count: number;
  avgMaxWindKt: number | null;
  byYear: { year: number; count: number }[];
}

/** 检索结果统计：数量、平均最大风速(忽略无风速者，一位小数)、逐年数量(升序)。 */
export function summarizeResults(items: StormSummary[]): SearchSummary {
  const winds = items.map((s) => s.max_wind_kt).filter((v): v is number => v != null);
  const yr = new Map<number, number>();
  for (const s of items) yr.set(s.season, (yr.get(s.season) ?? 0) + 1);
  return {
    count: items.length,
    avgMaxWindKt: winds.length ? Math.round((winds.reduce((a, b) => a + b, 0) / winds.length) * 10) / 10 : null,
    byYear: [...yr.entries()].sort((a, b) => a[0] - b[0]).map(([year, count]) => ({ year, count })),
  };
}
