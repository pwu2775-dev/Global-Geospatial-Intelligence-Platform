/**
 * 太阳直射点（日下点：太阳位于天顶的地面位置）——信息与 24 小时轨迹。
 * 位置由 terminatorBands.subsolarPoint 给出（与晨昏线图层同一套天文计算，精度约 0.1°）。
 */

import { fill, textOf } from "../i18n/catalog";
import { P6D_ANALYSIS_TEXT } from "../i18n/catalogs/p6dAnalysis";
import { currentLanguage } from "../i18n/store";
import type { Language } from "../i18n/types";

import { subsolarPoint } from "./terminatorBands";

export const TROPIC_DEG = 23.4366;   // 回归线纬度（黄赤交角，随年代极缓变化）

export interface SubsolarInfo {
  lat: number; lon: number;
  /** 太阳赤纬 = 日下点纬度 */
  declination: number;
  /** 与最近回归线的关系 */
  tropic: string;
  hemisphere: string;
}

export function subsolarInfo(now: number, lang: Language = currentLanguage()): SubsolarInfo {
  const { lat, lon } = subsolarPoint(now);
  const north = TROPIC_DEG - lat, south = lat + TROPIC_DEG;
  const tx = (id: string, values?: Record<string, string | number>): string => {
    const raw = textOf(lang, P6D_ANALYSIS_TEXT[id], "p6dAnalysis", id);
    return values ? fill(raw, values) : raw;
  };
  const tropic = lat >= 0
    ? tx("subsolarTropicNorth", { deg: north.toFixed(2), km: Math.round(north * 111) })
    : tx("subsolarTropicSouth", { deg: south.toFixed(2), km: Math.round(south * 111) });
  const hemisphere = Math.abs(lat) < 0.5
    ? tx("subsolarHemiEquator")
    : lat > 0 ? tx("subsolarHemiNorth") : tx("subsolarHemiSouth");
  return { lat, lon, declination: lat, tropic, hemisphere };
}

/** 日下点在 [now, now+hours] 内的地面轨迹，越过 ±180° 经线时拆段，避免地图上画出横贯全球的线。 */
export function subsolarTrack(now: number, hours = 24, stepMin = 10): [number, number][][] {
  const segs: [number, number][][] = [];
  let cur: [number, number][] = [];
  const n = Math.round((hours * 60) / stepMin);
  for (let i = 0; i <= n; i++) {
    const p = subsolarPoint(now + i * stepMin * 60_000);
    const pt: [number, number] = [p.lon, p.lat];
    if (cur.length && Math.abs(pt[0] - cur[cur.length - 1][0]) > 180) { segs.push(cur); cur = []; }
    cur.push(pt);
  }
  if (cur.length) segs.push(cur);
  return segs;
}

export const fmtLat = (lat: number) => `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? "N" : "S"}`;
export const fmtLon = (lon: number) => `${Math.abs(lon).toFixed(2)}° ${lon >= 0 ? "E" : "W"}`;
