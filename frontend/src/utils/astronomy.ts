/** 天文历算（纯函数，零网络依赖）：月相 + Wikipedia「日出方程」标准实现的晨昏蒙影。 */

import { textOf } from "../i18n/catalog";
import { P6D_ANALYSIS_TEXT } from "../i18n/catalogs/p6dAnalysis";
import { currentLanguage } from "../i18n/store";
import type { Language } from "../i18n/types";

const RAD = Math.PI / 180;
const DAY_MS = 86400000;
/** 参考合朔：2000-01-06 18:14 UTC（NASA/USNO 基准新月） */
const NEW_MOON_EPOCH = Date.UTC(2000, 0, 6, 18, 14, 0);
const SYNODIC = 29.530588853;

const PHASE_NAMES = ["新月", "娥眉月", "上弦月", "盈凸月", "满月", "亏凸月", "下弦月", "残月"];
/** 与 PHASE_NAMES 一一对应的稳定相位 id（渲染期经 i18n catalog 按语言解析）。 */
export const PHASE_IDS = ["new", "waxingCrescent", "firstQuarter", "waxingGibbous", "full", "waningGibbous", "lastQuarter", "waningCrescent"] as const;
export type MoonPhaseId = (typeof PHASE_IDS)[number];

const PHASE_KEY: Record<MoonPhaseId, string> = {
  new: "moonNew", waxingCrescent: "moonWaxingCrescent", firstQuarter: "moonFirstQuarter", waxingGibbous: "moonWaxingGibbous",
  full: "moonFull", waningGibbous: "moonWaningGibbous", lastQuarter: "moonLastQuarter", waningCrescent: "moonWaningCrescent",
};

export function phaseName(id: MoonPhaseId, lang: Language = currentLanguage()): string {
  const key = PHASE_KEY[id];
  return textOf(lang, P6D_ANALYSIS_TEXT[key], "p6dAnalysis", key, PHASE_NAMES[PHASE_IDS.indexOf(id)]);
}

export interface MoonInfo {
  /** 月龄（0–29.53 天，临近合朔时归零以抵消线性模型残差） */
  age: number;
  /** 被照亮比例 0–100 */
  illumination: number;
  /** 八相名称（中文基准，兼容既有中文消费者） */
  phase: string;
  /** 稳定相位 id（与 catalog MOON_PHASE_TEXT 对应，供多语言渲染） */
  phaseId: MoonPhaseId;
}

export function moonPhase(date: Date, lang: Language = currentLanguage()): MoonInfo {
  const age = (((date.getTime() - NEW_MOON_EPOCH) / DAY_MS) % SYNODIC + SYNODIC) % SYNODIC;
  const frac = age / SYNODIC;
  const illumination = Math.round(((1 - Math.cos(2 * Math.PI * frac)) / 2) * 100);
  const idx = Math.floor((frac * 8 + 0.5) % 8);
  // 线性模型在数百个周期后残留 ±0.2 天漂移：接近下一合朔（照亮极低）时月龄归零
  const displayAge = illumination <= 3 && age > SYNODIC - 1 ? 0 : Math.round(age * 10) / 10;
  return { age: displayAge, illumination, phase: phaseName(PHASE_IDS[idx], lang), phaseId: PHASE_IDS[idx] };
}

// ── 太阳事件（Wikipedia「Sunrise equation」标准实现，±2 分钟级）─────────────
// 日序数以「当地太阳正午」锚定：UTC 日序 − 经度/360（东正西负）。

function sunEventsForDay(utcDayIndex: number, lat: number, lon: number, angle: number) {
  const M = (357.5291 + 0.98560028 * utcDayIndex) % 360;
  const C = 1.9148 * Math.sin(M * RAD) + 0.02 * Math.sin(2 * M * RAD) + 0.0003 * Math.sin(3 * M * RAD);
  const lambda = (M + C + 180 + 102.9372) % 360;
  const Jtransit = 2451545.0 + utcDayIndex - lon / 360 +
    0.0053 * Math.sin(M * RAD) - 0.0069 * Math.sin(2 * lambda * RAD);
  const decl = Math.asin(Math.sin(lambda * RAD) * Math.sin(23.44 * RAD));
  const cosω0 = (Math.cos(angle * RAD) - Math.sin(lat * RAD) * Math.sin(decl)) /
    (Math.cos(lat * RAD) * Math.cos(decl));
  if (cosω0 > 1 || cosω0 < -1) return null;   // 极昼/极夜：太阳达不到该角度
  const ω0 = Math.acos(cosω0) / RAD;
  const toMs = (J: number) => (J - 2440587.5) * DAY_MS;
  return { rise: toMs(Jtransit - ω0 / 360), set: toMs(Jtransit + ω0 / 360) };
}

export interface TwilightInfo {
  sunrise: string | null;
  sunset: string | null;
  civilDawn: string | null;
  civilDusk: string | null;
  nauticalDawn: string | null;
  nauticalDusk: string | null;
  astroDawn: string | null;
  astroDusk: string | null;
  /** 无天文昏影终/晨影始（高纬夏季） */
  noAstronomicalDark: boolean;
}

const LOCALE_TAG: Record<Language, string> = { "zh-CN": "zh-CN", en: "en-US", ja: "ja-JP" };
const fmt = (ms: number | null, lang: Language): string | null =>
  ms == null ? null : new Date(ms).toLocaleTimeString(LOCALE_TAG[lang], { hour: "2-digit", minute: "2-digit", hour12: false });

export function twilightTimes(date: Date, lat: number, lon: number, lang: Language = currentLanguage()): TwilightInfo {
  // 当地太阳正午所属的 UTC 日序（对任意本日时刻都稳定）
  const dayIndex = Math.floor(date.getTime() / DAY_MS - lon / 360 + 0.5);
  const ev = (angle: number) => sunEventsForDay(dayIndex, lat, lon, angle);
  const sunrise = ev(90.833);   // 日出日落（含大气折射）
  const civil = ev(96);         // 民用晨昏
  const nautical = ev(102);     // 航海晨昏
  const astro = ev(108);        // 天文晨昏
  return {
    sunrise: fmt(sunrise?.rise ?? null, lang),
    sunset: fmt(sunrise?.set ?? null, lang),
    civilDawn: fmt(civil?.rise ?? null, lang),
    civilDusk: fmt(civil?.set ?? null, lang),
    nauticalDawn: fmt(nautical?.rise ?? null, lang),
    nauticalDusk: fmt(nautical?.set ?? null, lang),
    astroDawn: fmt(astro?.rise ?? null, lang),
    astroDusk: fmt(astro?.set ?? null, lang),
    noAstronomicalDark: astro == null,
  };
}


// ── 天体星下点（地图标记用）：太阳精确 + 月亮简化 Meeus（±0.3°）──────────────

const norm360 = (deg: number): number => ((deg % 360) + 360) % 360;

/** 格林尼治平恒星时（度）。 */
function gmstDeg(d: number): number {
  return (280.46061837 + 360.98564736629 * d) % 360;
}

export interface Subpoint {
  lat: number;
  lon: number;
}

/** 太阳星下点（太阳位于天顶的地理位置）。 */
export function sunSubpoint(date: Date): Subpoint {
  const d = date.getTime() / DAY_MS - 10957.5;   // J2000 起算天数
  const g = norm360(357.529 + 0.98560028 * d) * RAD;
  const q = norm360(280.459 + 0.98564736 * d) * RAD;
  // q/g 已是弧度；摄动系数（1.915/0.02）是度值，必须 ×RAD
  const lam = q + 1.915 * RAD * Math.sin(g) + 0.02 * RAD * Math.sin(2 * g);
  const e = 23.439 * RAD;
  const decl = Math.asin(Math.sin(e) * Math.sin(lam)) / RAD;
  // 方程 of time（分）：rad → 分 = rad × (180/π) × 4
  const y = Math.tan(e / 2) ** 2;
  const eot = 4 * RAD * (y * Math.sin(2 * q) - 2 * 0.0167 * Math.sin(g));
  const lon = norm360(-15 * ((date.getUTCHours() + date.getUTCMinutes() / 60) - 12 + eot / 60));
  return { lat: Math.round(decl * 100) / 100, lon: Math.round((lon > 180 ? lon - 360 : lon) * 100) / 100 };
}

/** 月亮星下点：λ_moon = λ_sun + 360×相位比例（复用已验证的太阳黄经与月相模型），
 *  黄纬取 β ≈ 5.13°×sin(F)（交点角距 F），合成误差 ~1–3°，地图标记精度足够。 */
export function moonSubpoint(date: Date): Subpoint {
  const d = date.getTime() / DAY_MS - 10957.5;   // J2000 起算天数
  const g = norm360(357.529 + 0.98560028 * d) * RAD;
  const q = norm360(280.459 + 0.98564736 * d) * RAD;
  const lamSun = q + 1.915 * RAD * Math.sin(g) + 0.02 * RAD * Math.sin(2 * g);
  const phaseFrac = ((((date.getTime() - NEW_MOON_EPOCH) / DAY_MS) % SYNODIC + SYNODIC) % SYNODIC) / SYNODIC;
  const lamMoon = norm360(lamSun / RAD + 360 * phaseFrac) * RAD;
  const F = norm360(93.272 + 13.229350 * d) * RAD;
  const beta = 5.128 * RAD * Math.sin(F);
  const e = 23.439 * RAD;
  const decl = Math.asin(Math.sin(beta) * Math.cos(e) + Math.cos(beta) * Math.sin(e) * Math.sin(lamMoon)) / RAD;
  const ra = Math.atan2(Math.sin(lamMoon) * Math.cos(e) - Math.tan(beta) * Math.sin(e), Math.cos(lamMoon)) / RAD;
  const gha = norm360(gmstDeg(d) - ra);
  // 星下点经度 = −GHA（GHA 自格林尼治向西量）
  const lon = -(gha > 180 ? gha - 360 : gha);
  return { lat: Math.round(decl * 100) / 100, lon: Math.round(lon * 100) / 100 };
}

// ── 未来月相预报与照亮序列 ────────────────────────────────────────────────────

export interface PhaseForecast {
  /** 相位名（新月/上弦/满月/下弦，中文基准） */
  phase: string;
  /** 稳定相位 id（与 catalog MOON_PHASE_TEXT 对应） */
  phaseId: MoonPhaseId;
  /** 时刻（本地 Date） */
  date: Date;
}

const MAIN_PHASE_IDS = new Set<MoonPhaseId>(["new", "firstQuarter", "full", "lastQuarter"]);

/** 从 date 起向后搜索未来 num 个主相位（新月/上弦/满月/下弦）时刻。
 *  6 小时步进扫八相名称翻转，精度 ±3 小时（日期级显示足够）。 */
export function nextMoonPhases(date: Date, num = 4, lang: Language = currentLanguage()): PhaseForecast[] {
  const out: PhaseForecast[] = [];
  const stepMs = 6 * 3600 * 1000;
  let t = date.getTime();
  let prev = moonPhase(new Date(t), lang);
  while (out.length < num && t < date.getTime() + 40 * DAY_MS) {
    t += stepMs;
    const cur = moonPhase(new Date(t), lang);
    if (cur.phaseId !== prev.phaseId) {
      if (MAIN_PHASE_IDS.has(cur.phaseId)) out.push({ phase: cur.phase, phaseId: cur.phaseId, date: new Date(t - stepMs / 2) });
      prev = cur;
    }
  }
  return out;
}

/** 未来 days 天的月照亮比例序列（每天一个点，供趋势条形图）。 */
export function moonIlluminationSeries(startDate: Date, days: number): { date: Date; illumination: number }[] {
  const out: { date: Date; illumination: number }[] = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(startDate.getTime() + i * DAY_MS);
    out.push({ date: d, illumination: moonPhase(d).illumination });
  }
  return out;
}
