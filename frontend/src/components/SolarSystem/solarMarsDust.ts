/**
 * 火星沙尘专题的数据层：接口调用、地图解码与采样、色标、数据源选择（观测重建 / 气候情景）。
 * 后端 /space/solar-system/mars/dust/*（LMD Montabone 重建图，CC BY-SA 3.0）。显示量是近可见光柱光学厚度 τ（归一到 610 Pa）。
 */
import apiClient from "../../api/client";
import { textOf } from "../../i18n/catalog";
import type { Language } from "../../i18n/types";
import { currentLanguage } from "../../i18n/store";
import { SOLAR_MARS_DUST_TEXT, SOLAR_MARS_TIME_TEXT } from "../../i18n/catalogs/solarSystemWorkspaceUi";
import { P6C_SOLAR_DATA } from "../../i18n/catalogs/p6cSolarData";
import { marsDate, soyFromLs, type MarsDate } from "./solarMarsTime";

export type Scenario = "clim" | "cold" | "warm";
export const SCENARIO_LABEL: Record<Scenario, string> = {
  get clim() { return textOf(currentLanguage(), SOLAR_MARS_DUST_TEXT.scenarioClim, "solarSystemWorkspace", "scenarioClim"); },
  get cold() { return textOf(currentLanguage(), P6C_SOLAR_DATA.marsDustCold, "p6cSolarData", "marsDustCold"); },
  get warm() { return textOf(currentLanguage(), P6C_SOLAR_DATA.marsDustWarm, "p6cSolarData", "marsDustWarm"); },
} as Record<Scenario, string>;
/** 选择：auto = 有观测重建的时间段用观测，否则用气候平均；其余强制某个情景。 */
export type DustSourceChoice = "auto" | Scenario;
export const SOURCE_CHOICES: Array<{ id: DustSourceChoice; label: string }> = [
  { id: "auto", get label() { return textOf(currentLanguage(), P6C_SOLAR_DATA.obsLabel, "p6cSolarData", "obsLabel"); } },
  { id: "cold", get label() { return textOf(currentLanguage(), P6C_SOLAR_DATA.marsDustColdScenario, "p6cSolarData", "marsDustColdScenario"); } },
  { id: "clim", get label() { return textOf(currentLanguage(), SOLAR_MARS_DUST_TEXT.scenarioClim, "solarSystemWorkspace", "scenarioClim"); } },
  { id: "warm", get label() { return textOf(currentLanguage(), P6C_SOLAR_DATA.marsDustWarmScenario, "p6cSolarData", "marsDustWarmScenario"); } },
];

export interface DustMeta {
  my_range: [number, number]; sols: number; vis_factor: number; cached: number[]; ls: number[];
  source: { name: string; url: string; license: string; citation: string[] };
  coverage_note: string; notes: string[]; updated: string;
}
export interface DustMapRaw {
  my?: number; scenario?: Scenario; soy: number; ls: number; nx: number; ny: number; lon0: number; lat0: number; dlon: number; dlat: number;
  scale: number; tau: string; rel: string | null; max_tau: number;
}
export interface DustMap {
  my: number | null; scenario: Scenario | null; soy: number; ls: number; nx: number; ny: number; lon0: number; lat0: number; dlon: number; dlat: number;
  tau: Float32Array; rel: Float32Array | null; maxTau: number;
}
export interface DustSeries {
  lat: number; lon: number; sols: number; ls: number[];
  scenarios: Record<Scenario, number[]>;
  years: Record<string, { tau: number[]; rel: number[] }>;
  source: DustMeta["source"];
}

const b64 = (s: string): Uint8Array => { const bin = atob(s); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; };

export function decodeDustMap(raw: DustMapRaw): DustMap {
  const t = b64(raw.tau), tau = new Float32Array(raw.nx * raw.ny);
  for (let i = 0; i < tau.length; i++) tau[i] = (t[i * 2] | (t[i * 2 + 1] << 8)) / raw.scale; // uint16 小端
  const rel = raw.rel ? Float32Array.from(b64(raw.rel), v => v / 255) : null;
  return { my: raw.my ?? null, scenario: raw.scenario ?? null, soy: raw.soy, ls: raw.ls, nx: raw.nx, ny: raw.ny, lon0: raw.lon0, lat0: raw.lat0, dlon: raw.dlon, dlat: raw.dlat, tau, rel, maxTau: raw.max_tau };
}

/** 规则经纬网上的双线性采样；经度循环，纬度夹在首末行之间（与后端 bilinear 一致）。 */
export function sampleGrid(grid: Float32Array, m: Pick<DustMap, "nx" | "ny" | "lon0" | "lat0" | "dlon" | "dlat">, lat: number, lon: number): number {
  const fx = ((((lon - m.lon0) % 360) + 360) % 360) / m.dlon;
  let i0 = Math.floor(fx); const tx = fx - i0;
  i0 %= m.nx; const i1 = (i0 + 1) % m.nx;
  const fy = Math.min(Math.max((lat - m.lat0) / m.dlat, 0), m.ny - 1);
  const j0 = Math.min(Math.floor(fy), m.ny - 2), ty = fy - j0;
  const at = (j: number, i: number) => grid[j * m.nx + i];
  const bot = at(j0, i0) * (1 - tx) + at(j0, i1) * tx, top = at(j0 + 1, i0) * (1 - tx) + at(j0 + 1, i1) * tx;
  return bot * (1 - ty) + top * ty;
}

// ───────────────────────── 色标 ─────────────────────────
/** τ → 颜色：清澈处透明，随浑浊度由沙色经橙、红到深紫。便于叠在 Viking 彩色底图上，且单调变暗（色弱也能读出强弱）。 */
export const DUST_STOPS: Array<{ tau: number; rgba: [number, number, number, number] }> = [
  { tau: 0.0, rgba: [242, 211, 152, 0] },
  { tau: 0.35, rgba: [242, 211, 152, 0.0] },
  { tau: 0.7, rgba: [240, 178, 92, 0.42] },
  { tau: 1.2, rgba: [233, 128, 46, 0.62] },
  { tau: 2.0, rgba: [214, 78, 31, 0.78] },
  { tau: 3.5, rgba: [158, 32, 46, 0.88] },
  { tau: 6.0, rgba: [84, 20, 92, 0.94] },
];
export const DUST_TAU_MAX = DUST_STOPS[DUST_STOPS.length - 1].tau;

export function dustColor(tau: number): [number, number, number, number] {
  const s = DUST_STOPS;
  if (!(tau > s[0].tau)) return [...s[0].rgba] as [number, number, number, number];
  if (tau >= DUST_TAU_MAX) return [...s[s.length - 1].rgba] as [number, number, number, number];
  let k = 1; while (s[k].tau < tau) k++;
  const a = s[k - 1], b = s[k], t = (tau - a.tau) / (b.tau - a.tau);
  return [0, 1, 2, 3].map(c => a.rgba[c] + (b.rgba[c] - a.rgba[c]) * t) as [number, number, number, number];
}

export const DUST_LEVELS: Array<{ max: number; key: string }> = [
  { max: 0.4, key: "levelClear" }, { max: 0.8, key: "levelBackground" }, { max: 1.5, key: "levelHazy" }, { max: 3, key: "levelRegional" }, { max: Infinity, key: "levelSevere" },
];
/** 浑浊度等级名，随语言（默认中文，测试按中文断言）。 */
export const dustLevel = (tau: number, language: Language = "zh-CN") => {
  const key = DUST_LEVELS.find(l => tau < l.max)!.key;
  return textOf(language, SOLAR_MARS_TIME_TEXT[key], "solarSystemWorkspace", key);
};

/** 把一张沙尘图画成等经纬（-180…180 × 90…-90）的 RGBA 画布；可靠度低的格点淡出。 */
export function renderDustCanvas(map: DustMap, width = 720, height = 360, canvas?: HTMLCanvasElement): HTMLCanvasElement {
  const c = canvas ?? document.createElement("canvas");
  c.width = width; c.height = height;
  const ctx = c.getContext("2d");
  if (!ctx) return c;
  const img = ctx.createImageData(width, height), d = img.data;
  for (let y = 0; y < height; y++) {
    const lat = 90 - ((y + 0.5) / height) * 180;
    for (let x = 0; x < width; x++) {
      const lon = -180 + ((x + 0.5) / width) * 360;
      const tau = sampleGrid(map.tau, map, lat, lon);
      const [r, g, b, a] = dustColor(tau);
      const fade = map.rel ? 0.35 + 0.65 * Math.min(1, Math.max(0, (sampleGrid(map.rel, map, lat, lon) - 0.25) / 0.5)) : 1;
      const o = (y * width + x) * 4;
      d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = Math.round(a * fade * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// ───────────────────────── 数据源选择 ─────────────────────────
export interface DustPick {
  kind: "obs" | "scenario";
  my: number | null; scenario: Scenario | null; soy: number; ls: number; date: MarsDate;
}
/** 由模拟时刻、Ls 表与用户选择决定取哪张图。观测重建只覆盖 MY24–MY36。 */
export function pickDustSource(ms: number, choice: DustSourceChoice, meta: Pick<DustMeta, "my_range" | "ls">): DustPick {
  const date = marsDate(ms), soy = soyFromLs(date.ls, meta.ls);
  const covered = date.my >= meta.my_range[0] && date.my <= meta.my_range[1];
  if (choice === "auto" && covered) return { kind: "obs", my: date.my, scenario: null, soy, ls: date.ls, date };
  return { kind: "scenario", my: null, scenario: choice === "auto" ? "clim" : choice, soy, ls: date.ls, date };
}
export const dustPickKey = (p: DustPick) => (p.kind === "obs" ? `my${p.my}-${p.soy}` : `${p.scenario}-${p.soy}`);

// ───────────────────────── 接口 ─────────────────────────
const BASE = "/space/solar-system/mars/dust";
export async function fetchDustMeta(signal?: AbortSignal): Promise<DustMeta> {
  return (await apiClient.get<DustMeta>(`${BASE}/meta`, { signal, timeout: 120_000 })).data;
}
export async function fetchDustMap(p: DustPick, signal?: AbortSignal): Promise<DustMap> {
  const params = p.kind === "obs" ? { my: p.my, soy: p.soy } : { scenario: p.scenario, soy: p.soy };
  // 首次取某个火星年要后端下载约 57 MB，给足时间
  return decodeDustMap((await apiClient.get<DustMapRaw>(`${BASE}/map`, { params, signal, timeout: 240_000 })).data);
}
export async function fetchDustSeries(lat: number, lon: number, years: number[], signal?: AbortSignal): Promise<DustSeries> {
  return (await apiClient.get<DustSeries>(`${BASE}/series`, { params: { lat, lon, my: years.join(",") }, signal, timeout: 240_000 })).data;
}

/** 小缓存：同一张图（火星年 + 火星日）不重复请求；最多留 24 张。 */
export function makeMapCache(max = 24) {
  const store = new Map<string, DustMap>();
  return {
    get: (k: string) => { const v = store.get(k); if (v) { store.delete(k); store.set(k, v); } return v; },
    set: (k: string, v: DustMap) => { store.set(k, v); while (store.size > max) store.delete(store.keys().next().value as string); },
    size: () => store.size,
  };
}
