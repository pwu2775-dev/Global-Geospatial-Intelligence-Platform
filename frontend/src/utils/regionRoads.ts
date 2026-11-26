/**
 * 区域路网下载的分级说明，需与后端 app/services/region_roads.py 的 DETAILS 阈值保持一致：
 * 选区越大，只取越重要的道路（否则 Overpass 单次响应会超限）。
 */

import type { Language } from "../i18n/types";
import { currentLanguage } from "../i18n/store";
import { fill, textOf } from "../i18n/catalog";
import { ROAD_NOTES, ROAD_TIERS } from "../i18n/catalogs/visibleChrome";

export const ROAD_DETAIL_TIERS = [
  { max: 0.3, id: "all" },
  { max: 1.0, id: "motor" },
  { max: Infinity, id: "trunk" },
] as const;

export function roadDetailLabel(spanDeg: number, lang: Language = currentLanguage()): string {
  const tier = ROAD_DETAIL_TIERS.find((t) => spanDeg <= t.max + 1e-9) ?? ROAD_DETAIL_TIERS[2];
  return textOf(lang, ROAD_TIERS[tier.id], "roads", tier.id);
}

export function roadDetailNote(spanDeg: number, lang: Language = currentLanguage()): string {
  const label = roadDetailLabel(spanDeg, lang);
  const span = spanDeg.toFixed(2);
  const id = spanDeg <= ROAD_DETAIL_TIERS[0].max ? "small" : "large";
  return fill(textOf(lang, ROAD_NOTES[id], "roads", id), { span, label, limit: ROAD_DETAIL_TIERS[0].max });
}
