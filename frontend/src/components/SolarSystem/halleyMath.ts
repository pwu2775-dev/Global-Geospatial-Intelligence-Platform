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

export const APPARITIONS: { year: string; note: string; ms?: number }[] = [
  { year: "前 240", note: "《史记·秦始皇本纪》载「彗星先出东方」，公认最早的确切记录" },
  { year: "1066", note: "诺曼征服英格兰，被绣进贝叶挂毯" },
  { year: "1682", note: "哈雷观测，后推断 1531、1607、1682 是同一颗彗星" },
  { year: "1758–59", note: "哈雷身后，按其预言回归（克莱罗算入木星、土星摄动，近日点预报误差约一个月）" },
  { year: "1910", note: "地球穿过彗尾，引发「毒气」恐慌；首次被拍照" },
  { year: "1986", note: "「哈雷舰队」：乔托号距彗核 596 km，维加 1/2、彗星号、先驱号、ICE 同期观测", ms: Date.UTC(1986, 2, 14) },
  { year: "2023", note: "12 月 9 日过远日点（35 AU），开始返回", ms: Date.UTC(2023, 11, 9) },
  { year: "2061", note: "下次近日点 7 月 28 日，比 1986 年更利于北半球观测（超出本工作区 1950–2050 时间轴）" },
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
