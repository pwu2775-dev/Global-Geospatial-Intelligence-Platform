import { pointInRing } from './urbanThermal/polygonMask';
import { textOf } from '../i18n/catalog';
import { P6D_ANALYSIS_TEXT } from '../i18n/catalogs/p6dAnalysis';
import { currentLanguage } from '../i18n/store';
import type { Language } from '../i18n/types';
export type SiteBBox = [number, number, number, number];
export interface SiteCell { bbox: SiteBBox; elevation: number; slope: number; percent: number; aspect: number | null; delta: number; area: number; cut: number; fill: number }
export interface SiteResult { cells: SiteCell[]; area: number; cut: number; fill: number; missing: number; excluded: number; dx: number; dy: number; baseline: number; bbox: SiteBBox }
type Vertex = { x: number; y: number; z: number };
const R = 6371000, rad = Math.PI / 180;

const SITE_ERROR_KEY: Record<string, string> = {
  '高程网格或范围无效': 'siteGridInvalid',
  '请选择边长 100 米至 20 公里的场地，且不要跨越日期变更线': 'siteSizeInvalid',
  '选区内没有有效高程单元': 'siteNoCells',
  '高程数值超出可计算范围': 'siteOverflow',
};

export function siteErrorText(message: string, lang: Language = currentLanguage()): string {
  const key = SITE_ERROR_KEY[message];
  return key ? textOf(lang, P6D_ANALYSIS_TEXT[key], 'p6dAnalysis', key, message) : message;
}
/** Integrate a linear height field over the positive portion of a triangle. */
function positiveVolume(vertices: Vertex[], area: number): number {
  const polygon: Vertex[] = [];
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i], b = vertices[(i + 1) % vertices.length];
    if (a.z >= 0) polygon.push(a);
    if ((a.z < 0) !== (b.z < 0)) {
      const t = a.z / (a.z - b.z);
      polygon.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y), z: 0 });
    }
  }
  let volume = 0;
  for (let i = 1; i + 1 < polygon.length; i++) {
    const a = polygon[0], b = polygon[i], c = polygon[i + 1];
    const fraction = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / 2;
    volume += fraction * area * (a.z + b.z + c.z) / 3;
  }
  return volume;
}

export function analyzeSite(grid: (number | null)[][], bbox: SiteBBox, baseline: number, polygon?: [number, number][] | null): SiteResult {
  const [w, s, e, n] = bbox, rows = grid.length, cols = grid[0]?.length ?? 0;
  if (![w, s, e, n, baseline].every(Number.isFinite) || w < -180 || e > 180 || w >= e || s >= n || Math.abs(s) > 80 || Math.abs(n) > 80 || rows < 2 || cols < 2 || grid.some(row => row.length !== cols) || rows * cols > 8100) throw Error('高程网格或范围无效');
  const width = R * (e - w) * rad * Math.cos((s + n) / 2 * rad), height = R * (n - s) * rad;
  if (Math.max(width, height) > 20000 || Math.min(width, height) < 100) throw Error('请选择边长 100 米至 20 公里的场地，且不要跨越日期变更线');
  const cells: SiteCell[] = [];
  let area = 0, cut = 0, fill = 0, missing = 0, excluded = 0;
  const dlon = (e - w) / (cols - 1), dlat = (n - s) / (rows - 1);
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
    const west = w + i * dlon, south = s + j * dlat, north = south + dlat;
    if (polygon && !pointInRing(west + dlon / 2, south + dlat / 2, polygon)) { excluded++; continue; }
    const values = [grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]];
    if (values.some(v => v == null || !Number.isFinite(v))) { missing++; continue; }
    const z = values as number[], center = z.reduce((a, b) => a + b, 0) / 4;
    const dx = R * dlon * rad * Math.cos((south + north) / 2 * rad), dy = R * dlat * rad;
    const dzdx = (z[1] + z[2] - z[0] - z[3]) / (2 * dx), dzdy = (z[3] + z[2] - z[0] - z[1]) / (2 * dy);
    const gradient = Math.hypot(dzdx, dzdy), slope = Math.atan(gradient) / rad;
    const cellArea = R * R * dlon * rad * (Math.sin(north * rad) - Math.sin(south * rad));
    const corners = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }].map((v, k) => ({ ...v, z: z[k] - baseline }));
    let cellCut = 0, cellFill = 0;
    for (let k = 0; k < 4; k++) {
      const tri = [corners[k], corners[(k + 1) % 4], { x: .5, y: .5, z: center - baseline }];
      cellCut += positiveVolume(tri, cellArea);
      cellFill += positiveVolume(tri.map(v => ({ ...v, z: -v.z })), cellArea);
    }
    cells.push({ bbox: [west, south, west + dlon, north], elevation: center, slope, percent: gradient * 100,
      aspect: gradient < 1e-8 ? null : (Math.atan2(-dzdx, -dzdy) / rad + 360) % 360,
      delta: center - baseline, area: cellArea, cut: cellCut, fill: cellFill });
    area += cellArea; cut += cellCut; fill += cellFill;
  }
  if (!cells.length) throw Error('选区内没有有效高程单元');
  if (![area, cut, fill].every(Number.isFinite)) throw Error('高程数值超出可计算范围');
  return { cells, area, cut, fill, missing, excluded, dx: width / (cols - 1), dy: height / (rows - 1), baseline, bbox };
}
