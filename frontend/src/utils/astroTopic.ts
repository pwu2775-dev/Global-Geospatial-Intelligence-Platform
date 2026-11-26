/**
 * 航天面板「天文」子专题的纯计算层（零网络依赖、可单测）。
 *
 * 把 utils/astronomy.ts 的本地历算（月相 / Wikipedia 日出方程晨昏蒙影）组合成
 * 可排序、可统计、可导出的逐日时间表；口径与分析面板 AstroSection 保持一致，
 * 避免两处算出不同的「今晚暗窗」或「观星指数」。
 */

import { textOf } from "../i18n/catalog";
import { P6D_ANALYSIS_TEXT } from "../i18n/catalogs/p6dAnalysis";
import { currentLanguage } from "../i18n/store";
import type { Language } from "../i18n/types";
import { moonPhase, twilightTimes, type MoonPhaseId, type TwilightInfo } from "./astronomy";

const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];
const WEEKDAY_IDS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export type WeekdayId = (typeof WEEKDAY_IDS)[number];
const WEEKDAY_KEY: Record<WeekdayId, string> = {
  sun: "weekdaySun", mon: "weekdayMon", tue: "weekdayTue", wed: "weekdayWed",
  thu: "weekdayThu", fri: "weekdayFri", sat: "weekdaySat",
};

export function weekdayName(id: WeekdayId, lang: Language = currentLanguage()): string {
  const key = WEEKDAY_KEY[id];
  return textOf(lang, P6D_ANALYSIS_TEXT[key], "p6dAnalysis", key, `周${WEEKDAYS[WEEKDAY_IDS.indexOf(id)]}`);
}
const pad = (n: number) => String(n).padStart(2, "0");
const round1 = (v: number) => Math.round(v * 10) / 10;

export interface AstroDayRow {
  /** YYYY-MM-DD（浏览器本地日期） */
  date: string;
  weekday: string;
  /** 稳定星期 id（与 catalog WEEKDAY_TEXT 对应，供多语言渲染） */
  weekdayId: WeekdayId;
  sunrise: string | null;
  sunset: string | null;
  daylightHours: number | null;
  /** 天文昏影终（天文夜开始） */
  astroDusk: string | null;
  /** 天文晨影始（天文夜结束，属次日凌晨） */
  astroDawn: string | null;
  /** 天文暗窗时长（昏影终 → 次日晨影始），无天文夜时为 null */
  darkHours: number | null;
  illumination: number;
  phase: string;
  /** 稳定月相 id（与 catalog MOON_PHASE_TEXT 对应） */
  phaseId: MoonPhaseId;
  /** 暗窗内夜间均云量 %（Open-Meteo 逐小时，覆盖不足时为 null，不补 0） */
  nightCloud: number | null;
}

function toMinutes(hhmm: string | null): number | null {
  if (!hhmm) return null;
  const [h, m] = hhmm.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

/** 两个 HH:mm 之间的小时数；终点早于起点视为跨午。任一事件不存在返回 null（不补 0）。 */
export function hoursBetween(start: string | null, end: string | null): number | null {
  const a = toMinutes(start);
  const b = toMinutes(end);
  if (a == null || b == null) return null;
  const mins = b >= a ? b - a : b + 1440 - a;
  return round1(mins / 60);
}

/** 天文暗窗：当日天文昏影终 → 次日天文晨影始。高纬夏季无天文夜时返回 null。 */
export function darkWindowHours(tw: TwilightInfo): number | null {
  if (tw.noAstronomicalDark || !tw.astroDusk || !tw.astroDawn) return null;
  return hoursBetween(tw.astroDusk, tw.astroDawn);
}

/** 生成从 start 起 days 天的日出日落 / 晨昏蒙影 / 月照时间表（全部本地历算）。 */
export function buildAstroSeries(start: Date, days: number, lat: number, lon: number, lang: Language = currentLanguage()): AstroDayRow[] {
  // 锚在当地正午：避开夏令时切换日的 00:00 漂移
  const base = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 12);
  const out: AstroDayRow[] = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(base.getTime() + i * 86400000);
    const tw = twilightTimes(d, lat, lon, lang);
    const moon = moonPhase(d, lang);
    out.push({
      date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
      weekday: weekdayName(WEEKDAY_IDS[d.getDay()], lang),
      weekdayId: WEEKDAY_IDS[d.getDay()],
      sunrise: tw.sunrise,
      sunset: tw.sunset,
      daylightHours: hoursBetween(tw.sunrise, tw.sunset),
      astroDusk: tw.astroDusk,
      astroDawn: tw.astroDawn,
      darkHours: darkWindowHours(tw),
      illumination: moon.illumination,
      phase: moon.phase,
      phaseId: moon.phaseId,
      nightCloud: null,
    });
  }
  return out;
}

// ── 观星天气修正 ─────────────────────────────────────────────────────────────
// Open-Meteo 逐小时 cloud_cover 本来就在请求（/weather/forecast，timezone=auto，
// hourly.time 是「地点本地」墙钟字符串）；本地历算的暗窗是「浏览器本地」时间。
// tzDeltaMin = 地点 UTC 偏移 − 浏览器 UTC 偏移（分钟），用于把暗窗换算到地点本地。

/** Open-Meteo 逐小时记录的窄化视图（来自 /weather/forecast 的 hourly 数组）。 */
export interface HourlyCloudPoint {
  time: string;
  cloud_cover: number | string | null | undefined;
}

/** 把 "YYYY-MM-DD HH:mm"（浏览器本地墙钟）+ 时区差换算成「地点本地墙钟」的伪 UTC 分钟值。
 *  墙钟一律按 UTC 语义解析作单调比较键，两侧口径一致即可正确对齐。 */
function wallToLocMin(date: string, hhmm: string, tzDeltaMin: number): number | null {
  const [y, mo, dd] = date.split("-").map(Number);
  const t = toMinutes(hhmm);
  if (!Number.isFinite(y) || t == null) return null;
  return (Date.UTC(y, mo - 1, dd) + t * 60000 + tzDeltaMin * 60000) / 60000;
}

/** 把 "2026-11-09T22:00"（地点本地墙钟）解析成同口径的伪 UTC 分钟值。 */
function isoToLocMin(iso: string): number | null {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return null;
  const [, y, mo, dd, h, mi] = m.map(Number) as unknown as number[];
  return (Date.UTC(y, mo - 1, dd, h, mi)) / 60000;
}

/**
 * 把逐小时云量合并进时间表：第 i 行的暗窗 = 当日天文昏影终 → 次日天文晨影始，
 * 落在暗窗内的小时取 cloud_cover 均值；预报未覆盖、缺天文夜或样本为空 → null（不补 0）。
 * 末行没有次日晨影始，恒为 null。
 */
export function applyNightCloud(
  rows: AstroDayRow[],
  hourly: readonly HourlyCloudPoint[] | undefined | null,
  tzDeltaMin: number,
): AstroDayRow[] {
  if (!hourly || hourly.length === 0) return rows;
  const pts = hourly
    .map((h) => ({ t: isoToLocMin(h.time), v: typeof h.cloud_cover === "number" ? h.cloud_cover : null }))
    .filter((p): p is { t: number; v: number } => p.t != null && p.v != null);
  if (pts.length === 0) return rows;
  return rows.map((row, i) => {
    const next = rows[i + 1];
    if (!next || !row.astroDusk || !next.astroDawn) return row;
    const start = wallToLocMin(row.date, row.astroDusk, tzDeltaMin);
    const end = wallToLocMin(next.date, next.astroDawn, tzDeltaMin);
    if (start == null || end == null || end <= start) return row;
    const inWin = pts.filter((p) => p.t >= start && p.t < end);
    if (inWin.length === 0) return row;
    return {
      ...row,
      nightCloud: Math.round(inWin.reduce((a, p) => a + p.v, 0) / inWin.length),
    };
  });
}

/** 适合观星的夜晚：有天文暗窗 + 月照 ≤ 25% + 暗窗云量已知且 ≤ 30%。 */
export function isGoodStargazingNight(row: AstroDayRow): boolean {
  return row.darkHours != null
    && row.illumination <= 25
    && row.nightCloud != null
    && row.nightCloud <= 30;
}

export interface AstroSeriesSummary {
  days: number;
  meanDarkHours: number | null;
  maxDarkHours: number | null;
  /** 无天文暗窗的夜数（极昼/极夜或高纬夏季） */
  noDarkNights: number;
  /** 月照 ≤ 25% 的「新月窗口」天数 */
  newMoonDays: number;
  /** 适合观星的夜晚数（新月窗口 ∩ 暗窗云量 ≤ 30%，云量未知不计入） */
  goodNights: number;
  /** 已知夜间云量的夜的均值 %（全部未知时为 null） */
  meanNightCloud: number | null;
  meanDaylightHours: number | null;
}

export function summariseAstroSeries(rows: AstroDayRow[]): AstroSeriesSummary {
  const dark = rows.map((r) => r.darkHours).filter((v): v is number => v != null);
  const daylight = rows.map((r) => r.daylightHours).filter((v): v is number => v != null);
  const clouds = rows.map((r) => r.nightCloud).filter((v): v is number => v != null);
  const mean = (xs: number[]) => xs.length ? round1(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
  return {
    days: rows.length,
    meanDarkHours: mean(dark),
    maxDarkHours: dark.length ? Math.max(...dark) : null,
    noDarkNights: rows.length - dark.length,
    newMoonDays: rows.filter((r) => r.illumination <= 25).length,
    goodNights: rows.filter(isGoodStargazingNight).length,
    meanNightCloud: mean(clouds),
    meanDaylightHours: mean(daylight),
  };
}

/** Bortle 区间字符串（形如 "≈B1–2"）取起始等级数字；无法解析返回 null。 */
export function bortleNumber(bortle: string | null | undefined): number | null {
  const m = bortle?.match(/B(\d)/);
  return m ? Number(m[1]) : null;
}

/**
 * 综合观星指数 1–5：光污染 Bortle 与月照加权；传入暗窗云量时加入天气因子
 * （晴空→5 分、≥80% 云量→1 分），三项取均值。口径与分析面板 AstroSection
 * 的两因子版一致（B1→5 分、新月→5 分）；不传云量时行为与旧版完全相同。
 */
export function stargazingScore(
  bortle: string | null | undefined,
  illumination: number,
  cloudPct?: number | null,
): number | null {
  const b = bortleNumber(bortle);
  if (b == null) return null;
  const lpScore = Math.max(1, 6 - b);
  const moonScore = 5 - Math.abs(illumination - 50) / 50 * 4;
  const scores = [lpScore, moonScore];
  if (cloudPct != null) scores.push(Math.max(1, Math.min(5, 5 - cloudPct / 20)));
  return Math.max(1, Math.min(5, Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)));
}

/** 表格导出为 CSV 文本（不带 BOM，交给 downloadCsv 统一添加）。
 *  元数据行以 `#` 开头，沿用 utils/launchStats.ts::alignedCsv 的长表导出惯例。 */
export function astroCsv(
  head: string[],
  rows: (string | number | null)[][],
  meta: string[] = [],
): string {
  const esc = (v: string | number | null) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines: (string | number | null)[][] = [
    ...meta.map((m) => [`# ${m}`]), head, ...rows,
  ];
  return lines.map((r) => r.map(esc).join(",")).join("\n");
}
