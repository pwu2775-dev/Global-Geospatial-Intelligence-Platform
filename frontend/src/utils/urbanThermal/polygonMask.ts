/**
 * 手动选区的几何工具（纯函数，无 DOM / 网络依赖）。
 */

import { fill, textOf } from "../../i18n/catalog";
import { P6D_SIM_FORMAT_TEXT } from "../../i18n/catalogs/p6dSimFormat";
import type { Language } from "../../i18n/types";
import type { ThermalGrid } from "./types";
import { cellCenter } from "./gridGeometry";

const tr = (lang: Language, id: string, values: Record<string, string | number>): string =>
  fill(textOf(lang, P6D_SIM_FORMAT_TEXT[id], "p6dSimFormat", id), values);

export type Ring = [number, number][];
export type BBox = [number, number, number, number];

/** 分析范围最长边上限（km）：与后端一致（半径 25 km 的外接正方形边长 50 km）。 */
export const MAX_SIDE_KM = 50;
/** 分析范围最短边下限（km）：格距最小 250 m，至少 4 格。 */
export const MIN_SIDE_KM = 1;

const EPS = 1e-12;

export function pointInRing(lng: number, lat: number, ring: Ring): boolean {
  if (ring.length < 3) return false;

  const n = ring.length;
  let pts: [number, number][] = ring;

  const [fx, fy] = ring[0];
  const [lx, ly] = ring[n - 1];
  if (Math.abs(fx - lx) < EPS && Math.abs(fy - ly) < EPS) {
    pts = ring.slice(0, n - 1);
  }

  const ptn = pts.length;

  // 先逐边检查点是否在线段上
  for (let i = 0; i < ptn; i++) {
    const j = (i + 1) % ptn;
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[j];
    const cross = (lng - x1) * (y2 - y1) - (lat - y1) * (x2 - x1);
    if (Math.abs(cross) < EPS) {
      const minx = x1 < x2 ? x1 : x2;
      const maxx = x1 < x2 ? x2 : x1;
      const miny = y1 < y2 ? y1 : y2;
      const maxy = y1 < y2 ? y2 : y1;
      if (lng >= minx && lng <= maxx && lat >= miny && lat <= maxy) {
        return true;
      }
    }
  }

  // 射线法
  let inside = false;
  for (let i = 0, j = ptn - 1; i < ptn; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (((yi > lat) !== (yj > lat)) && lng < (xj - xi) * (lat - yi) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

export function ringBBox(ring: Ring): BBox {
  if (ring.length === 0) throw new Error("empty ring");
  let minLng = Infinity, maxLng = -Infinity;
  let minLat = Infinity, maxLat = -Infinity;
  for (const [lng, lat] of ring) {
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  return [minLng, minLat, maxLng, maxLat];
}

export function bboxSizeKm(bbox: BBox): { widthKm: number; heightKm: number } {
  const [w, s, e, n] = bbox;
  const midLat = (s + n) / 2;
  const widthKm = (e - w) * 111.32 * Math.cos(midLat * Math.PI / 180);
  const heightKm = (n - s) * 111.32;
  return { widthKm, heightKm };
}

export function validateAreaBBox(
  bbox: BBox,
  lang: Language = "zh-CN",
): { ok: true } | { ok: false; reason: string } {
  const { widthKm, heightKm } = bboxSizeKm(bbox);
  const longest = Math.max(widthKm, heightKm);
  const shortest = Math.min(widthKm, heightKm);
  if (longest > MAX_SIDE_KM) {
    return { ok: false, reason: tr(lang, "areaTooLarge", { km: longest.toFixed(1) }) };
  }
  if (shortest < MIN_SIDE_KM) {
    return { ok: false, reason: tr(lang, "areaTooSmall", { km: shortest.toFixed(1) }) };
  }
  return { ok: true };
}

export function maskFromRing(grid: ThermalGrid, ring: Ring | null): Uint8Array {
  const len = grid.rows * grid.cols;
  const arr = new Uint8Array(len);
  if (!ring || ring.length < 3) {
    arr.fill(1);
    return arr;
  }
  for (let idx = 0; idx < len; idx++) {
    const [cL, cLp] = cellCenter(grid, idx);
    arr[idx] = pointInRing(cL, cLp, ring) ? 1 : 0;
  }
  return arr;
}

export function ringAreaKm2(ring: Ring): number {
  if (ring.length < 3) return 0;
  const bbox = ringBBox(ring);
  const midLat = (bbox[1] + bbox[3]) / 2;
  const cosML = Math.cos(midLat * Math.PI / 180);
  const pts = ring.map(([lng, lat]) => [lng * 111.32 * cosML, lat * 111.32]);
  let area = 0;
  const n = pts.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    area += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  }
  return Math.abs(area) / 2;
}
