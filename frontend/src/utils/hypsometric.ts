/**
 * 分层设色地形（hypsometric tint）：按海拔给 DEM 上色。三套配色，输出 MapLibre `color-relief-color`
 * 表达式（["interpolate", ["linear"], ["elevation"], 海拔m, 颜色, ...]）与图例色标。
 * 海拔单位米；AWS Terrarium DEM 含粗分辨率海底地形，可选是否给 0 m 以下上色。
 */

import { textOf } from "../i18n/catalog";
import { P6D_ANALYSIS_TEXT } from "../i18n/catalogs/p6dAnalysis";
import { currentLanguage } from "../i18n/store";
import type { Language } from "../i18n/types";

export type SchemeId = "classic" | "gray" | "vivid";
type Stop = [number, string];

export interface Scheme { id: SchemeId; label: string; hint: string; land: Stop[]; ocean: Stop[] }

export const SCHEMES: Scheme[] = [
  {
    id: "classic", label: "经典地形", hint: "低地绿 → 丘陵黄褐 → 高山灰白，教科书式分层设色",
    land: [[0, "#4f8a5b"], [200, "#79a663"], [500, "#b7c281"], [1000, "#d9cf94"], [1500, "#d3b47a"], [2000, "#c39a62"],
      [3000, "#a37650"], [4000, "#8a6250"], [5000, "#9c8a86"], [6000, "#c8c0bd"], [7000, "#eeeeee"], [8900, "#ffffff"]],
    ocean: [[-8000, "#0b2c5b"], [-4000, "#124a8a"], [-2000, "#1d6bb0"], [-200, "#3f95cf"]],
  },
  {
    id: "gray", label: "灰度", hint: "黑 → 白，只表达高低，不抢其它图层的颜色",
    land: [[0, "#2a2a2a"], [1000, "#606060"], [2500, "#9a9a9a"], [4500, "#d0d0d0"], [8900, "#ffffff"]],
    ocean: [[-8000, "#05080c"], [-3000, "#141c26"], [-200, "#26323f"]],
  },
  {
    id: "vivid", label: "高对比", hint: "蓝绿 → 黄 → 橙红 → 白，适合区分细微高差",
    land: [[0, "#2b83ba"], [300, "#5aa7a8"], [800, "#abdda4"], [1500, "#ffffbf"], [2500, "#fdae61"], [4000, "#e6532f"],
      [5500, "#b01a1a"], [8900, "#ffffff"]],
    ocean: [[-8000, "#1a1a4a"], [-4000, "#2a3a8a"], [-1000, "#3a62b8"]],
  },
];

const find = (id: SchemeId) => SCHEMES.find((s) => s.id === id) ?? SCHEMES[0];

const SCHEME_KEY: Record<SchemeId, { label: string; hint: string }> = {
  classic: { label: "schemeClassic", hint: "schemeClassicHint" },
  gray: { label: "schemeGray", hint: "schemeGrayHint" },
  vivid: { label: "schemeVivid", hint: "schemeVividHint" },
};

export function schemeLabel(id: SchemeId, lang: Language = currentLanguage()): string {
  const s = find(id), key = SCHEME_KEY[s.id].label;
  return textOf(lang, P6D_ANALYSIS_TEXT[key], "p6dAnalysis", key, s.label);
}

export function schemeHint(id: SchemeId, lang: Language = currentLanguage()): string {
  const s = find(id), key = SCHEME_KEY[s.id].hint;
  return textOf(lang, P6D_ANALYSIS_TEXT[key], "p6dAnalysis", key, s.hint);
}

/** 色标序列（升序）。不含海底时 0 m 以下透明，让底图的海洋/水体原样露出。 */
export function stopsFor(id: SchemeId, ocean: boolean): Stop[] {
  const s = find(id);
  const first = s.land[0];
  // 海底：最浅一档延伸到 -1 m，0 m 起换成陆地色（海岸线处颜色突变，而不是蓝绿渐变）
  if (ocean) return [...s.ocean, [-1, s.ocean[s.ocean.length - 1][1]] as Stop, ...s.land];
  return [[-11000, "rgba(0,0,0,0)"], [-1, "rgba(0,0,0,0)"], [0, hexToRgba(first[1], 0)], [1, first[1]], ...s.land.slice(1)];
}

function hexToRgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export function colorReliefExpr(id: SchemeId, ocean: boolean): unknown[] {
  const e: unknown[] = ["interpolate", ["linear"], ["elevation"]];
  for (const [m, c] of stopsFor(id, ocean)) e.push(m, c);
  return e;
}

export interface LegendStop { elevation: number; color: string }
/** 图例：只取有代表性的整数节点，含最低（0 m 或海底）与最高海拔。 */
export function legendStops(id: SchemeId, ocean: boolean): LegendStop[] {
  return stopsFor(id, ocean)
    .filter(([m, c]) => !c.startsWith("rgba(0,0,0,0)") && (m === 0 || m === 1 ? m === 1 : true))
    .map(([m, c]) => ({ elevation: m === 1 ? 0 : m, color: c }));
}
