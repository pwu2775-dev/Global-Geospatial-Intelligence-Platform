/** 交通实时图层的统计聚合（港口在港船舶 / 荷兰公交车辆 / 芬兰列车）——纯函数。 */

export interface PortActivityRow {
  name: string;
  country: string;
  vessels: number;
  containerVessels: number;
  lon: number;
  lat: number;
}

export interface PortActivitySummary {
  portCount: number;
  totalVessels: number;
  containerVessels: number;
  /** 按在港船舶数降序的前 N 港 */
  top: PortActivityRow[];
  /** 船舶数分档（用于拥堵档位分布条形） */
  buckets: { label: string; count: number }[];
}

/** [标签, 下界, 上界)：上界用 Infinity 表示不封顶 */
const PORT_BUCKETS: [string, number, number][] = [
  ["≥1000 艘", 1000, Infinity],
  ["200–999", 200, 1000],
  ["50–199", 50, 200],
  ["<50 艘", 0, 50],
];

export function summarizePorts(features: GeoJSON.Feature[]): PortActivitySummary | null {
  if (!features.length) return null;
  const rows: PortActivityRow[] = [];
  for (const f of features) {
    const p = (f.properties || {}) as Record<string, unknown>;
    const g = f.geometry as GeoJSON.Point | null;
    const lon = g?.coordinates?.[0];
    const lat = g?.coordinates?.[1];
    if (typeof lon !== "number" || typeof lat !== "number") continue;
    const vessels = Number(p.vessel_count_total ?? 0);
    if (!Number.isFinite(vessels)) continue;
    rows.push({
      name: String(p.portname ?? "—"),
      country: String(p.country ?? "—"),
      vessels,
      containerVessels: Number(p.vessel_count_container ?? 0) || 0,
      lon,
      lat,
    });
  }
  if (!rows.length) return null;

  const sorted = [...rows].sort((a, b) => b.vessels - a.vessels);
  const totalVessels = rows.reduce((s, r) => s + r.vessels, 0);
  const buckets = PORT_BUCKETS.map(([label, min, max]) => ({
    label,
    count: rows.filter((r) => r.vessels >= min && r.vessels < max).length,
  }));

  return {
    portCount: rows.length,
    totalVessels,
    containerVessels: rows.reduce((s, r) => s + r.containerVessels, 0),
    top: sorted.slice(0, 10),
    buckets,
  };
}

export interface OperatorRow {
  operator: string;
  count: number;
}

/** 荷兰车辆按运营方聚合（降序）。 */
export function summarizeOperators(features: GeoJSON.Feature[]): OperatorRow[] {
  const counts = new Map<string, number>();
  for (const f of features) {
    const op = String((f.properties || {}).operator || "").trim();
    if (!op) continue;
    counts.set(op, (counts.get(op) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([operator, count]) => ({ operator, count }))
    .sort((a, b) => b.count - a.count);
}

export interface TrainSpeedSummary {
  total: number;
  avgSpeed: number;
  moving: number;
  buckets: { label: string; count: number }[];
}

const TRAIN_BUCKETS: [string, number, number][] = [
  ["1–60", 1, 60],
  ["60–120", 60, 120],
  ["120–200", 120, 200],
  [">200", 200, Infinity],
];

export function summarizeTrainSpeeds(features: GeoJSON.Feature[]): TrainSpeedSummary | null {
  const speeds: number[] = [];
  for (const f of features) {
    const speed = Number((f.properties || {}).speed);
    if (Number.isFinite(speed) && speed >= 0) speeds.push(speed);
  }
  if (!speeds.length) return null;
  return {
    total: speeds.length,
    avgSpeed: speeds.reduce((s, v) => s + v, 0) / speeds.length,
    moving: speeds.filter((s) => s > 0).length,
    buckets: [
      { label: "静止", count: speeds.filter((s) => s === 0).length },
      ...TRAIN_BUCKETS.map(([label, min, max]) => ({
        label,
        count: speeds.filter((s) => s >= min && s < max).length,
      })),
    ],
  };
}
