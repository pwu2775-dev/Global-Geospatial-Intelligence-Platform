/**
 * 火星历法：把 UTC 时刻换算成火星年（MY）与太阳经度 Ls（0° = 北半球春分，90° 夏至，180° 秋分，270° 冬至）。
 * Ls 用 Allison & McEwen（2000, Planet. Space Sci. 48, 215）的火星历：精度约 0.2°（不到一个地球日）。
 * 火星年自 1955-04-11 起记 MY1（Clancy 等 2000 的约定），每年平均 686.9726 个地球日。
 */
const DAY = 86_400_000;
const MARS_YEAR_DAYS = 686.9726;
const MY1_START = Date.UTC(1955, 3, 11, 22, 0, 0);
const rad = (d: number) => (d * Math.PI) / 180;

import { fill, textOf } from "../../i18n/catalog";
import type { Language } from "../../i18n/types";
import { SOLAR_MARS_TIME_TEXT } from "../../i18n/catalogs/solarSystemWorkspaceUi";

const PBS_A = [0.0071, 0.0057, 0.0039, 0.0037, 0.0021, 0.0020, 0.0018];
const PBS_TAU = [2.2353, 2.7543, 1.1177, 15.7866, 2.1354, 2.4694, 32.8493];
const PBS_PHI = [49.409, 168.173, 191.837, 21.736, 15.704, 95.528, 49.095];

/** 太阳经度 Ls，度，[0, 360)。 */
export function marsLs(ms: number): number {
  const jd = ms / DAY + 2440587.5 + 66 / 86400; // UTC → TT（取 66 s 的常数偏差，对 Ls 的影响远小于 0.001°）
  const dj = jd - 2451545.0;
  const M = rad(19.3871 + 0.52402075 * dj);
  const alphaFms = 270.3871 + 0.524038496 * dj;
  let pbs = 0;
  for (let i = 0; i < PBS_A.length; i++) pbs += PBS_A[i] * Math.cos(rad((0.985626 * dj) / PBS_TAU[i] + PBS_PHI[i]));
  const eoc = (10.691 + 3.0e-7 * dj) * Math.sin(M) + 0.623 * Math.sin(2 * M) + 0.05 * Math.sin(3 * M) + 0.005 * Math.sin(4 * M) + 0.0005 * Math.sin(5 * M) + pbs;
  return (((alphaFms + eoc) % 360) + 360) % 360;
}

/** 火星年序号（MY1 起算，整数）。按 Ls 修正，避免年交界处因 Ls 回绕而差一年。 */
export function marsYear(ms: number, ls = marsLs(ms)): number {
  const sinceStart = (ms - MY1_START) / DAY - (ls / 360) * MARS_YEAR_DAYS;
  return 1 + Math.round(sinceStart / MARS_YEAR_DAYS);
}

export interface MarsDate { my: number; ls: number }
export function marsDate(ms: number): MarsDate {
  const ls = marsLs(ms);
  return { my: marsYear(ms, ls), ls };
}

/** Ls 在单调递增的 Ls 表（669 个火星日）里最近的位置，返回年内火星日序号 1–N。 */
export function soyFromLs(ls: number, table: ArrayLike<number>): number {
  const n = table.length;
  if (n === 0) return 1;
  if (ls <= table[0]) return 1;
  if (ls >= table[n - 1]) return n;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (table[mid] <= ls) lo = mid; else hi = mid; }
  return ls - table[lo] <= table[hi] - ls ? lo + 1 : hi + 1;
}

export const SEASONS: Array<{ ls: number; key: string; axisKey: string }> = [
  { ls: 0, key: "seasonSpringEquinox", axisKey: "seasonAxisSpringEquinox" },
  { ls: 90, key: "seasonSummerSolstice", axisKey: "seasonAxisSummerSolstice" },
  { ls: 180, key: "seasonAutumnEquinox", axisKey: "seasonAxisAutumnEquinox" },
  { ls: 270, key: "seasonWinterSolstice", axisKey: "seasonAxisWinterSolstice" },
];

/** 北半球季节名（0–90 春、90–180 夏、180–270 秋、270–360 冬）；单位与用词随语言（默认中文，测试按中文断言）。 */
export function marsSeason(ls: number, language: Language = "zh-CN"): string {
  const keys = ["seasonSpring", "seasonSummer", "seasonAutumn", "seasonWinter"];
  const key = keys[Math.min(3, Math.floor((((ls % 360) + 360) % 360) / 90))];
  return textOf(language, SOLAR_MARS_TIME_TEXT[key], "solarSystemWorkspace", key);
}

/** 沙尘季：Ls 180°–360°（近日点前后，全球性沙尘暴多发于此）。 */
export const isDustSeason = (ls: number) => ls >= 180 && ls < 360;

export function marsDateLabel(d: MarsDate, soy?: number, language: Language = "zh-CN"): string {
  const suffix = soy ? fill(textOf(language, SOLAR_MARS_TIME_TEXT.solSuffix, "solarSystemWorkspace", "solSuffix"), { n: soy }) : "";
  return `MY${d.my} · Ls ${d.ls.toFixed(1)}°${suffix}`;
}
