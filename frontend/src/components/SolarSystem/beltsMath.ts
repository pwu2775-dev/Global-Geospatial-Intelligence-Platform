/** 小行星带 / 柯伊伯带 / 奥尔特云的纯函数：解码、二体批量传播、共振位置、分类、奥尔特云示意点、尺度标尺。 */

import { solveElliptic } from "./solarKepler";
import { fill, textOf } from "../../i18n/catalog";
import type { Language } from "../../i18n/types";
import { SOLAR_BELTS_TEXT } from "../../i18n/catalogs/solarSystemWorkspaceUi";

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

/** 主带内→外由浅变暗：对应 S 型（硅酸盐、反照率高）到 C 型（碳质、暗）的成分梯度。label 走 SOLAR_BELTS_TEXT 的 class* 键。 */
export const ASTEROID_CLASSES = [
  { key: "classNearEarth", color: "#fb7185" },
  { key: "classHungaria", color: "#e9d5ff" },
  { key: "classInnerBelt", color: "#e8d9bf" },
  { key: "classMiddleBelt", color: "#c9ad86" },
  { key: "classOuterBelt", color: "#9c8468" },
  { key: "classHilda", color: "#93b4e0" },
  { key: "classTrojan", color: "#86d3a4" },
  { key: "classOther", color: "#7c8798" },
] as const;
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
export const TNO_COLORS = ["#f2b56b", "#f29bab", "#9cc9ef", "#b9a7f0", "#7fd8b4", "#7c8798"];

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

/** 尺度标尺上的标记（AU）。voyagerAu 为场景实时值；label 按 SOLAR_BELTS_TEXT 的 mark* 键查译名。 */
export function scaleMarks(voyagerAu: number | null, language: Language = "zh-CN"): { label: string; au: number; kind: "planet" | "belt" | "craft" | "oort" | "star" }[] {
  const t = (id: string, values?: Record<string, string | number>) => {
    const raw = textOf(language, SOLAR_BELTS_TEXT[id], "solarSystemWorkspace", id);
    return values ? fill(raw, values) : raw;
  };
  return [
    { label: t("markEarth"), au: 1, kind: "planet" as const },
    { label: t("markJupiter"), au: 5.2, kind: "planet" as const },
    { label: t("markNeptune"), au: 30.1, kind: "planet" as const },
    { label: t("markKuiper"), au: 42, kind: "belt" as const },
    { label: t("markHeliopause"), au: 121.6, kind: "belt" as const },
    ...(voyagerAu ? [{ label: t("markVoyager1", { au: voyagerAu.toFixed(1) }), au: voyagerAu, kind: "craft" as const }] : []),
    { label: t("markSedna"), au: 937, kind: "belt" as const },
    { label: t("markOortInner"), au: OORT.innerMin, kind: "oort" as const },
    { label: t("markOortOuter"), au: OORT.innerMax, kind: "oort" as const },
    { label: t("markOortEdge"), au: OORT.outerMax, kind: "oort" as const },
    { label: t("markSunHill"), au: OORT.sunHill, kind: "oort" as const },
    { label: t("markProxima"), au: OORT.proxima, kind: "star" as const },
  ];
}

export const AU_KM = 149_597_870.7;
export const LIGHT_YEAR_AU = 63_241.077;
/** 光行时（文字），单位随语言。 */
export function lightTime(au: number, language: Language = "zh-CN"): string {
  const s = (au * AU_KM) / 299_792.458;
  const t = (id: string, v: string) => fill(textOf(language, SOLAR_BELTS_TEXT[id], "solarSystemWorkspace", id), { v });
  if (s < 3600) return t("lightMinutes", (s / 60).toFixed(1));
  if (s < 86400 * 2) return t("lightHours", (s / 3600).toFixed(1));
  if (au < LIGHT_YEAR_AU * 0.1) return t("lightDays", (s / 86400).toFixed(0));
  return t("lightYears", (au / LIGHT_YEAR_AU).toFixed(2));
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

/** 接口列布局：小行星 [a,e,i,Ω,ω,M,历元,H]；TNO 再加分类列。 */
export const AST_STRIDE = 8;
export const TNO_STRIDE = 9;
export const TNO_CLS_COL = 8;
export const H_COL = 7;

/**
 * 把 ICRF 位置（AU）投到黄道面上撒进 N×N 网格（范围 ±R AU），再做三遍盒式模糊（近似高斯）。
 * 返回归一化到 [0,1] 的密度（按 98% 分位截顶，避免谷神星附近单格过亮）。
 */
export function splatDensity(xyz: Float64Array, R: number, N: number, blur = 2): Float32Array {
  const g = new Float32Array(N * N);
  const n = xyz.length / 3, k = N / (2 * R);
  for (let p = 0; p < n; p++) {
    const x = xyz[3 * p], y = CO * xyz[3 * p + 1] + SO * xyz[3 * p + 2];
    const i = Math.floor((x + R) * k), j = Math.floor((y + R) * k);
    if (i >= 0 && i < N && j >= 0 && j < N) g[j * N + i] += 1;
  }
  const tmp = new Float32Array(N * N);
  for (let pass = 0; pass < 3; pass++) { boxBlur(g, tmp, N, blur, true); boxBlur(tmp, g, N, blur, false); }
  const nz = Array.from(g).filter((v) => v > 0).sort((a, b) => a - b);
  const cap = nz.length ? nz[Math.floor(nz.length * 0.98)] : 1;
  for (let q = 0; q < g.length; q++) g[q] = Math.min(1, g[q] / cap);
  return g;
}

function boxBlur(src: Float32Array, dst: Float32Array, N: number, r: number, horizontal: boolean) {
  const w = 2 * r + 1;
  for (let a = 0; a < N; a++) {
    let acc = 0;
    const at = (b: number) => { const c = Math.min(N - 1, Math.max(0, b)); return horizontal ? src[a * N + c] : src[c * N + a]; };
    for (let b = -r; b <= r; b++) acc += at(b);
    for (let b = 0; b < N; b++) {
      if (horizontal) dst[a * N + b] = acc / w; else dst[b * N + a] = acc / w;
      acc += at(b + r + 1) - at(b - r);
    }
  }
}

/**
 * 批量开普勒传播器（OPT-003）：每个天体的轨道基向量 P、Q（已转到 ICRF）、b、n、M₀ 只算一次；
 * 每次传播只解开普勒方程（以上一次的偏近点角为初值做牛顿迭代，时间连续推进时 2–3 步收敛），
 * 省掉每天体每次 6 个三角函数与一次 pow。结果与 propagate 一致（单测对照）。
 */
export class KeplerBatch {
  readonly n: number;
  private P: Float64Array; private Q: Float64Array;
  private a: Float64Array; private e: Float64Array; private b: Float64Array;
  private nn: Float64Array; private M0: Float64Array; private ep: Float64Array; private E: Float64Array;
  constructor(rows: Float32Array, stride: number) {
    const n = (this.n = Math.floor(rows.length / stride));
    this.P = new Float64Array(3 * n); this.Q = new Float64Array(3 * n);
    this.a = new Float64Array(n); this.e = new Float64Array(n); this.b = new Float64Array(n);
    this.nn = new Float64Array(n); this.M0 = new Float64Array(n); this.ep = new Float64Array(n); this.E = new Float64Array(n).fill(NaN);
    for (let k = 0; k < n; k++) {
      const o = k * stride;
      const a = rows[o], e = rows[o + 1], inc = rows[o + 2] * RAD, om = rows[o + 3] * RAD, w = rows[o + 4] * RAD;
      const cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(om), sO = Math.sin(om), ci = Math.cos(inc), si = Math.sin(inc);
      // 黄道系 P = R(Ω)R(i)R(ω)·x̂，Q = …·ŷ，再转赤道
      const px = cO * cw - sO * ci * sw, py = sO * cw + cO * ci * sw, pz = si * sw;
      const qx = -cO * sw - sO * ci * cw, qy = -sO * sw + cO * ci * cw, qz = si * cw;
      this.P[3 * k] = px; this.P[3 * k + 1] = CO * py - SO * pz; this.P[3 * k + 2] = SO * py + CO * pz;
      this.Q[3 * k] = qx; this.Q[3 * k + 1] = CO * qy - SO * qz; this.Q[3 * k + 2] = SO * qy + CO * qz;
      this.a[k] = a; this.e[k] = e; this.b[k] = a * Math.sqrt(1 - e * e);
      this.nn[k] = GAUSS_K / Math.pow(a, 1.5); this.M0[k] = rows[o + 5] * RAD; this.ep[k] = rows[o + 6];
    }
  }
  propagate(jd: number, out: Float64Array): void {
    const TWO_PI = 2 * Math.PI;
    for (let k = 0; k < this.n; k++) {
      const e = this.e[k];
      let M = (this.M0[k] + this.nn[k] * (jd - this.ep[k])) % TWO_PI;
      if (M < 0) M += TWO_PI;
      let E = this.E[k];
      // 热启动：上一次的 E 与本次 M 对应的 E 相差不大时直接用；否则（首次或大跳）用常规初值
      if (!(Math.abs(E - e * Math.sin(E) - M) < 0.5)) E = e < 0.8 ? M : Math.PI;
      for (let it = 0; it < 12; it++) {
        const f = E - e * Math.sin(E) - M, d = f / (1 - e * Math.cos(E));
        E -= d;
        if (Math.abs(d) < 1e-10) break;
      }
      this.E[k] = E;
      const x = this.a[k] * (Math.cos(E) - e), y = this.b[k] * Math.sin(E), i3 = 3 * k;
      out[i3] = x * this.P[i3] + y * this.Q[i3];
      out[i3 + 1] = x * this.P[i3 + 1] + y * this.Q[i3 + 1];
      out[i3 + 2] = x * this.P[i3 + 2] + y * this.Q[i3 + 2];
    }
  }
}
