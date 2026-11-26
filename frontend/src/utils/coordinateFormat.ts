/**
 * 一个经纬度点的多种常用格式化——右键菜单"复制坐标"、位置检查器共用。
 *
 * 度分秒/MGRS/UTM 是野外测绘、军用坐标交换最常见的三种书面格式，跟当前
 * 应用里默认的十进制度不是同一套读者习惯；给用户选择余地而不是只认一种。
 */

import * as mgrs from "mgrs";
import { latLonToUTM, utmLatBand, utmZone } from "./utm";
import type { Language } from "../i18n/types";
import { currentLanguage } from "../i18n/store";
import { textOf } from "../i18n/catalog";
import { COORD_UI } from "../i18n/catalogs/visibleChrome";

export interface CoordFormat {
  key: string;
  label: string;
  value: string;
}

/** 十进制度，如 "39.90469, 116.40717"。 */
export function formatDD(lat: number, lon: number, precision = 5): string {
  return `${lat.toFixed(precision)}, ${lon.toFixed(precision)}`;
}

function dms(v: number, isLat: boolean): string {
  const hemi = isLat ? (v >= 0 ? "N" : "S") : (v >= 0 ? "E" : "W");
  const a = Math.abs(v);
  const d = Math.floor(a);
  const mFull = (a - d) * 60;
  const m = Math.floor(mFull);
  const s = (mFull - m) * 60;
  // 60″ 四舍五入进位到分，分进位到度——避免出现 "12°60.0′" 这种非法书写
  const sRound = Math.round(s * 10) / 10;
  if (sRound >= 60) return dmsCarry(d, m + 1, 0, hemi);
  return dmsCarry(d, m, sRound, hemi);
}
function dmsCarry(d: number, m: number, s: number, hemi: string): string {
  if (m >= 60) { d += 1; m -= 60; }
  return `${d}°${String(m).padStart(2, "0")}′${s.toFixed(1).padStart(4, "0")}″${hemi}`;
}

/** 度分秒，如 "39°54′16.9″N 116°24′25.8″E"。 */
export function formatDMS(lat: number, lon: number): string {
  return `${dms(lat, true)} ${dms(lon, false)}`;
}

/** MGRS（军用格网参考系），如 "50TXK1234567890"；极区（mgrs 库不支持）返回 null。 */
export function formatMGRS(lat: number, lon: number): string | null {
  if (lat < -80 || lat > 84) return null;
  try {
    return mgrs.forward([lon, lat]) as string;
  } catch {
    return null;
  }
}

/** UTM 投影坐标，如 "50S 445123E 4412345N"；UTM 定义域外（南北纬 80°/84°外）返回 null。 */
export function formatUTM(lat: number, lon: number): string | null {
  if (lat < -80 || lat > 84) return null;
  const zone = utmZone(lon);
  const band = utmLatBand(lat);
  const { easting, northing } = latLonToUTM(lat, lon, zone);
  return `${zone}${band} ${Math.round(easting)}E ${Math.round(northing)}N`;
}

/** 一次性给出全部格式，供 UI 逐行展示 + 各自复制。标签随界面语言。 */
export function allCoordFormats(lat: number, lon: number, lang: Language = currentLanguage()): CoordFormat[] {
  const mgrsVal = formatMGRS(lat, lon);
  const utmVal = formatUTM(lat, lon);
  const polar = textOf(lang, COORD_UI.polar, "coord", "polar");
  const label = (id: "dd" | "dms" | "mgrs" | "utm") => textOf(lang, COORD_UI[id], "coord", id);
  return [
    { key: "dd", label: label("dd"), value: formatDD(lat, lon) },
    { key: "dms", label: label("dms"), value: formatDMS(lat, lon) },
    { key: "mgrs", label: label("mgrs"), value: mgrsVal ?? polar },
    { key: "utm", label: label("utm"), value: utmVal ?? polar },
  ];
}
