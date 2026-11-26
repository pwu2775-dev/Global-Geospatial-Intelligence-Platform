/** 太阳系工作区的时间与数值口径：UTC 分钟、AU 距离、上游空值。 */
import type { Language } from "../../i18n/types";
import { textOf } from "../../i18n/catalog";
import { SOLAR_BODY_TEXT, SOLAR_FORMAT_TEXT } from "../../i18n/catalogs/solarSystemWorkspaceUi";

/** datetime-local 的值按 UTC 解释（界面已标注 UTC）。兼容带秒/不带秒两种浏览器取值。 */
export function utcMinuteIso(value: string): string | null {
  const text = value.trim();
  if (!text) return null;
  let iso: string;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(text)) iso = `${text}:00Z`;
  else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(text)) iso = `${text}Z`;
  else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?Z$/.test(text)) iso = text;
  else return null;
  const date = new Date(iso);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

/** 按 UTC 日偏移，返回可直接写回 datetime-local 的 YYYY-MM-DDTHH:mm。 */
export function shiftUtcDays(value: string, days: number): string | null {
  const iso = utcMinuteIso(value);
  if (!iso) return null;
  const date = new Date(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 16);
}

export function utcNowMinute(): string {
  return new Date().toISOString().slice(0, 16);
}

export type DistanceUnit = "au" | "km";
export const AU_KM = 149597870.7;

/** 面板里的日心距离：AU 与公里两种口径，避免为了「单位切换」另写一套数字。 */
export function formatDistance(au: number, unit: DistanceUnit, digits = 3): string {
  return unit === "au" ? `${au.toFixed(digits)} AU` : `${(au * AU_KM).toExponential(2)} km`;
}

/**
 * JPL CAD 的 dist / dist_min / dist_max 是字符串，某些目标会缺值或为 null。
 * Number(null) === 0、Number(undefined) === NaN，直接格式化会把「无数据」画成
 * 「0 AU」或「NaN AU」，这里统一显示为破折号。
 */
export function formatAu(value: unknown, precision = 4): string {
  if (value === null || value === undefined || value === "") return "—";
  const number = Number(value);
  return Number.isFinite(number) ? number.toPrecision(precision) : "—";
}

export function formatAuRange(min: unknown, max: unknown, language: Language = "zh-CN"): string {
  const lo = formatAu(min, 3);
  const hi = formatAu(max, 3);
  return lo === "—" || hi === "—" ? textOf(language, SOLAR_FORMAT_TEXT.noUncertainty, "solarSystemWorkspace", "noUncertainty") : `${lo}–${hi} AU`;
}

/** CAD 的 fullname 常带前导空格和包裹括号，例如 "       (2015 VH65)"。 */
export function eventName(item: { des?: string; fullname?: string | null }, language: Language = "zh-CN"): string {
  const full = (item.fullname ?? "").trim().replace(/^\((.+)\)$/, "$1").trim();
  return full || item.des || textOf(language, SOLAR_FORMAT_TEXT.unnamedTarget, "solarSystemWorkspace", "unnamedTarget");
}

/**
 * 已知天体（DE440 / Horizons 数字 id）→ 通行译名；未知 id 保留上游给的名字。
 * 上游 body.name 可能带编号或中文，这里只对 catalog 收录的常见天体做精确映射。
 */
export function bodyName(id: number | string, language: Language = "zh-CN", fallback = ""): string {
  const row = SOLAR_BODY_TEXT[String(id)];
  return row ? textOf(language, row, "solarSystemWorkspace", `body:${id}`) : fallback;
}
