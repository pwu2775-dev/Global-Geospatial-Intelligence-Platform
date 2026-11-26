/** 月球 / 火星重力场叠加层：数据解码、发散色标（负蓝、零白、正红）、画布渲染、最近地名。 */

import { sampleGrid } from "./solarMarsDust";
import type { FeatureName } from "./solarSurfaceOverlay";
import { textOf } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6C_SOLAR_DATA } from "../../i18n/catalogs/p6cSolarData";

export type GravityKind = "freeair" | "geoid";
export const GRAVITY_KINDS: { id: GravityKind; label: string; unit: string; hint: string }[] = [
  {
    id: "freeair", unit: "mGal",
    get label() { return textOf(currentLanguage(), P6C_SOLAR_DATA.gravityFreeAir, "p6cSolarData", "gravityFreeAir"); },
    get hint() { return textOf(currentLanguage(), P6C_SOLAR_DATA.gravityFreeAirHint, "p6cSolarData", "gravityFreeAirHint"); },
  },
  {
    id: "geoid", unit: "m",
    get label() { return textOf(currentLanguage(), P6C_SOLAR_DATA.gravityGeoid, "p6cSolarData", "gravityGeoid"); },
    get hint() { return textOf(currentLanguage(), P6C_SOLAR_DATA.gravityGeoidHint, "p6cSolarData", "gravityGeoidHint"); },
  },
];

export interface GravityPeak { lat: number; lon: number; value: number }
export interface GravityGridRaw {
  body: "moon" | "mars"; kind: GravityKind; unit: string; model: string; nmax: number; resolution_km: number; reference_radius_km: number;
  nx: number; ny: number; lon0: number; lat0: number; dlon: number; dlat: number; scale: number; data: string;
  min: number; max: number; mean: number; rms: number; p02: number; p98: number;
  highs: GravityPeak[]; lows: GravityPeak[]; citation: string; note: string;
}
export interface GravityGrid extends Omit<GravityGridRaw, "data"> { values: Float32Array }

export function decodeGravity(raw: GravityGridRaw): GravityGrid {
  const bin = atob(raw.data);
  const values = new Float32Array(raw.nx * raw.ny);
  for (let i = 0; i < values.length; i++) {
    let v = bin.charCodeAt(i * 2) | (bin.charCodeAt(i * 2 + 1) << 8);
    if (v & 0x8000) v -= 0x10000;                        // int16 小端
    values[i] = v / raw.scale;
  }
  const { data: _omit, ...rest } = raw;
  void _omit;
  return { ...rest, values };
}

/** 对称色标范围：取 2% 与 98% 分位绝对值的较大者（极端点不把全图压淡）。 */
export const symmetricRange = (g: Pick<GravityGrid, "p02" | "p98">) => Math.max(Math.abs(g.p02), Math.abs(g.p98), 1e-6);

const NEG: [number, number, number] = [37, 99, 235], MID: [number, number, number] = [248, 250, 252], POS: [number, number, number] = [220, 38, 38];
/** t ∈ [−1, 1] → RGBA；接近 0 处透明度降低，让底图地貌透出来。 */
export function divergingColor(t: number): [number, number, number, number] {
  const x = Math.max(-1, Math.min(1, t));
  const end = x < 0 ? NEG : POS, f = Math.abs(x);
  const rgb = [0, 1, 2].map((k) => Math.round(MID[k] + (end[k] - MID[k]) * f)) as [number, number, number];
  return [rgb[0], rgb[1], rgb[2], 0.25 + 0.75 * Math.min(1, f * 1.4)];
}
export const legendGradient = () => `linear-gradient(90deg, ${[-1, -0.5, 0, 0.5, 1].map((t) => { const [r, g, b] = divergingColor(t); return `rgb(${r},${g},${b})`; }).join(",")})`;

/** 网格为南→北（lat0 = −90，dlat = +1）；画布第 0 行是北。 */
export function renderGravityCanvas(g: GravityGrid, width = 720, height = 360, canvas?: HTMLCanvasElement): HTMLCanvasElement {
  const c = canvas ?? document.createElement("canvas");
  c.width = width; c.height = height;
  const ctx = c.getContext("2d");
  if (!ctx) return c;
  const img = ctx.createImageData(width, height), d = img.data;
  const R = symmetricRange(g);
  for (let y = 0; y < height; y++) {
    const lat = 90 - ((y + 0.5) / height) * 180;
    for (let x = 0; x < width; x++) {
      const lon = -180 + ((x + 0.5) / width) * 360;
      const [r, gg, b, a] = divergingColor(sampleGrid(g.values, g, lat, lon) / R);
      const o = (y * width + x) * 4;
      d[o] = r; d[o + 1] = gg; d[o + 2] = b; d[o + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export const sampleGravity = (g: GravityGrid, lat: number, lon: number) => sampleGrid(g.values, g, lat, lon);

/**
 * 最能代表该点的命名地物：点落在某地物范围内时取相对半径最近的那个（否则火山顶会被标成旁边的断崖或小坑）；
 * 都不在范围内时取最近的（不让远处的巨型月海因为半径大而胜出）。返回地物与距离（km，大圆）。
 */
export function nearestFeature(names: FeatureName[], lat: number, lon: number, radiusKm: number): { feature: FeatureName; km: number } | null {
  let best: FeatureName | null = null, bestScore = Infinity, bestKm = 0;
  const p = Math.PI / 180;
  for (const f of names) {
    const c = Math.sin(lat * p) * Math.sin(f.lat * p) + Math.cos(lat * p) * Math.cos(f.lat * p) * Math.cos((lon - f.lon) * p);
    const km = Math.acos(Math.max(-1, Math.min(1, c))) * radiusKm;
    // 点在地物范围内：按相对半径打分（< 1）；在范围外：一律排在「范围内」之后，按实际距离比较
    const r = Math.max(30, (f.diameterKm || 0) / 2);
    const score = km <= r ? km / r : 1 + km / 30;
    if (score < bestScore) { bestScore = score; best = f; bestKm = km; }
  }
  return best ? { feature: best, km: Math.round(bestKm) } : null;
}
