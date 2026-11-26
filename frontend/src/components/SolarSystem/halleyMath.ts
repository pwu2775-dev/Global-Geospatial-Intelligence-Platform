/** 哈雷彗星：回归年表、流星雨日期（地球离哈雷轨道最近的两天）与彗尾示意。纯函数。 */

import { earthHelioIcrf } from "./helioCoords";
import { elementOrbitAu, type OrbitElements, type Vec3 } from "./solarKepler";

export const HALLEY_ID = 1000001;
/** JPL 公布的回归时刻（含行星摄动；二体传播会差几个月）。 */
export const HALLEY_EVENTS = {
  lastPerihelion: Date.UTC(1986, 1, 9, 11),
  aphelion: Date.UTC(2023, 11, 9),
  nextPerihelion: Date.UTC(2061, 6, 28, 7),
};

/** 回归年表：年份与说明按 SOLAR_BELTS_TEXT 的 apparitionYear* / apparitionNote* 键查译名。 */
export const APPARITIONS: { yearKey: string; noteKey: string; ms?: number }[] = [
  { yearKey: "apparitionYearBce240", noteKey: "apparitionNoteBce240" },
  { yearKey: "apparitionYear1066", noteKey: "apparitionNote1066" },
  { yearKey: "apparitionYear1682", noteKey: "apparitionNote1682" },
  { yearKey: "apparitionYear1758", noteKey: "apparitionNote1758" },
  { yearKey: "apparitionYear1910", noteKey: "apparitionNote1910" },
  { yearKey: "apparitionYear1986", noteKey: "apparitionNote1986", ms: Date.UTC(1986, 2, 14) },
  { yearKey: "apparitionYear2023", noteKey: "apparitionNote2023", ms: Date.UTC(2023, 11, 9) },
  { yearKey: "apparitionYear2061", noteKey: "apparitionNote2061" },
];

/**
 * 地球离哈雷轨道最近的日子（流星雨极大的几何依据）：逐日算地球位置到轨道折线的最近距离，取两个局部最小。
 * 返回按月份排序的 [{ ms, au }]。
 */
export function meteorDates(el: OrbitElements, year: number): { ms: number; au: number }[] {
  const orbit = elementOrbitAu(el, 4096, 40);
  const t0 = Date.UTC(year, 0, 1), days = 366;
  const d: number[] = [];
  for (let k = 0; k < days; k++) {
    const e = earthHelioIcrf(t0 + k * 86_400_000);
    let best = Infinity;
    for (const p of orbit) { const v = (p[0] - e[0]) ** 2 + (p[1] - e[1]) ** 2 + (p[2] - e[2]) ** 2; if (v < best) best = v; }
    d.push(Math.sqrt(best));
  }
  const minima: { ms: number; au: number }[] = [];
  for (let k = 0; k < days; k++) {
    const a = d[(k + days - 1) % days], b = d[k], c = d[(k + 1) % days];
    if (b < a && b <= c) minima.push({ ms: t0 + k * 86_400_000, au: b });
  }
  return minima.sort((x, y) => x.au - y.au).slice(0, 2).sort((x, y) => x.ms - y.ms);
}

/** 彗尾示意：背向太阳，长度随日心距缩短（4 AU 外基本没有尾）。单位 AU。 */
export function tailVector(pos: Vec3): Vec3 | null {
  const r = Math.hypot(...pos);
  if (r > 4 || r === 0) return null;
  const len = Math.min(0.5, 0.18 / (r * r));
  return [(pos[0] / r) * len, (pos[1] / r) * len, (pos[2] / r) * len];
}
