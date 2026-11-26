/**
 * 详情面板统一格式化基元。
 *
 * 背景：DetailPanel 的各实体子视图此前各自内联格式化，导致缺失值写法、经纬度精度、
 * 单位标注、千分位、时间展示口径互不一致。本模块是全项目唯一的口径定义处，
 * 所有子视图都应改用这里的函数，不要再内联实现。
 *
 * 全模块统一约定：
 * - 缺失值一律返回 DASH（"—"），绝不返回 null / undefined / 空串。
 * - 数字 0 是合法值，不算缺失（历史 bug：真值判断会把 0 显示成"—"）。
 * - 所有函数均为纯函数，对任何输入都不抛异常。
 */

import { currentLanguage } from "../i18n/store";
import type { Language } from "../i18n/types";

/** 缺失值占位符，全项目唯一写法。 */
export const DASH = "—";

/**
 * 与单位之间是否紧贴的单位集合。
 * 空格规则只在此处定义：默认「数值 + 半角空格 + 单位」（如 "1,234 m"、"12.5 °C"），
 * 仅角度符号 "°" 紧贴数值（如 "45°"），符合中文排版与 SI 习惯。
 */
const TIGHT_UNITS = new Set(["°"]);

/**
 * 判断是否为缺失值。
 * 判定口径：null / undefined / NaN / 空字符串（含纯空白）视为缺失；
 * 数字 0、字符串 "0"、false 均不算缺失。
 */
export function isMissing(v: unknown): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === "number") return !Number.isFinite(v);
  if (typeof v === "string") return v.trim() === "";
  return false;
}

/**
 * 缺失值兜底：缺失返回 DASH，否则返回其字符串形式。
 * 注意 orDash(0) === "0"，这是与旧实现最关键的差异。
 */
export function orDash(v: unknown): string {
  if (isMissing(v)) return DASH;
  return String(v);
}

/**
 * 数值格式化：缺失走 orDash；否则按 digits 位四舍五入并加千分位。
 * digits 省略时保留原始精度（最多 6 位小数，避免浮点尾数）。
 */
export function num(v: number | null | undefined, digits?: number): string {
  if (isMissing(v)) return DASH;
  const value = v as number;
  if (digits === undefined) {
    return value.toLocaleString("en-US", { maximumFractionDigits: 6 });
  }
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/**
 * 数值 + 单位。空格规则见 TIGHT_UNITS 注释，全模块只有这一处定义。
 * value 已是格式化后的字符串；若为 DASH 则不追加单位。
 */
export function withUnit(value: string, unit: string): string {
  if (value === DASH) return DASH;
  return TIGHT_UNITS.has(unit) ? `${value}${unit}` : `${value} ${unit}`;
}

/**
 * 纬度单值格式化，统一带 N/S 后缀，如 "31.2304° N"。
 * 缺失返回 DASH。
 */
export function lat(v: number | null | undefined, digits = 4): string {
  if (isMissing(v)) return DASH;
  const value = v as number;
  const hemi = value < 0 ? "S" : "N";
  return `${withUnit(num(Math.abs(value), digits), "°")} ${hemi}`;
}

/**
 * 经度单值格式化，统一带 E/W 后缀，如 "121.4737° E"。
 * 缺失返回 DASH。
 */
export function lon(v: number | null | undefined, digits = 4): string {
  if (isMissing(v)) return DASH;
  const value = v as number;
  const hemi = value < 0 ? "W" : "E";
  return `${withUnit(num(Math.abs(value), digits), "°")} ${hemi}`;
}

/**
 * 经纬度成对格式化，全项目唯一格式："31.2304° N, 121.4737° E"。
 * 任一分量缺失即整体返回 DASH（半个坐标没有展示意义）。
 */
export function coord(
  latValue: number | null | undefined,
  lonValue: number | null | undefined,
  digits = 4,
): string {
  if (isMissing(latValue) || isMissing(lonValue)) return DASH;
  return `${lat(latValue, digits)}, ${lon(lonValue, digits)}`;
}

/** 米，默认 0 位小数，如 "10,668 m"。 */
export function meters(v: number | null | undefined, digits = 0): string {
  return withUnit(num(v, digits), "m");
}

/** 英尺输入 → 米输出（1 ft = 0.3048 m），默认 0 位小数。 */
export function feetToMeters(v: number | null | undefined, digits = 0): string {
  if (isMissing(v)) return DASH;
  return meters((v as number) * 0.3048, digits);
}

/** 千米每小时，默认 0 位小数。 */
export function kmh(v: number | null | undefined, digits = 0): string {
  return withUnit(num(v, digits), "km/h");
}

/** 节（海里/小时），默认 0 位小数。 */
export function knots(v: number | null | undefined, digits = 0): string {
  return withUnit(num(v, digits), "kn");
}

/** 米每秒，默认 1 位小数。 */
export function ms(v: number | null | undefined, digits = 1): string {
  return withUnit(num(v, digits), "m/s");
}

/** 千米每秒，默认 2 位小数（卫星速度用）。 */
export function kms(v: number | null | undefined, digits = 2): string {
  return withUnit(num(v, digits), "km/s");
}

/** m/s 输入 → km/h 输出（乘 3.6），默认 0 位小数。 */
export function msToKmh(v: number | null | undefined, digits = 0): string {
  if (isMissing(v)) return DASH;
  return kmh((v as number) * 3.6, digits);
}

/** 摄氏温度，默认 1 位小数，如 "23.5 °C"。 */
export function celsius(v: number | null | undefined, digits = 1): string {
  return withUnit(num(v, digits), "°C");
}

/** 角度（航向、风向等），默认 0 位小数，紧贴度符号，如 "270°"。 */
export function degrees(v: number | null | undefined, digits = 0): string {
  return withUnit(num(v, digits), "°");
}

/** 百分比，默认 0 位小数，如 "68 %"。 */
export function percent(v: number | null | undefined, digits = 0): string {
  return withUnit(num(v, digits), "%");
}

/**
 * 把任意时间输入解析为毫秒时间戳；无法解析返回 null。
 * 接受 ISO 字符串、Date、毫秒数；空串/非法日期一律视为不可解析。
 */
function parseTime(input: string | number | Date | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  if (input instanceof Date) {
    const t = input.getTime();
    return Number.isFinite(t) ? t : null;
  }
  if (typeof input === "number") {
    return Number.isFinite(input) ? input : null;
  }
  if (input.trim() === "") return null;
  const t = new Date(input).getTime();
  return Number.isFinite(t) ? t : null;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/**
 * 观测时间的绝对展示，本地时区，格式固定为 "YYYY-MM-DD HH:mm:ss"。
 * 输入缺失或非法返回 DASH，不抛异常。
 */
export function observedAt(input: string | number | Date | null | undefined): string {
  const t = parseTime(input);
  if (t === null) return DASH;
  const d = new Date(t);
  const date = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const time = `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  return `${date} ${time}`;
}

/**
 * 观测时间的相对展示。
 * 口径：< 10 秒为「刚刚」；< 60 秒为「N 秒前」；< 60 分为「N 分钟前」；
 * < 24 小时为「N 小时前」；其余为「N 天前」。
 * 时间戳晚于 now（时钟漂移）按「刚刚」处理。输入缺失或非法返回 DASH。
 * 中文措辞保持原样（测试锁定）；en/ja 在调用时按当前界面语言取。
 */
export function ageText(
  input: string | number | Date | null | undefined,
  now: number = Date.now(),
  lang: Language = currentLanguage(),
): string {
  const t = parseTime(input);
  if (t === null) return DASH;
  const seconds = Math.floor((now - t) / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (lang === "en") {
    if (seconds < 10) return "Just now";
    if (seconds < 60) return `${seconds} sec ago`;
    if (minutes < 60) return `${minutes} min ago`;
    if (hours < 24) return `${hours} hr ago`;
    return days === 1 ? "1 day ago" : `${days} days ago`;
  }
  if (lang === "ja") {
    if (seconds < 10) return "たった今";
    if (seconds < 60) return `${seconds} 秒前`;
    if (minutes < 60) return `${minutes} 分前`;
    if (hours < 24) return `${hours} 時間前`;
    return `${days} 日前`;
  }
  if (seconds < 10) return "刚刚";
  if (seconds < 60) return `${seconds} 秒前`;
  if (minutes < 60) return `${minutes} 分钟前`;
  if (hours < 24) return `${hours} 小时前`;
  return `${days} 天前`;
}

/** 数据新鲜度分档。 */
export type Freshness = "live" | "recent" | "stale" | "unknown";

/**
 * 数据新鲜度判定，阈值统一定义在此：
 * - live：距今 <= 5 分钟（含未来时间戳，按时钟漂移处理）
 * - recent：距今 <= 30 分钟
 * - stale：超过 30 分钟
 * - unknown：输入缺失或非法日期
 */
export function freshness(
  input: string | number | Date | null | undefined,
  now: number = Date.now(),
): Freshness {
  const t = parseTime(input);
  if (t === null) return "unknown";
  const seconds = (now - t) / 1000;
  if (seconds <= 5 * 60) return "live";
  if (seconds <= 30 * 60) return "recent";
  return "stale";
}

/**
 * 新鲜度分级配色，全项目唯一定义处。独立于连接状态等其它维度——
 * 通道连着不代表数据就新鲜（可能连上了但上游一直没推送新数据），
 * 不要把这个颜色和连接状态的颜色混用。
 */
export const FRESHNESS_COLOR: Record<Freshness, string> = {
  live: "var(--live)",
  recent: "var(--elevated)",
  stale: "var(--critical)",
  unknown: "var(--text-3)",
};
