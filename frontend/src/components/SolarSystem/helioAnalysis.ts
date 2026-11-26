/**
 * 专题面板的分析计算（纯函数）：CME 到达预报对照、预报验证、SEP 磁连通。
 * 目标位置由调用方提供（太阳系场景当前模拟时刻；地球用解析太阳历按任意时刻计算）。
 */

import { AU_KM, angleDeg, earthHelioIcrf, heeqBasis, norm, parseSourceLocation, type Vec3 } from "./helioCoords";
import { DEFAULT_WIND, dbmArrival } from "./helioDbm";
import { footpointHeeqLon, lonSeparation } from "./helioParker";
import { verify, type VerifyStats } from "./helioVerify";
import { cmeAxis } from "./solarHelioLayer";
import type { HelioEvent } from "../../store/spaceWeatherStore";
import { textOf } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { SOLAR_BODY_TEXT, SOLAR_DYNAMICS_TEXT } from "../../i18n/catalogs/solarSystemWorkspaceUi";

/** DONKI/ENLIL 目标名 → 太阳系工作区天体 id（不在工作区里的目标如 STEREO A 映射为 null）。 */
export const TARGET_IDS: Record<string, number | null> = {
  Earth: 399, Mercury: 199, Venus: 299, Mars: 499, Jupiter: 599, Saturn: 699,
  "Parker Solar Probe": -96, Juno: -61, Lucy: -49, Psyche: -255, BepiColombo: -121, "Solar Orbiter": -144,
  "Europa Clipper": -159, JUICE: -28, "STEREO A": null, "STEREO B": null, Messenger: null, Dawn: null,
};
const TARGET_ZH_KEYS: Record<string, string> = {
  Earth: "399", Mercury: "199", Venus: "299", Mars: "499", Jupiter: "599", Saturn: "699",
  "Parker Solar Probe": "craftParker", Juno: "craftJuno", Lucy: "craftLucy", BepiColombo: "craftBepiColombo",
  "Solar Orbiter": "craftSolarOrbiter", "Europa Clipper": "craftEuropaClipper",
};
export const TARGET_ZH: Record<string, string> = new Proxy({} as Record<string, string>, {
  get(_, prop: string) {
    const key = TARGET_ZH_KEYS[prop];
    if (!key) return prop;
    if (/^\d+$/.test(key)) return textOf(currentLanguage(), SOLAR_BODY_TEXT[key], "solarSystemWorkspace", key, prop);
    return textOf(currentLanguage(), SOLAR_DYNAMICS_TEXT[key], "solarSystemWorkspace", key, prop);
  },
  has(_, prop: string) { return prop in TARGET_ZH_KEYS; },
});
const H = 3_600_000;

export interface ArrivalRow {
  location: string; label: string; sepDeg: number | null; distAu: number | null;
  dbm: number | null; enlil: number | null; observed: number | null; glancing: boolean;
  errEnlil: number | null; errDbm: number | null;
}

/** 与 CME 关联的实测激波（IPS），按地点索引。 */
export function linkedIps(cme: HelioEvent, all: HelioEvent[]): Map<string, number> {
  const out = new Map<string, number>();
  const t0 = Date.parse(cme.time);
  for (const e of all) {
    if (e.kind !== "IPS" || !e.location) continue;
    const linked = cme.linked.includes(e.id) || e.linked.includes(cme.id);
    const t = Date.parse(e.time);
    if (linked && t > t0 && t - t0 < 7 * 86_400_000 && !out.has(e.location)) out.set(e.location, t);
  }
  return out;
}

/**
 * 每个目标一行：DBM（风速取发射时实测）、ENLIL 官方预报、实测到达，误差 = 实测 − 预报（小时）。
 * positionOfLocation 返回目标日心 ICRF 坐标（AU）；地球若未提供则按发射时刻解析计算。
 */
export function arrivalRows(
  cme: HelioEvent, all: HelioEvent[], wind: number | null,
  positionOfLocation: (location: string) => Vec3 | undefined,
): ArrivalRow[] {
  const g = cme.geometry;
  const axis = cmeAxis(cme);
  const t0 = g ? Date.parse(g.time21_5) : NaN;
  const ips = linkedIps(cme, all);
  const locs = new Set<string>(["Earth", ...(cme.enlil?.impacts.map((i) => i.location) ?? []), ...ips.keys()]);
  const rows: ArrivalRow[] = [];
  for (const location of locs) {
    const pos = positionOfLocation(location) ?? (location === "Earth" && Number.isFinite(t0) ? earthHelioIcrf(t0) : undefined);
    const sepDeg = pos && axis ? angleDeg(axis, pos) : null;
    const distAu = pos ? norm(pos) : null;
    let dbm: number | null = null;
    if (g && pos && sepDeg != null) {
      const a = dbmArrival(g.speed, wind ?? DEFAULT_WIND, g.half_angle, norm(pos) * AU_KM, sepDeg);
      dbm = a ? t0 + a.tSec * 1000 : null;
    }
    const imp = cme.enlil?.impacts.find((i) => i.location === location);
    const enlil = imp ? Date.parse(imp.arrival) : null;
    const observed = ips.get(location) ?? null;
    rows.push({
      location, label: TARGET_ZH[location] ?? location, sepDeg, distAu, dbm, enlil, observed, glancing: !!imp?.glancing,
      errEnlil: observed != null && enlil != null ? (observed - enlil) / H : null,
      errDbm: observed != null && dbm != null ? (observed - dbm) / H : null,
    });
  }
  return rows.sort((a, b) => (a.location === "Earth" ? -1 : b.location === "Earth" ? 1 : (a.sepDeg ?? 999) - (b.sepDeg ?? 999)));
}

export interface VerifyResult { enlil: VerifyStats; dbm: VerifyStats; cases: { id: string; location: string; errEnlil: number | null; errDbm: number | null }[] }

/** 窗口内所有有实测激波对应的 CME × 目标，汇总 ENLIL 与 DBM 的误差。 */
export function verifyWindow(
  events: HelioEvent[], windAt: (ms: number) => number | null, positionOfLocation: (location: string, ms: number) => Vec3 | undefined,
): VerifyResult {
  const cases: VerifyResult["cases"] = [];
  for (const cme of events) {
    if (cme.kind !== "CME" || !cme.geometry) continue;
    const t0 = Date.parse(cme.geometry.time21_5);
    for (const r of arrivalRows(cme, events, windAt(t0), (loc) => positionOfLocation(loc, t0))) {
      if (r.observed == null) continue;
      cases.push({ id: cme.id, location: r.location, errEnlil: r.errEnlil, errDbm: r.errDbm });
    }
  }
  return {
    enlil: verify(cases.map((c) => c.errEnlil).filter((x): x is number => x != null)),
    dbm: verify(cases.map((c) => c.errDbm).filter((x): x is number => x != null)),
    cases,
  };
}

export interface ConnectivityRow { id: number; name: string; footLon: number; sepLon: number }

/** SEP 关联耀斑的源经度（HEEQ），沿事件链查找。 */
export function sepSourceFlare(sep: HelioEvent, all: HelioEvent[], chains: string[][]): HelioEvent | null {
  const chain = chains.find((c) => c.includes(sep.id)) ?? [];
  const ids = new Set([...chain, ...sep.linked]);
  const flares = all.filter((e) => e.kind === "FLR" && ids.has(e.id) && parseSourceLocation(e.source_location));
  if (flares.length) return flares[flares.length - 1];
  // 没有耀斑时退而求其次：同链 CME 的源位置
  return all.find((e) => e.kind === "CME" && ids.has(e.id) && parseSourceLocation(e.source_location)) ?? null;
}

/** 各观测者足点与源经度的经度差（绝对值升序）。 */
export function connectivity(
  source: HelioEvent, at: number, wind: number | null,
  observers: { id: number; name: string; position: Vec3 | undefined }[],
): ConnectivityRow[] {
  const loc = parseSourceLocation(source.source_location)!;
  const basis = heeqBasis(at);
  const V = wind ?? DEFAULT_WIND;
  const rows: ConnectivityRow[] = [];
  for (const o of observers) {
    const p = o.id === 399 ? earthHelioIcrf(at) : o.position;
    if (!p || norm(p) < 0.05) continue;
    const footLon = footpointHeeqLon(p, V, at, basis);
    rows.push({ id: o.id, name: o.name, footLon, sepLon: lonSeparation(footLon, loc.lon) });
  }
  return rows.sort((a, b) => Math.abs(a.sepLon) - Math.abs(b.sepLon));
}
