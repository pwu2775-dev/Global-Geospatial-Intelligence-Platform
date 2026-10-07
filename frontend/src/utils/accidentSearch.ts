/** 事故记录的检索与排序（纯函数）。 */

import type { AccidentFeature } from "../api/aviation";

export interface AccidentQuery { q: string; minDeaths: number; yearFrom: number | null; yearTo: number | null }
export type AccidentSort = "deaths" | "recent";

export const EMPTY_QUERY: AccidentQuery = { q: "", minDeaths: 0, yearFrom: null, yearTo: null };

export function filterAccidents(all: AccidentFeature[], query: AccidentQuery, sort: AccidentSort, limit = 100): AccidentFeature[] {
  const q = query.q.trim().toLowerCase();
  const out = all.filter((f) => {
    const p = f.properties;
    if (q && !p.name.toLowerCase().includes(q)) return false;
    if (query.minDeaths > 0 && (p.deaths ?? -1) < query.minDeaths) return false;   // 死亡人数缺失的不算"达标"，不当成 0 也不当成无限
    if (query.yearFrom != null && (p.year == null || p.year < query.yearFrom)) return false;
    if (query.yearTo != null && (p.year == null || p.year > query.yearTo)) return false;
    return true;
  });
  const key = (f: AccidentFeature) => (sort === "deaths" ? (f.properties.deaths ?? -1) : (f.properties.date ?? ""));
  out.sort((a, b) => {
    const ka = key(a), kb = key(b);
    return ka < kb ? 1 : ka > kb ? -1 : a.properties.name.localeCompare(b.properties.name);
  });
  return out.slice(0, limit);
}
