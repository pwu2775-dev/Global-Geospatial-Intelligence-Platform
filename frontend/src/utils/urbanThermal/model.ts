/**
 * 城市热环境模型（温度 + 热力环流）。公式与系数见 docs/urban-thermal-analysis-design.md §五，
 * 系数集中在 coefficients.ts（经验取值，未校准）。
 *
 * 纯函数：无 DOM / 网络 / 随机数依赖，输入不被修改。
 * 约定：行优先、row 0 = 最北；u = 东、v = 北。
 */

import {
  ALBEDO_REF, ANTHRO, CIRC, CORRIDOR_VENT, ET_RH, KAPPA, NIGHT_SLOPE, SURFACE, SW_MAX, TERRAIN,
  UHI_HIGH, UHI_LOW, VENT_CLOUD, VENT_U, WATER_K, type LandKey,
} from "./coefficients";
import {
  CLASS_KEYS, HOURS, emptyResult,
  type ScenarioParams, type ThermalInputs, type ThermalResult,
} from "./types";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const D2R = Math.PI / 180;
const LAND: LandKey[] = ["impervious", "tree", "grass_crop", "bare"];

/** 一阶滞后，先预热一遍再取第二遍，保证日周期闭合 */
function lag(series: number[], tau: number): number[] {
  const k = 1 - Math.exp(-1 / tau);
  let prev = series[0];
  const out = new Array<number>(HOURS).fill(0);
  for (let pass = 0; pass < 2; pass++) {
    for (let h = 0; h < HOURS; h++) {
      prev = prev + (series[h] - prev) * k;
      if (pass === 1) out[h] = prev;
    }
  }
  return out;
}

/** [1 2 1]/4 可分离平滑，边缘复制 */
function smooth3(src: Float64Array, cols: number, rows: number, tmp: Float64Array, out: Float64Array) {
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const l = src[r * cols + Math.max(c - 1, 0)];
      const m = src[r * cols + c];
      const rr = src[r * cols + Math.min(c + 1, cols - 1)];
      tmp[r * cols + c] = (l + 2 * m + rr) / 4;
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = tmp[Math.max(r - 1, 0) * cols + c];
      const m = tmp[r * cols + c];
      const b = tmp[Math.min(r + 1, rows - 1) * cols + c];
      out[r * cols + c] = (a + 2 * m + b) / 4;
    }
  }
}

/** 东向导数（每格），边缘单侧 */
function dEast(f: ArrayLike<number>, cols: number, r: number, c: number): number {
  const c0 = Math.max(c - 1, 0), c1 = Math.min(c + 1, cols - 1);
  return (f[r * cols + c1] - f[r * cols + c0]) / (c1 - c0 || 1);
}
/** 北向导数（每格）：row 0 = 北，故为 (T[r−1] − T[r+1])，边缘单侧 */
function dNorth(f: ArrayLike<number>, cols: number, rows: number, r: number, c: number): number {
  const rn = Math.max(r - 1, 0), rs = Math.min(r + 1, rows - 1);
  return (f[rn * cols + c] - f[rs * cols + c]) / (rs - rn || 1);
}

/** 减去掩膜内均值（掩膜内格数为 0 时不改动，避免 NaN）；掩膜外格同样减去，仅供上下文 */
function demean(a: Float64Array, inM: number[]): void {
  if (!inM.length) return;
  let s = 0;
  for (let k = 0; k < inM.length; k++) s += a[inM[k]];
  const m = s / inM.length;
  for (let i = 0; i < a.length; i++) a[i] -= m;
}

export function computeThermal(inputs: ThermalInputs, scenario: ScenarioParams): ThermalResult {
  const res = emptyResult(inputs);
  const { cols, rows, cell_m } = inputs.grid;
  const N = cols * rows;
  const F = inputs.factors;
  const M = inputs.meteo;
  const cellKm = cell_m / 1000;

  // ---- 选区掩膜：仅域统计使用；物理场（梯度、辐合）仍在整个 bbox 上计算 ----
  const inM: number[] = [];
  for (let i = 0; i < N; i++) if (!inputs.mask || inputs.mask[i]) inM.push(i);
  const nM = inM.length;

  // ---- 情景应用（拷贝，不改输入）----
  const fr: Record<LandKey, Float64Array> = {
    impervious: Float64Array.from(F.impervious),
    tree: Float64Array.from(F.tree),
    grass_crop: Float64Array.from(F.grass_crop),
    bare: Float64Array.from(F.bare),
  };
  const wSea = Float64Array.from(F.water_sea);
  const wLake = Float64Array.from(F.water_lake);
  const wRiver = Float64Array.from(F.water_river);

  if (scenario.water_mult !== 1) {
    for (let i = 0; i < N; i++) {
      const w0 = wSea[i] + wLake[i] + wRiver[i];
      if (w0 <= 0) continue;
      const k = Math.min(scenario.water_mult, 1 / w0);
      wSea[i] *= k; wLake[i] *= k; wRiver[i] *= k;
      const land0 = fr.impervious[i] + fr.tree[i] + fr.grass_crop[i] + fr.bare[i];
      if (land0 > 0) {
        const sc = Math.max(0, 1 - w0 * k) / land0;
        for (const key of LAND) fr[key][i] *= sc;
      }
    }
  }
  const g = clamp(scenario.green_delta, -1, 1);
  if (g !== 0) {
    for (let i = 0; i < N; i++) {
      if (g > 0) {
        const mv = fr.impervious[i] * g;
        fr.impervious[i] -= mv; fr.tree[i] += mv;
      } else {
        const mv = fr.tree[i] * -g;
        fr.tree[i] -= mv; fr.impervious[i] += mv;
      }
    }
  }
  const aOf = (k: LandKey) =>
    k === "impervious"
      ? SURFACE.impervious.a * (1 - scenario.albedo_delta / ALBEDO_REF)
      : SURFACE[k].a;

  // ---- 逐小时强迫 ----
  const ta = M.temperature_2m.slice(0, HOURS);
  const s = new Array<number>(HOURS), nn = new Array<number>(HOURS), uAmb = new Array<number>(HOURS);
  const V = new Array<number>(HOURS), ET = new Array<number>(HOURS), pbl = new Array<number>(HOURS);
  for (let h = 0; h < HOURS; h++) {
    s[h] = clamp(M.shortwave[h] / SW_MAX, 0, 1);
    nn[h] = clamp(1 - NIGHT_SLOPE * s[h], 0, 1);
    uAmb[h] = M.wind_speed[h] * scenario.wind_mult;
    V[h] = Math.exp(-uAmb[h] / VENT_U) * (1 - VENT_CLOUD * M.cloud[h]);
    ET[h] = s[h] * (1 - ET_RH * M.humidity[h] / 100);
  }
  for (let h = 0; h < HOURS; h++) {
    pbl[h] = (s[(h + HOURS - 1) % HOURS] + s[h] + s[(h + 1) % HOURS]) / 3;
  }
  const sm: Record<LandKey, number[]> = {
    impervious: lag(s, SURFACE.impervious.tau),
    tree: lag(s, SURFACE.tree.tau),
    grass_crop: lag(s, SURFACE.grass_crop.tau),
    bare: lag(s, SURFACE.bare.tau),
  };
  const air24 = M.air_mean_24h, air72 = M.air_mean_72h;
  const twSea = (h: number) =>
    (M.sst && Number.isFinite(M.sst[h]) ? M.sst[h] : air72) + scenario.sst_delta;

  // 地形不随小时变化的量
  let zbar = 0;
  if (nM) { for (const i of inM) zbar += F.elev_m[i]; zbar /= nM; }
  const slopeE = new Float64Array(N), slopeN = new Float64Array(N);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      slopeE[r * cols + c] = dEast(F.elev_m, cols, r, c) / cell_m;
      slopeN[r * cols + c] = dNorth(F.elev_m, cols, rows, r, c) / cell_m;
    }
  }

  const surf = new Float64Array(N), wat = new Float64Array(N);
  const ant = new Float64Array(N), ter = new Float64Array(N);
  const anomF = new Float64Array(N), tmp = new Float64Array(N), sT = new Float64Array(N);
  const lu = new Float64Array(N), lv = new Float64Array(N);

  // 高/低硬化格按基线不透水比例分类
  const hi: number[] = [], lo: number[] = [];
  for (const i of inM) {
    if (F.impervious[i] > UHI_HIGH) hi.push(i);
    else if (F.impervious[i] < UHI_LOW) lo.push(i);
  }
  const wTot = new Float64Array(N);
  for (let i = 0; i < N; i++) wTot[i] = wSea[i] + wLake[i] + wRiver[i];
  const wArea = { sum: 0 };
  for (const i of inM) wArea.sum += wTot[i];
  const clsArea: Record<string, number> = {
    impervious: 0, tree: 0, grass_crop: 0, bare: 0, water: wArea.sum,
  };
  for (const k of LAND) for (const i of inM) clsArea[k] += fr[k][i];

  let hottest = { hour: 0, cell: 0, temp: -Infinity };
  let coolest = { hour: 0, cell: 0, temp: Infinity };
  const inMask = new Uint8Array(N);
  for (const i of inM) inMask[i] = 1;

  for (let h = 0; h < HOURS; h++) {
    const Rk: Record<LandKey, number> = {
      impervious: 0, tree: 0, grass_crop: 0, bare: 0,
    };
    for (const k of LAND) {
      const p = SURFACE[k];
      Rk[k] = aOf(k) * sm[k][h] - p.e * ET[h] - p.b * (1 - M.cloud[h]) * nn[h];
    }
    const tw = [twSea(h), air72, air24];
    const traf = 0.25 + Math.exp(-(((h - 8) / 2) ** 2)) + Math.exp(-(((h - 18) / 2) ** 2));
    const indp = 0.4 + 0.6 * smoothstep(7, 9, h) * (1 - smoothstep(17, 19, h));
    const hum = 0.3 + 0.7 * Math.max(0, Math.sin(Math.PI * (h - 6) / 18));

    for (let i = 0; i < N; i++) {
      let R = 0;
      for (const k of LAND) R += fr[k][i] * Rk[k];
      // 廊道格通风增益：V_i = V·(1 − CORRIDOR_VENT·corridor)，仅作用于 κ_eff 与人为热
      const Vi = V[h] * (1 - CORRIDOR_VENT * F.river_corridor[i]);
      surf[i] = KAPPA.k0 * (KAPPA.base + KAPPA.vent * Vi) * R;
      wat[i] = WATER_K.sea * wSea[i] * (tw[0] - ta[h])
        + WATER_K.lake * wLake[i] * (tw[1] - ta[h])
        + WATER_K.river * wRiver[i] * (tw[2] - ta[h]);
      ant[i] = scenario.anthro_mult * Vi * (ANTHRO.road * F.road_density[i] * traf
        + ANTHRO.industrial * F.industrial[i] * indp
        + ANTHRO.pop * F.pop_index[i] * hum);
      const z = F.elev_m[i];
      ter[i] = -TERRAIN.lapse * (z - zbar)
        - TERRAIN.coldPool * nn[h] * V[h] * clamp((zbar - z) / TERRAIN.poolScale, 0, 1);
    }
    demean(surf, inM); demean(wat, inM); demean(ant, inM); demean(ter, inM);

    const anomH = res.anom[h], tempH = res.temp[h];
    for (let i = 0; i < N; i++) {
      const a = surf[i] + wat[i] + ant[i] + ter[i];
      anomF[i] = a;
      anomH[i] = a;
      tempH[i] = ta[h] + a;
      res.contrib.surface[h][i] = surf[i];
      res.contrib.water[h][i] = wat[i];
      res.contrib.anthro[h][i] = ant[i];
      res.contrib.terrain[h][i] = ter[i];
      const tv = ta[h] + a;
      if (!inMask[i]) continue;
      if (tv > hottest.temp) hottest = { hour: h, cell: i, temp: tv };
      if (tv < coolest.temp) coolest = { hour: h, cell: i, temp: tv };
    }

    // ---- 环流 ----
    smooth3(anomF, cols, rows, tmp, sT);
    const dirRad = M.wind_dir[h] * D2R;
    const ambU = -uAmb[h] * Math.sin(dirRad);
    const ambV = -uAmb[h] * Math.cos(dirRad);
    const decay = Math.exp(-uAmb[h] / CIRC.windDecay);
    const pblGain = CIRC.thPblBase + CIRC.thPblGain * pbl[h];
    const slopeAmp = CIRC.slGain * (s[h] - CIRC.slNight * nn[h]) * decay;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        // 温度梯度风：指向暖侧
        const gx = dEast(sT, cols, r, c) / cellKm;
        const gy = dNorth(sT, cols, rows, r, c) / cellKm;
        const gm = Math.hypot(gx, gy);
        let u = 0, v = 0;
        if (gm > 0) {
          const sp = Math.min(CIRC.thGain * gm, CIRC.thMax) * pblGain * decay;
          u += (gx / gm) * sp; v += (gy / gm) * sp;
        }
        // 海/湖陆风
        const kind = Math.round(F.water_kind_nearest[i]);
        if (kind === 1 || kind === 2) {
          const twN = kind === 1 ? tw[0] : air72;
          const L = kind === 1 ? CIRC.sbLenSea : CIRC.sbLenLake;
          let vsb = clamp(CIRC.sbGain * (ta[h] - twN), CIRC.sbMin, CIRC.sbMax)
            * Math.exp(-F.dist_water_km[i] / L);
          const th = F.bearing_to_water_deg[i] * D2R;
          const nx = -Math.sin(th), ny = -Math.cos(th); // 向岸单位向量
          if (vsb > 0) {
            const e = ambU * nx + ambV * ny;
            if (e < 0) vsb *= clamp(1 + e / CIRC.sbSuppress, 0, 1);
          }
          u += vsb * nx; v += vsb * ny;
        }
        // 坡风
        const sl = Math.hypot(slopeE[i], slopeN[i]);
        if (sl > 0) {
          const vsl = slopeAmp * Math.min(sl / CIRC.slRef, 1);
          u += vsl * slopeE[i] / sl; v += vsl * slopeN[i] / sl;
        }
        lu[i] = u; lv[i] = v;
      }
    }
    // 辐合 / 上升气流
    const H = CIRC.hBase + CIRC.hGain * pbl[h];
    let spd = 0, maxUp = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        const div = (dEast(lu, cols, r, c) + dNorth(lv, cols, rows, r, c)) / cell_m;
        const w = -div * H * 100;
        res.updraft[h][i] = w;
        res.localU[h][i] = lu[i];
        res.localV[h][i] = lv[i];
        res.windU[h][i] = ambU + lu[i];
        res.windV[h][i] = ambV + lv[i];
        if (inMask[i]) {
          spd += Math.hypot(lu[i], lv[i]);
          if (w > maxUp) maxUp = w;
        }
      }
    }
    res.circulation.meanSpeed[h] = nM ? spd / nM : 0;
    res.circulation.maxUpdraft[h] = maxUp;

    // ---- 热岛与类均值 ----
    if (hi.length && lo.length) {
      let a = 0, b = 0;
      for (const i of hi) a += anomF[i];
      for (const i of lo) b += anomF[i];
      res.uhi[h] = a / hi.length - b / lo.length;
    }
    for (const key of CLASS_KEYS) {
      const area = clsArea[key];
      if (!(area > 1e-9)) { res.classMean[key][h] = null; continue; }
      let acc = 0;
      if (key === "water") for (const i of inM) acc += wTot[i] * anomF[i];
      else for (const i of inM) acc += fr[key][i] * anomF[i];
      res.classMean[key][h] = acc / area;
    }
  }

  // ---- 摘要 ----
  let uhiPeak: number | null = null, uhiPeakHour: number | null = null;
  for (let h = 0; h < HOURS; h++) {
    const u = res.uhi[h];
    if (u !== null && (uhiPeak === null || u > uhiPeak)) { uhiPeak = u; uhiPeakHour = h; }
  }
  let cph = 0;
  for (let h = 1; h < HOURS; h++) {
    if (res.circulation.meanSpeed[h] > res.circulation.meanSpeed[cph]) cph = h;
  }
  if (!nM) { hottest = { hour: 0, cell: 0, temp: 0 }; coolest = { hour: 0, cell: 0, temp: 0 }; }
  res.summary = {
    uhiPeak, uhiPeakHour, hottest, coolest,
    taRange: Math.max(...ta) - Math.min(...ta),
    circulationPeakHour: cph,
  };
  return res;
}
