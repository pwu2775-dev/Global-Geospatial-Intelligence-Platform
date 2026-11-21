/** 小行星带 / 柯伊伯带 / 奥尔特云的纯函数：解码、二体批量传播、共振位置、分类、奥尔特云示意点、尺度标尺。 */

import { solveElliptic } from "./solarKepler";

const RAD = Math.PI / 180;
const GAUSS_K = 0.01720209895;
const OBL = 23.4392911 * RAD;
const CO = Math.cos(OBL), SO = Math.sin(OBL);
export const A_JUPITER = 5.2026;
export const A_NEPTUNE = 30.07;

/** base64 Float32（行优先）→ Float32Array。 */
export function decodeF32(b64: string): Float32Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
  return new Float32Array(bytes.buffer);
}

/**
 * 批量二体传播：rows 每行至少 [a, e, i, Ω, ω, M(度), 历元 JD]（日心黄道 J2000），stride 为每行列数。
 * 结果写入 out（AU，ICRF 赤道系），长度 3·n。
 */
export function propagate(rows: Float32Array, stride: number, jd: number, out: Float64Array): void {
  const n = Math.floor(rows.length / stride);
  for (let k = 0; k < n; k++) {
    const o = k * stride;
    const a = rows[o], e = rows[o + 1], inc = rows[o + 2] * RAD, om = rows[o + 3] * RAD, w = rows[o + 4] * RAD;
    const M = rows[o + 5] * RAD + (GAUSS_K / Math.pow(a, 1.5)) * (jd - rows[o + 6]);
    const E = solveElliptic(M, e);
    const xo = a * (Math.cos(E) - e), yo = a * Math.sqrt(1 - e * e) * Math.sin(E);
    const cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(om), sO = Math.sin(om), ci = Math.cos(inc), si = Math.sin(inc);
    const x1 = cw * xo - sw * yo, y1 = sw * xo + cw * yo;
    const xe = cO * x1 - sO * ci * y1, ye = sO * x1 + cO * ci * y1, ze = si * y1;
    out[3 * k] = xe; out[3 * k + 1] = CO * ye - SO * ze; out[3 * k + 2] = SO * ye + CO * ze;
  }
}

/** 与木星的平运动共振 p:q（小行星绕 p 圈、木星绕 q 圈）所在半长轴。 */
export const jupiterResonance = (p: number, q: number) => A_JUPITER * Math.pow(q / p, 2 / 3);
/** 与海王星的共振 p:q（海王星绕 p 圈、TNO 绕 q 圈）所在半长轴。 */
export const neptuneResonance = (p: number, q: number) => A_NEPTUNE * Math.pow(p / q, 2 / 3);

export const KIRKWOOD: { label: string; a: number }[] = [
  [4, 1], [3, 1], [5, 2], [7, 3], [2, 1], [3, 2], [1, 1],
].map(([p, q]) => ({ label: `${p}:${q}`, a: jupiterResonance(p, q) }));
export const NEPTUNE_RES: { label: string; a: number }[] = [
  [4, 3], [3, 2], [5, 3], [7, 4], [2, 1], [5, 2],
].map(([p, q]) => ({ label: `${p}:${q}`, a: neptuneResonance(p, q) }));

export const ASTEROID_CLASSES = [
  { label: "近地（q < 1.3 AU）", color: "#f87171" },
  { label: "匈牙利族", color: "#f0abfc" },
  { label: "主带内区", color: "#cbd5e1" },
  { label: "主带中区", color: "#a8a29e" },
  { label: "主带外区", color: "#d6b98c" },
  { label: "希尔达群（3:2）", color: "#60a5fa" },
  { label: "木星特洛伊（1:1）", color: "#4ade80" },
  { label: "其他", color: "#64748b" },
];
export function asteroidClass(a: number, e: number): number {
  if (a * (1 - e) < 1.3) return 0;
  if (a >= 1.78 && a < 2.0) return 1;
  if (a >= 2.0 && a < 2.5) return 2;
  if (a >= 2.5 && a < 2.82) return 3;
  if (a >= 2.82 && a < 3.4) return 4;
  if (a >= 3.7 && a < 4.2) return 5;
  if (a >= 5.05 && a < 5.35) return 6;
  return 7;
}
export const TNO_COLORS = ["#f59e0b", "#fb7185", "#38bdf8", "#a78bfa", "#34d399", "#64748b"];

/** 确定性伪随机（mulberry32）。 */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export const OORT = { innerMin: 2_000, innerMax: 20_000, outerMax: 100_000, sunHill: 200_000, proxima: 268_770 };

/**
 * 奥尔特云示意点（AU，ICRF）：内云（希尔斯云）半径对数均匀、偏向黄道的厚盘（黄纬按 |sin β| 压缩）；外云各向同性球壳。
 * 返回 [x,y,z,...] 与每点是否属于内云。
 */
export function oortPoints(nInner: number, nOuter: number, seed = 7): { xyz: Float64Array; inner: Uint8Array } {
  const r = rng(seed), n = nInner + nOuter;
  const xyz = new Float64Array(3 * n), inner = new Uint8Array(n);
  for (let k = 0; k < n; k++) {
    const isIn = k < nInner;
    const [lo, hi] = isIn ? [OORT.innerMin, OORT.innerMax] : [OORT.innerMax, OORT.outerMax];
    const rad = lo * Math.pow(hi / lo, r());
    const lon = 2 * Math.PI * r();
    let sb = 2 * r() - 1;                      // 球面均匀：sin β 均匀
    if (isIn) sb *= 0.45;                      // 内云压扁成厚盘
    const cb = Math.sqrt(1 - sb * sb);
    const xe = rad * cb * Math.cos(lon), ye = rad * cb * Math.sin(lon), ze = rad * sb;
    xyz[3 * k] = xe; xyz[3 * k + 1] = CO * ye - SO * ze; xyz[3 * k + 2] = SO * ye + CO * ze;
    inner[k] = isIn ? 1 : 0;
  }
  return { xyz, inner };
}

/** 尺度标尺上的标记（AU）。voyagerAu 为场景实时值。 */
export function scaleMarks(voyagerAu: number | null): { label: string; au: number; kind: "planet" | "belt" | "craft" | "oort" | "star" }[] {
  return [
    { label: "地球", au: 1, kind: "planet" as const },
    { label: "木星", au: 5.2, kind: "planet" as const },
    { label: "海王星", au: 30.1, kind: "planet" as const },
    { label: "柯伊伯带 30–50", au: 42, kind: "belt" as const },
    { label: "日球层顶 ≈ 120", au: 121.6, kind: "belt" as const },
    ...(voyagerAu ? [{ label: `旅行者 1 号 ${voyagerAu.toFixed(1)}`, au: voyagerAu, kind: "craft" as const }] : []),
    { label: "赛德娜远日点 ≈ 940", au: 937, kind: "belt" as const },
    { label: "内奥尔特云 2,000", au: OORT.innerMin, kind: "oort" as const },
    { label: "外奥尔特云 20,000", au: OORT.innerMax, kind: "oort" as const },
    { label: "外缘 ≈ 100,000", au: OORT.outerMax, kind: "oort" as const },
    { label: "太阳希尔球 ≈ 1 pc", au: OORT.sunHill, kind: "oort" as const },
    { label: "比邻星 268,770", au: OORT.proxima, kind: "star" as const },
  ];
}

export const AU_KM = 149_597_870.7;
export const LIGHT_YEAR_AU = 63_241.077;
/** 光行时（文字）。 */
export function lightTime(au: number): string {
  const s = (au * AU_KM) / 299_792.458;
  if (s < 3600) return `${(s / 60).toFixed(1)} 光分`;
  if (s < 86400 * 2) return `${(s / 3600).toFixed(1)} 光时`;
  if (au < LIGHT_YEAR_AU * 0.1) return `${(s / 86400).toFixed(0)} 光日`;
  return `${(au / LIGHT_YEAR_AU).toFixed(2)} 光年`;
}
/** 按旅行者 1 号的速度（约 3.57 AU/年）从当前位置飞到 au 还要多少年。 */
export const VOYAGER1_AU_PER_YEAR = 3.57;
export const voyagerYears = (from: number, to: number) => Math.max(0, (to - from) / VOYAGER1_AU_PER_YEAR);

/** 直方图分箱。 */
export function histogram(values: number[], lo: number, hi: number, bins: number): number[] {
  const out = new Array(bins).fill(0);
  for (const v of values) { if (v < lo || v >= hi) continue; out[Math.floor(((v - lo) / (hi - lo)) * bins)]++; }
  return out;
}
