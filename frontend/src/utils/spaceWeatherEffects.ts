/**
 * 空间天气对地球的效应公式（太阳系工作区与地球地图共用）。均为业务近似，界面须注明。
 *
 *  · D-RAP（NOAA SWPC）：日下点受影响最高频率 f0 = 10·log₁₀(Ix) + 65 MHz（Ix 为 GOES 0.1–0.8 nm 通量 W/m²），
 *    其余位置乘 cos^0.75(太阳天顶角)，夜侧为 0。
 *  · 极光赤道向边界：地磁纬度 ≈ 66° − 2°·Kp（Starkov 型线性近似，夜侧）。
 *  · NOAA 空间天气等级 R（X 射线）、S（≥10 MeV 质子 pfu）、G（Kp）。
 */

import { fill, textOf } from "../i18n/catalog";
import { P6D_SIM_SCALE_TEXT } from "../i18n/catalogs/p6dSim";
import { currentLanguage } from "../i18n/store";
import type { Language } from "../i18n/types";

const D2R = Math.PI / 180;

export function scaleLabel(
  kind: "R" | "S" | "G",
  level: number,
  lang: Language = currentLanguage(),
): string {
  if (level <= 0) return textOf(lang, P6D_SIM_SCALE_TEXT.scaleNone, "p6dSim", "scaleNone");
  const id = `scale${kind}`;
  const severityId = `scaleSeverity${Math.min(5, Math.max(1, Math.round(level)))}`;
  return fill(textOf(lang, P6D_SIM_SCALE_TEXT[id], "p6dSim", id), {
    level,
    severity: textOf(lang, P6D_SIM_SCALE_TEXT[severityId], "p6dSim", severityId),
  });
}

export function flareClassToFlux(cls: string | null | undefined): number | null {
  const m = /^\s*([ABCMX])\s*(\d+(?:\.\d+)?)?\s*$/i.exec(cls ?? "");
  if (!m) return null;
  const base = { A: 1e-8, B: 1e-7, C: 1e-6, M: 1e-5, X: 1e-4 }[m[1].toUpperCase() as "A"];
  return base * Number(m[2] ?? 1);
}

export function fluxToClass(flux: number): string {
  const letters: [string, number][] = [["X", 1e-4], ["M", 1e-5], ["C", 1e-6], ["B", 1e-7], ["A", 1e-8]];
  for (const [l, b] of letters) if (flux >= b) return `${l}${(flux / b).toFixed(1)}`;
  return "A0";
}

export function drapHaf(fluxWm2: number, zenithDeg: number): number {
  if (!(fluxWm2 > 0) || zenithDeg >= 90) return 0;
  const f0 = 10 * Math.log10(fluxWm2) + 65;
  if (f0 <= 0) return 0;
  return f0 * Math.pow(Math.cos(zenithDeg * D2R), 0.75);
}

export function auroraBoundaryMlat(kp: number): number {
  return 66 - 2 * Math.max(0, Math.min(9, kp));
}

export function rScale(flux: number | null | undefined): number {
  if (flux == null) return 0;
  return flux >= 2e-3 ? 5 : flux >= 1e-3 ? 4 : flux >= 1e-4 ? 3 : flux >= 5e-5 ? 2 : flux >= 1e-5 ? 1 : 0;
}
export function sScale(pfu: number | null | undefined): number {
  if (pfu == null) return 0;
  return pfu >= 1e5 ? 5 : pfu >= 1e4 ? 4 : pfu >= 1e3 ? 3 : pfu >= 1e2 ? 2 : pfu >= 10 ? 1 : 0;
}
/** NOAA：G5 = Kp 9，G4 = Kp 8（含 9−）……G1 = Kp 5。 */
export function gScale(kp: number | null | undefined): number {
  if (kp == null) return 0;
  return kp >= 8.99 ? 5 : kp >= 7.67 ? 4 : kp >= 6.67 ? 3 : kp >= 5.67 ? 2 : kp >= 4.67 ? 1 : 0;
}

/** 地磁偶极北极（IGRF-13 外推到 2025 年前后，约 80.8°N, 72.8°W）。仅用于示意性的极光边界绘制。 */
export const DIPOLE_POLE = { lat: 80.8, lon: -72.8 } as const;

/** 地磁坐标 → 地理坐标（中心偶极近似）。 */
export function geomagToGeo(mlat: number, mlon: number): { lat: number; lon: number } {
  const pl = DIPOLE_POLE.lat * D2R, pn = DIPOLE_POLE.lon * D2R;
  const a = mlat * D2R, b = mlon * D2R;
  // 地磁系中的单位向量
  const xm = Math.cos(a) * Math.cos(b), ym = Math.cos(a) * Math.sin(b), zm = Math.sin(a);
  // 旋转：先绕 y 轴转 (90°−极纬)，再绕 z 轴转极经
  const t = Math.PI / 2 - pl;
  const x1 = xm * Math.cos(t) + zm * Math.sin(t);
  const z1 = -xm * Math.sin(t) + zm * Math.cos(t);
  const x = x1 * Math.cos(pn) - ym * Math.sin(pn);
  const y = x1 * Math.sin(pn) + ym * Math.cos(pn);
  return { lat: Math.asin(Math.max(-1, Math.min(1, z1))) / D2R, lon: Math.atan2(y, x) / D2R };
}

/** 某 Kp 下南北两条极光边界（地理坐标折线，经度 −180..180 按地磁经度一周采样）。 */
export function auroraBoundaryLines(kp: number, n = 145): { north: [number, number][]; south: [number, number][] } {
  const m = auroraBoundaryMlat(kp);
  const north: [number, number][] = [], south: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const mlon = -180 + (360 * i) / (n - 1);
    const a = geomagToGeo(m, mlon), b = geomagToGeo(-m, mlon);
    north.push([a.lon, a.lat]);
    south.push([b.lon, b.lat]);
  }
  return { north, south };
}

/** 某地太阳天顶角（sub 为太阳直射点，见 utils/terminatorBands.subsolarPoint）。 */
export function zenithDeg(lat: number, lon: number, sub: { lat: number; lon: number }): number {
  const c = Math.sin(lat * D2R) * Math.sin(sub.lat * D2R)
    + Math.cos(lat * D2R) * Math.cos(sub.lat * D2R) * Math.cos((lon - sub.lon) * D2R);
  return Math.acos(Math.max(-1, Math.min(1, c))) / D2R;
}

export const SCALE_ZH = {
  R: ["无", "R1 轻微", "R2 中等", "R3 强", "R4 严重", "R5 极端"],
  S: ["无", "S1 轻微", "S2 中等", "S3 强", "S4 严重", "S5 极端"],
  G: ["无", "G1 轻微", "G2 中等", "G3 强", "G4 严重", "G5 极端"],
} as const;
