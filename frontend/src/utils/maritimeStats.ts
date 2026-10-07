/** 海事页的纯函数：港口行解析与检索、海运要冲汇总。数据来自 PortWatch (IMF)，经后端 /transport/* 转发。 */

export interface PortRow { id: string; name: string; country: string; vessels: number; container: number; portClass: string | null; lon: number; lat: number }

export function parsePortRows(features: GeoJSON.Feature[]): PortRow[] {
  const out: PortRow[] = [];
  for (const f of features) {
    const p = (f.properties || {}) as Record<string, unknown>;
    const c = (f.geometry as GeoJSON.Point | null)?.coordinates;
    if (!c || typeof c[0] !== "number" || typeof c[1] !== "number") continue;
    const vessels = Number(p.vessel_count_total ?? 0);
    out.push({
      id: String(p.portid ?? `${c[0]},${c[1]}`), name: String(p.portname ?? "—"), country: String(p.country ?? "—"),
      vessels: Number.isFinite(vessels) ? vessels : 0, container: Number(p.vessel_count_container ?? 0) || 0,
      portClass: p.portclass ? String(p.portclass) : null, lon: c[0], lat: c[1],
    });
  }
  return out;
}

/** 名称/国家子串检索；名称前缀命中优先，其次按在港船舶数降序。空查询返回在港船舶最多的港口。 */
export function searchPorts(rows: PortRow[], query: string, limit = 50): PortRow[] {
  const q = query.trim().toLowerCase();
  const byVessels = (a: PortRow, b: PortRow) => b.vessels - a.vessels || a.name.localeCompare(b.name);
  if (!q) return [...rows].sort(byVessels).slice(0, limit);
  const scored: [number, PortRow][] = [];
  for (const r of rows) {
    const n = r.name.toLowerCase(), c = r.country.toLowerCase();
    const s = n.startsWith(q) ? 3 : n.includes(q) ? 2 : c.includes(q) ? 1 : 0;
    if (s) scored.push([s, r]);
  }
  scored.sort((a, b) => b[0] - a[0] || byVessels(a[1], b[1]));
  return scored.slice(0, limit).map((t) => t[1]);
}

export interface ChokepointRow {
  portid: string; name: string | null; name_zh?: string | null; lat: number; lon: number;
  n_total: number | null; n_container: number | null; n_tanker: number | null; capacity: number | null; utilization: number | null;
}

export interface ChokepointSummary {
  count: number; total: number; tanker: number; container: number; other: number;
  congested: ChokepointRow[];          // utilization > 1
  ranked: ChokepointRow[];             // 按日过船量降序
}

const n = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export function summarizeChokepoints(rows: ChokepointRow[]): ChokepointSummary {
  const ranked = [...rows].sort((a, b) => n(b.n_total) - n(a.n_total));
  const total = rows.reduce((s, r) => s + n(r.n_total), 0);
  const tanker = rows.reduce((s, r) => s + n(r.n_tanker), 0);
  const container = rows.reduce((s, r) => s + n(r.n_container), 0);
  return {
    count: rows.length, total, tanker, container, other: Math.max(0, total - tanker - container),
    congested: ranked.filter((r) => (r.utilization ?? 0) > 1), ranked,
  };
}
