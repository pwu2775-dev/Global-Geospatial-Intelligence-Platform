/**
 * 自转轴与轴倾角。
 * - 轴倾角（自转轴与公转轨道面法线的夹角）取公布值：火星 25.19°，月球 6.68°（相对月球绕地轨道面；NASA 行星 / 月球数据表）。
 * - 火星相对黄道的夹角由 IAU 极轴赤经赤纬（solarRotation 里已登记）算出，约 26.8°。
 * - 月球不能这样算：IAU 给的是「平均极」，那约 1.5° 的偏移被放在周期项里，平均极几乎与黄道极重合（只差 0.02°），
 *   所以月球相对黄道的夹角用公布值 1.54°（NASA 月球数据表）。
 */
import { bodyPole } from "./solarRotation";
import type { Language } from "../../i18n/types";
import { textOf } from "../../i18n/catalog";
import { SOLAR_AXIS_TEXT, SOLAR_BODY_TEXT } from "../../i18n/catalogs/solarSystemWorkspaceUi";

export type AxisBody = "moon" | "mars";
export interface AxisInfo {
  body: AxisBody; name: string;
  /** 与公转轨道面法线的夹角（度），公布值 */
  toOrbitDeg: number; orbitRef: string;
  /** 与黄道面法线的夹角（度）：火星由 IAU 极轴算出，月球取公布值 */
  toEclipticDeg: number;
}

const BODY_ID: Record<AxisBody, number> = { moon: 301, mars: 499 };
const OBLIQUITY_J2000 = 23.4392911; // 黄赤交角，度
const PUBLISHED: Record<AxisBody, { toOrbitDeg: number; refKey: string }> = {
  mars: { toOrbitDeg: 25.19, refKey: "refOrbit" },
  moon: { toOrbitDeg: 6.68, refKey: "refMoonOrbit" },
};

/** 北极与黄道北极（ICRF 中为 (0, −sin ε, cos ε)）的夹角，度。 */
export function angleToEclipticDeg(pole: [number, number, number]): number {
  const e = (OBLIQUITY_J2000 * Math.PI) / 180;
  const dot = -pole[1] * Math.sin(e) + pole[2] * Math.cos(e);
  return (Math.acos(Math.min(1, Math.max(-1, dot))) * 180) / Math.PI;
}

const MOON_TO_ECLIPTIC_DEG = 1.54;
export function axisInfo(body: AxisBody, language: Language = "zh-CN"): AxisInfo {
  const pole = bodyPole(BODY_ID[body]);
  const toEclipticDeg = body === "moon" ? MOON_TO_ECLIPTIC_DEG : pole ? angleToEclipticDeg(pole) : NaN;
  const pub = PUBLISHED[body];
  const bodyKey = String(BODY_ID[body]);
  return {
    body,
    name: textOf(language, SOLAR_BODY_TEXT[bodyKey], "solarSystemWorkspace", bodyKey),
    toOrbitDeg: pub.toOrbitDeg,
    orbitRef: textOf(language, SOLAR_AXIS_TEXT[pub.refKey], "solarSystemWorkspace", pub.refKey),
    toEclipticDeg,
  };
}

/** 地图上北极端点的标注文字。 */
export function axisNorthLabel(a: AxisInfo, language: Language = "zh-CN"): string {
  return textOf(language, SOLAR_AXIS_TEXT.northLabel, "solarSystemWorkspace", "northLabel")
    .replace("{{deg}}", a.toOrbitDeg.toFixed(2))
    .replace("{{ref}}", a.orbitRef)
    .replace("{{ecl}}", a.toEclipticDeg.toFixed(2));
}
export function axisSouthLabel(language: Language = "zh-CN"): string {
  return textOf(language, SOLAR_AXIS_TEXT.southLabel, "solarSystemWorkspace", "southLabel");
}
