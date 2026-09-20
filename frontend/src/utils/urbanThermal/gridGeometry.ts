/** 格网几何工具：经纬度 ↔ 格索引。格在经纬度上等间距铺满 bbox，row 0 = 最北，col 0 = 最西。 */

import type { ThermalGrid } from "./types";

/** 经纬度所在的格索引；落在 bbox 之外返回 null。 */
export function cellIndexAt(grid: ThermalGrid, lng: number, lat: number): number | null {
  const [w, s, e, n] = grid.bbox;
  if (lng < w || lng > e || lat < s || lat > n) return null;
  const col = Math.min(grid.cols - 1, Math.floor(((lng - w) / (e - w)) * grid.cols));
  const row = Math.min(grid.rows - 1, Math.floor(((n - lat) / (n - s)) * grid.rows));
  return row * grid.cols + col;
}

/** 格心 [lng, lat]。 */
export function cellCenter(grid: ThermalGrid, idx: number): [number, number] {
  const [w, s, e, n] = grid.bbox;
  const row = Math.floor(idx / grid.cols);
  const col = idx % grid.cols;
  return [w + ((col + 0.5) / grid.cols) * (e - w), n - ((row + 0.5) / grid.rows) * (n - s)];
}

/** 格边界 [west, south, east, north]。 */
export function cellBounds(grid: ThermalGrid, idx: number): [number, number, number, number] {
  const [w, s, e, n] = grid.bbox;
  const row = Math.floor(idx / grid.cols);
  const col = idx % grid.cols;
  const dx = (e - w) / grid.cols;
  const dy = (n - s) / grid.rows;
  return [w + col * dx, n - (row + 1) * dy, w + (col + 1) * dx, n - row * dy];
}
