/**
 * 雨滴流路的地形分析（纯函数）：流程/曲折度/平均坡度、坡度分级、海拔带占比、高程剖面，
 * 以及把沿途水体/行政区落到"流程公里数"上。输入是后端抽稀后的折线（≤~600 点），
 * 坡度按 ≥250 m 的窗口计算以压低 DEM 噪声，因此只反映"沿程大趋势"。
 */

import { textOf } from "../i18n/catalog";
import { P6D_ANALYSIS_TEXT } from "../i18n/catalogs/p6dAnalysis";
import { currentLanguage } from "../i18n/store";
import type { Language } from "../i18n/types";

export type Coord3 = [number, number, number]; // lon, lat, elev_m

export interface SlopeClass { label: string; range: string; km: number; share: number; color: string }
export interface ElevBand { label: string; km: number; share: number }
export interface RainAnalysis {
  totalKm: number; straightKm: number; sinuosity: number;
  startElev: number; endElev: number; dropM: number; avgSlopePct: number;
  maxSlope: { pct: number; atKm: number } | null;
  slopeClasses: SlopeClass[]; bands: ElevBand[];
  profile: { km: number[]; elev: number[] };
  cumKm: number[];
}

export function haversineKm(a: number[], b: number[]): number {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad, dLon = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function cumulativeKm(coords: number[][]): number[] {
  const out = [0];
  for (let i = 1; i < coords.length; i++) out.push(out[i - 1] + haversineKm(coords[i - 1], coords[i]));
  return out;
}

const SLOPE_DEF = [
  { label: "陡坡", range: "≥ 15%", min: 15, color: "#ff7a59" },
  { label: "较陡", range: "5–15%", min: 5, color: "#ffb454" },
  { label: "缓坡", range: "2–5%", min: 2, color: "#7fd3ff" },
  { label: "近平地", range: "< 2%", min: -Infinity, color: "#4a90d9" },
];
const BAND_DEF = [
  { label: "高山（≥ 1000 m）", min: 1000 },
  { label: "山地丘陵（300–1000 m）", min: 300 },
  { label: "台地低丘（50–300 m）", min: 50 },
  { label: "平原/河口（< 50 m）", min: -Infinity },
];
const SLOPE_KEY = ["slopeSteep", "slopeModeratelySteep", "slopeGentle", "slopeNearlyFlat"] as const;
const SLOPE_RANGE_KEY = ["slopeRangeSteep", "slopeRangeModerate", "slopeRangeGentle", "slopeRangeFlat"] as const;
const BAND_KEY = ["bandAlpine", "bandMountain", "bandPlateau", "bandPlain"] as const;

const tx = (id: string, lang: Language, fallback: string) =>
  textOf(lang, P6D_ANALYSIS_TEXT[id], "p6dAnalysis", id, fallback);

export function analyzeRain(coords: Coord3[], lang: Language = currentLanguage()): RainAnalysis | null {
  if (coords.length < 2) return null;
  const cum = cumulativeKm(coords);
  const totalKm = cum[cum.length - 1];
  const straightKm = haversineKm(coords[0], coords[coords.length - 1]);
  const startElev = coords[0][2], endElev = coords[coords.length - 1][2];
  const dropM = startElev - endElev;

  // 坡度：把相邻点合并成 ≥250 m 的窗口，避免 DEM 单格噪声
  const slopeKm = SLOPE_DEF.map(() => 0);
  const bandKm = BAND_DEF.map(() => 0);
  let maxSlope: RainAnalysis["maxSlope"] = null;
  let i0 = 0;
  for (let i = 1; i < coords.length; i++) {
    const seg = cum[i] - cum[i0];
    const last = i === coords.length - 1;
    if (seg < 0.25 && !last) continue;
    if (seg > 0) {
      const pct = Math.max(0, ((coords[i0][2] - coords[i][2]) / (seg * 1000)) * 100);
      slopeKm[SLOPE_DEF.findIndex((d) => pct >= d.min)] += seg;
      if (seg >= 0.25 && (!maxSlope || pct > maxSlope.pct)) maxSlope = { pct, atKm: (cum[i0] + cum[i]) / 2 };
    }
    i0 = i;
  }
  for (let i = 1; i < coords.length; i++) {
    const seg = cum[i] - cum[i - 1];
    const mid = (coords[i][2] + coords[i - 1][2]) / 2;
    bandKm[BAND_DEF.findIndex((d) => mid >= d.min)] += seg;
  }
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0) || 1;
  const sSum = sum(slopeKm), bSum = sum(bandKm);
  return {
    totalKm, straightKm, sinuosity: straightKm > 0 ? totalKm / straightKm : 1,
    startElev, endElev, dropM, avgSlopePct: totalKm > 0 ? (dropM / (totalKm * 1000)) * 100 : 0,
    maxSlope,
    slopeClasses: SLOPE_DEF.map((d, k) => ({
      label: tx(SLOPE_KEY[k], lang, d.label),
      range: tx(SLOPE_RANGE_KEY[k], lang, d.range),
      km: slopeKm[k], share: slopeKm[k] / sSum, color: d.color,
    })),
    bands: BAND_DEF.map((d, k) => ({ label: tx(BAND_KEY[k], lang, d.label), km: bandKm[k], share: bandKm[k] / bSum })),
    profile: { km: cum, elev: coords.map((c) => c[2]) },
    cumKm: cum,
  };
}

/** 行政区采样点 → 落在流路的公里位置（取最近的路径点）。 */
export function adminKm(admin: { name: string; lon: number; lat: number }[], coords: number[][], cum: number[]) {
  return admin.map((a) => {
    let best = 0, bd = Infinity;
    for (let i = 0; i < coords.length; i++) {
      const d = haversineKm([a.lon, a.lat], coords[i]);
      if (d < bd) { bd = d; best = i; }
    }
    return { ...a, km: cum[best] };
  });
}

const KIND_ZH: Record<string, string> = {
  river: "河流", stream: "溪流", canal: "运河/水渠", lake: "湖泊", reservoir: "水库", pond: "池塘", river_area: "河面", "": "水系",
};
export const kindZh = (k: string) => kindName(k, "zh-CN");

const KIND_KEY: Record<string, string> = {
  river: "waterRiver", stream: "waterStream", canal: "waterCanal", lake: "waterLake",
  reservoir: "waterReservoir", pond: "waterPond", river_area: "waterRiverArea", "": "waterSystem",
};

export function kindName(k: string, lang: Language = currentLanguage()): string {
  const key = KIND_KEY[k] ?? "waterSystem";
  return tx(key, lang, KIND_ZH[k] ?? "水系");
}

export interface WaterRow { name: string; kind: string; from_km: number; to_km: number }
/** 合并同名要素（保留首次出现的顺序，区间取并集），用于"流经水体"列表。 */
export function mergeWaters(rows: WaterRow[]): WaterRow[] {
  const map = new Map<string, WaterRow>();
  for (const r of rows) {
    const cur = map.get(r.name);
    if (!cur) map.set(r.name, { ...r });
    else { cur.from_km = Math.min(cur.from_km, r.from_km); cur.to_km = Math.max(cur.to_km, r.to_km); }
  }
  return [...map.values()].sort((a, b) => a.from_km - b.from_km);
}

/** 依据水体序列给出一句"汇流关系"推断：源头小溪 → … → 入海/终点的干流。仅是顺序描述，不做水系等级判断。 */
export function flowChain(waters: WaterRow[]): string {
  return waters.map((w) => w.name).join(" → ");
}
