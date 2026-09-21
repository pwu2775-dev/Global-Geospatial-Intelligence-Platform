/**
 * 城市热环境地图几何：色阶、风矢量线段、格网 → GeoJSON、分析范围圆。
 * 纯函数，无 DOM/地图依赖。风矢量一律用 GeoJSON 线段（杆 + 两条箭头短线），不用图像图标。
 */

import { cellBounds, cellCenter } from "./gridGeometry";
import { HOURS, type ThermalGrid, type ThermalResult } from "./types";
import type { ColorMode } from "../../store/urbanThermalStore";

type RGB = [number, number, number];

const M_PER_DEG_LAT = 110540;
const M_PER_DEG_LON_EQ = 111320;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function toHex(c: RGB): string {
  return "#" + c.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, "0")).join("");
}
function mix(a: RGB, b: RGB, t: number): RGB {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

const BLUE: RGB = [44, 123, 182];
const WHITE: RGB = [247, 247, 247];
const RED: RGB = [215, 25, 28];

/** 发散色阶：t ∈ [-1, 1]（-1 蓝，0 近白，+1 红）；越界截断，NaN 视为 0。 */
export function divergingColor(t: number): string {
  const v = Number.isFinite(t) ? clamp(t, -1, 1) : 0;
  return toHex(v < 0 ? mix(WHITE, BLUE, -v) : mix(WHITE, RED, v));
}

const SEQ: RGB[] = [[254, 240, 217], [253, 141, 60], [127, 39, 4]];

/** 顺序色阶（单色相橙）：t ∈ [0, 1]；越界截断。 */
export function sequentialColor(t: number): string {
  const v = Number.isFinite(t) ? clamp(t, 0, 1) : 0;
  return toHex(v < 0.5 ? mix(SEQ[0], SEQ[1], v * 2) : mix(SEQ[1], SEQ[2], (v - 0.5) * 2));
}

export interface ColorRange { min: number; max: number }

/**
 * 全 24 小时统一量程，保证动画各帧可比。
 * relative：以最大 |T'| 为对称范围；absolute：全天最小/最大温度。
 */
export function computeColorRange(result: ThermalResult, mode: ColorMode): ColorRange {
  const src = mode === "relative" ? result.anom : result.temp;
  let lo = Infinity, hi = -Infinity;
  for (let h = 0; h < Math.min(HOURS, src.length); h++) {
    const a = src[h];
    for (let i = 0; i < a.length; i++) {
      const v = a[i];
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return mode === "relative" ? { min: -1, max: 1 } : { min: 0, max: 1 };
  if (mode === "relative") {
    const m = Math.max(Math.abs(lo), Math.abs(hi), 0.1);
    return { min: -m, max: m };
  }
  if (hi - lo < 0.1) { const mid = (hi + lo) / 2; return { min: mid - 0.05, max: mid + 0.05 }; }
  return { min: lo, max: hi };
}

export function colorForValue(v: number, mode: ColorMode, range: ColorRange): string {
  if (mode === "relative") {
    const m = Math.max(Math.abs(range.min), Math.abs(range.max)) || 1;
    return divergingColor(v / m);
  }
  return sequentialColor((v - range.min) / ((range.max - range.min) || 1));
}

function polygonOf(b: [number, number, number, number]): GeoJSON.Polygon {
  const [w, s, e, n] = b;
  return { type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] };
}

const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
export const emptyFC = (): GeoJSON.FeatureCollection => ({ ...EMPTY, features: [] });

/** 温度格网 → FeatureCollection（每格一个多边形，properties: idx / value / color）。 */
export function gridToFeatureCollection(
  grid: ThermalGrid, values: ArrayLike<number>, mode: ColorMode, range: ColorRange, mask?: ArrayLike<number> | null,
): GeoJSON.FeatureCollection {
  const n = grid.cols * grid.rows;
  const useMask = mask && mask.length === n ? mask : null;
  const features: GeoJSON.Feature[] = [];
  for (let i = 0; i < n && i < values.length; i++) {
    if (useMask && !useMask[i]) continue; // 掩膜外的格不绘制
    const v = values[i];
    features.push({
      type: "Feature",
      properties: { idx: i, value: v, color: colorForValue(v, mode, range) },
      geometry: polygonOf(cellBounds(grid, i)),
    });
  }
  return { type: "FeatureCollection", features };
}

export const WIND_MAX_ARROWS = 250;
/** 箭头长度饱和风速（m/s）：达到后箭头长度 = 抽稀步长 × 0.9 个格。 */
export const WIND_REF_SPEED = 5;
const WIND_MIN_SPEED = 0.05;

/** 抽稀步长：使 ceil(cols/k)·ceil(rows/k) ≤ maxArrows。 */
export function windStride(cols: number, rows: number, maxArrows = WIND_MAX_ARROWS): number {
  let k = 1;
  while (Math.ceil(cols / k) * Math.ceil(rows / k) > maxArrows) k++;
  return k;
}

/** 由格心、东/北位移（米）得到经纬度。 */
function offsetLngLat(lng: number, lat: number, dxM: number, dyM: number): [number, number] {
  const cosLat = Math.max(Math.cos((lat * Math.PI) / 180), 0.01);
  return [lng + dxM / (M_PER_DEG_LON_EQ * cosLat), lat + dyM / M_PER_DEG_LAT];
}

/**
 * 风矢量：每个采样格一条 MultiLineString（杆 + 两条箭头短线），以格心为杆的中点。
 * 长度 ∝ 风速（饱和于 WIND_REF_SPEED）。properties: speed（m/s）、dir（去向，度，0=北顺时针）。
 */
export function windArrowFeatures(
  grid: ThermalGrid, u: ArrayLike<number>, v: ArrayLike<number>, maxArrows = WIND_MAX_ARROWS,
  mask?: ArrayLike<number> | null,
): GeoJSON.FeatureCollection {
  const useMask = mask && mask.length === grid.cols * grid.rows ? mask : null;
  const k = windStride(grid.cols, grid.rows, maxArrows);
  const features: GeoJSON.Feature[] = [];
  const HEAD_ANGLE = (25 * Math.PI) / 180;
  for (let r = Math.floor(k / 2); r < grid.rows; r += k) {
    for (let c = Math.floor(k / 2); c < grid.cols; c += k) {
      const i = r * grid.cols + c;
      if (useMask && !useMask[i]) continue;
      const uu = u[i], vv = v[i];
      if (!Number.isFinite(uu) || !Number.isFinite(vv)) continue;
      const speed = Math.hypot(uu, vv);
      if (speed < WIND_MIN_SPEED) continue;
      const lenM = (Math.min(speed, WIND_REF_SPEED) / WIND_REF_SPEED) * k * grid.cell_m * 0.9;
      const ex = uu / speed, ey = vv / speed; // 去向单位向量（东, 北）
      const [clng, clat] = cellCenter(grid, i);
      const tail = offsetLngLat(clng, clat, -ex * lenM / 2, -ey * lenM / 2);
      const tip = offsetLngLat(clng, clat, ex * lenM / 2, ey * lenM / 2);
      const headLen = lenM * 0.32;
      // 从箭头尖沿反方向 ±HEAD_ANGLE 回折
      const back = Math.atan2(-ey, -ex);
      const wing = (sgn: number) => {
        const a = back + sgn * HEAD_ANGLE;
        return offsetLngLat(tip[0], tip[1], Math.cos(a) * headLen, Math.sin(a) * headLen);
      };
      features.push({
        type: "Feature",
        properties: { speed, dir: ((Math.atan2(ex, ey) * 180) / Math.PI + 360) % 360 },
        geometry: {
          type: "MultiLineString",
          coordinates: [[tail, tip], [tip, wing(1)], [tip, wing(-1)]],
        },
      });
    }
  }
  return { type: "FeatureCollection", features };
}

/** 上升气流量程：全 24 小时最大 |w|（cm/s），至少 0.1。 */
export function updraftRange(result: ThermalResult): number {
  let m = 0;
  for (const a of result.updraft) for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i]));
  return Math.max(m, 0.1);
}

const UP_COLOR: RGB = [217, 95, 2];    // 辐合上升
const DOWN_COLOR: RGB = [117, 112, 179]; // 辐散下沉

/** 上升气流格网：w>0 上升（橙），w<0 下沉（紫）；|w| 低于量程 5% 的格不绘制。 */
export function updraftFeatures(
  grid: ThermalGrid, w: ArrayLike<number>, range: number, mask?: ArrayLike<number> | null,
): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  const n = grid.cols * grid.rows;
  const useMask = mask && mask.length === n ? mask : null;
  for (let i = 0; i < n && i < w.length; i++) {
    if (useMask && !useMask[i]) continue;
    const val = w[i];
    if (!Number.isFinite(val)) continue;
    const t = Math.abs(val) / range;
    if (t < 0.05) continue;
    features.push({
      type: "Feature",
      properties: { idx: i, value: val, color: toHex(mix(WHITE, val > 0 ? UP_COLOR : DOWN_COLOR, clamp(t, 0, 1))) },
      geometry: polygonOf(cellBounds(grid, i)),
    });
  }
  return { type: "FeatureCollection", features };
}

/** 选中格描边；索引越界/空返回空集合。 */
export function selectedCellFeatures(grid: ThermalGrid, idx: number | null): GeoJSON.FeatureCollection {
  if (idx == null || !Number.isInteger(idx) || idx < 0 || idx >= grid.cols * grid.rows) return emptyFC();
  return { type: "FeatureCollection", features: [{ type: "Feature", properties: { idx }, geometry: polygonOf(cellBounds(grid, idx)) }] };
}

/** 剖面线：两端点圆点 + 连线；只有一个端点（正在绘制）时只给该点。 */
export function transectFeatures(points: [number, number][]): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = points.map((p, i) => ({
    type: "Feature", properties: { kind: "end", label: i === 0 ? "A" : "B" }, geometry: { type: "Point", coordinates: p },
  }));
  if (points.length >= 2) {
    features.push({ type: "Feature", properties: { kind: "line" }, geometry: { type: "LineString", coordinates: [points[0], points[1]] } });
  }
  return { type: "FeatureCollection", features };
}

/** 分析范围圆多边形（闭合环），半径以 km 计（球面近似）。 */
export function circlePolygon(center: [number, number], radiusKm: number, steps = 64): GeoJSON.Feature<GeoJSON.Polygon> {
  const [lng, lat] = center;
  const cosLat = Math.max(Math.cos((lat * Math.PI) / 180), 0.01);
  const ring: [number, number][] = [];
  for (let s = 0; s < steps; s++) {
    const a = (s / steps) * 2 * Math.PI;
    ring.push([
      lng + (radiusKm * Math.sin(a)) / (111.32 * cosLat),
      lat + (radiusKm * Math.cos(a)) / 110.54,
    ]);
  }
  ring.push(ring[0]);
  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring] } };
}

type Pt = [number, number];

/** 已选范围（矩形/多边形）轮廓：闭合环 Polygon；少于 3 点返回空集合。 */
export function areaOutlineFeatures(ring: Pt[] | null | undefined): GeoJSON.FeatureCollection {
  if (!ring || ring.length < 3) return emptyFC();
  return {
    type: "FeatureCollection",
    features: [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[...ring, ring[0]]] } }],
  };
}

/** 矩形两对角点 → 4 角环（西南、东南、东北、西北）。 */
export function rectRing(a: Pt, b: Pt): Pt[] {
  const w = Math.min(a[0], b[0]), e = Math.max(a[0], b[0]);
  const s = Math.min(a[1], b[1]), n = Math.max(a[1], b[1]);
  return [[w, s], [e, s], [e, n], [w, n]];
}

/**
 * 绘制草稿：顶点圆点（kind=vertex）、到光标的橡皮筋/预览线（kind=line）、闭合预览填充（kind=fill）。
 * rect：第一个角点 + 光标 → 矩形预览；polygon：顶点 + 光标 → 折线，≥3 个点（含光标）时给出闭合填充。
 */
export function draftFeatures(kind: "rect" | "polygon" | null, ring: Pt[], cursor: Pt | null): GeoJSON.FeatureCollection {
  if (!kind || ring.length === 0) return emptyFC();
  const features: GeoJSON.Feature[] = ring.map((p) => ({
    type: "Feature", properties: { kind: "vertex" }, geometry: { type: "Point", coordinates: p },
  }));
  if (kind === "rect") {
    if (cursor) {
      const r = rectRing(ring[0], cursor);
      features.push({ type: "Feature", properties: { kind: "fill" }, geometry: { type: "Polygon", coordinates: [[...r, r[0]]] } });
      features.push({ type: "Feature", properties: { kind: "line" }, geometry: { type: "LineString", coordinates: [...r, r[0]] } });
    }
    return { type: "FeatureCollection", features };
  }
  const path = cursor ? [...ring, cursor] : ring;
  if (path.length >= 2) features.push({ type: "Feature", properties: { kind: "line" }, geometry: { type: "LineString", coordinates: path } });
  if (path.length >= 3) features.push({ type: "Feature", properties: { kind: "fill" }, geometry: { type: "Polygon", coordinates: [[...path, path[0]]] } });
  return { type: "FeatureCollection", features };
}
