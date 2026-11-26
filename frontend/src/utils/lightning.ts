/** 闪电图层与面板的纯函数：年龄分档配色、视野内计数、文案。 */

import { fill, textOf } from "../i18n/catalog";
import { P6D_ANALYSIS_TEXT } from "../i18n/catalogs/p6dAnalysis";
import { P6D_ANALYSIS_FORMAT_TEXT } from "../i18n/catalogs/p6dAnalysisFormat";
import { currentLanguage } from "../i18n/store";
import type { Language } from "../i18n/types";

export type Strike = [t: number, lat: number, lon: number, sta: number];

/** 年龄分档上界（秒）：<1 分、<5 分、<15 分、<30 分、<60 分、其余。与 Blitzortung 地图的渐变习惯一致。 */
export const AGE_BUCKET_LIMITS_S = [60, 300, 900, 1800, 3600] as const;
export const AGE_COLORS = ["#fff6a8", "#ffd400", "#ff9100", "#ff4d1f", "#c2182b", "#7b3fa0"] as const;
export const AGE_LABELS = ["1 分钟内", "1–5 分钟", "5–15 分钟", "15–30 分钟", "30–60 分钟", "60 分钟以上"] as const;

const AGE_LABEL_KEY = [
  "lightningAge1", "lightningAge2", "lightningAge3", "lightningAge4", "lightningAge5", "lightningAge6",
] as const;

export function ageLabel(index: number, lang: Language = currentLanguage()): string {
  const id = AGE_LABEL_KEY[index] ?? AGE_LABEL_KEY[AGE_LABEL_KEY.length - 1];
  return textOf(lang, P6D_ANALYSIS_TEXT[id], "p6dAnalysis", id, AGE_LABELS[index] ?? AGE_LABELS[AGE_LABELS.length - 1]);
}

const fx = (id: string, lang: Language, values?: Record<string, string | number>): string => {
  const raw = textOf(lang, P6D_ANALYSIS_FORMAT_TEXT[id], "p6dAnalysisFormat", id);
  return values ? fill(raw, values) : raw;
};

export function ageBucket(ageS: number): number {
  for (let i = 0; i < AGE_BUCKET_LIMITS_S.length; i++) if (ageS < AGE_BUCKET_LIMITS_S[i]) return i;
  return AGE_BUCKET_LIMITS_S.length;
}

/** 窗口分钟数 → 可选项。 */
export const WINDOWS = [10, 30, 60, 120] as const;
export type WindowMin = (typeof WINDOWS)[number];

export interface Bounds { west: number; south: number; east: number; north: number }

/** 视野内（含跨 180° 经线）的闪电数。sinceMs 之前的不计。 */
export function countInBounds(strikes: readonly Strike[], b: Bounds, sinceMs = 0): number {
  const wrap = b.west > b.east;
  let n = 0;
  for (const s of strikes) {
    if (s[0] < sinceMs || s[1] < b.south || s[1] > b.north) continue;
    if (wrap ? (s[2] >= b.west || s[2] <= b.east) : (s[2] >= b.west && s[2] <= b.east)) n++;
  }
  return n;
}

/** 把一批闪电转成 GeoJSON；age 档在构建时计算。minAgeS/maxAgeS 为半开区间 [min, max)。 */
export function toFeatures(
  strikes: readonly Strike[], nowMs: number, minAgeS: number, maxAgeS: number, freshSinceMs = Infinity,
): GeoJSON.Feature<GeoJSON.Point>[] {
  const out: GeoJSON.Feature<GeoJSON.Point>[] = [];
  for (const s of strikes) {
    const age = (nowMs - s[0]) / 1000;
    if (age < minAgeS || age >= maxAgeS) continue;
    out.push({
      type: "Feature", geometry: { type: "Point", coordinates: [s[2], s[1]] },
      properties: { t: s[0], b: ageBucket(age), n: s[3], f: s[0] >= freshSinceMs ? 1 : 0 },
    });
  }
  return out;
}

export function fmtAge(ageS: number | null | undefined, lang: Language = currentLanguage()): string {
  if (ageS == null) return fx("lightningAgeDash", lang);
  if (ageS < 90) return fx("lightningSecondsAgo", lang, { n: Math.round(ageS) });
  if (ageS < 5400) return fx("lightningMinutesAgo", lang, { n: Math.round(ageS / 60) });
  return fx("lightningHoursAgo", lang, { n: (ageS / 3600).toFixed(1) });
}

/** 定位质量文案：mds 为参与定位的最大时间偏差跨度（ns），越小越准。 */
export function qualityLabel(
  medianStations: number | null | undefined,
  medianMdsNs: number | null | undefined,
  lang: Language = currentLanguage(),
): string {
  if (medianStations == null) return fx("lightningAgeDash", lang);
  const km = medianMdsNs != null ? (medianMdsNs * 0.3) / 1000 : null;   // 光速 0.3 m/ns
  return km == null
    ? fx("qualityBase", lang, { n: medianStations })
    : fx("qualityWithMds", lang, { n: medianStations, km: km.toFixed(1) });
}

/** 机场雷击影响分级文案与颜色（与后端 impact_level 对应）。 */
export const IMPACT_ZH: Record<string, { label: string; color: string; hint: string }> = {
  overhead: { label: "机场上空", color: "#ff4d1f", hint: "8 km 内有闪电：通常暂停地面作业（加油、装卸）、进离场受限" },
  near: { label: "临近", color: "#ff9100", hint: "8–25 km：地面作业可能受限，进离场需绕飞雷暴" },
  vicinity: { label: "周边", color: "#ffd400", hint: "半径内有闪电但距离较远：关注雷暴移向" },
};

const IMPACT_KEY: Record<string, { label: string; hint: string }> = {
  overhead: { label: "impactOverhead", hint: "impactHintOverhead" },
  near: { label: "impactNear", hint: "impactHintNear" },
  vicinity: { label: "impactVicinity", hint: "impactHintVicinity" },
};

export function impactInfo(level: string, lang: Language = currentLanguage()): { label: string; color: string; hint: string } {
  const raw = IMPACT_ZH[level];
  const key = IMPACT_KEY[level];
  if (!raw || !key) return raw ?? { label: level, color: "#8a8f98", hint: "" };
  return {
    label: textOf(lang, P6D_ANALYSIS_TEXT[key.label], "p6dAnalysis", key.label, raw.label),
    color: raw.color,
    hint: textOf(lang, P6D_ANALYSIS_TEXT[key.hint], "p6dAnalysis", key.hint, raw.hint),
  };
}
