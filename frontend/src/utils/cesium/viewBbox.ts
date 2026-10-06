/**
 * 视野矩形 -> 后端 bbox 字符串。纯函数，不依赖 cesium（便于在 jsdom 下测试）。
 *
 * 输入是 Cesium `camera.computeViewRectangle()` 的结果（弧度；跨日期变更线时 west > east）。
 *
 * 后端 /aircraft/live 的 bbox 为 "min_lon,min_lat,max_lon,max_lat"，**不支持跨日期变更线**：
 * `_fetch_adsb_region` 用 `min_lon <= lon <= max_lon` 过滤，min_lon > max_lon 时网格为空、
 * 过滤恒假，结果必为空（backend/app/api/v1/aircraft.py）。因此跨线视野拆成两段
 * [west,180] 与 [-180,east]，由调用方各取一次再合并去重。
 */

export interface RectRad { west: number; south: number; east: number; north: number }

const R2D = 180 / Math.PI;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const fmt = (v: number) => String(Math.round(v * 1000) / 1000);

/**
 * 返回 bbox 字符串列表：
 *  - undefined：拿不到矩形（相机看向天空/太空）→ 调用方不带 bbox 取全球
 *  - 1 项：普通视野，或视野覆盖整圈经度（取 -180..180，纬度仍收窄）
 *  - 2 项：跨日期变更线，分东西两段
 */
export function rectangleToBboxes(rect: RectRad | null | undefined): string[] | undefined {
  if (!rect) return undefined;
  const { west, south, east, north } = rect;
  if (![west, south, east, north].every(Number.isFinite)) return undefined;

  const s = clamp(south * R2D, -90, 90);
  const n = clamp(north * R2D, -90, 90);
  const w = clamp(west * R2D, -180, 180);
  const e = clamp(east * R2D, -180, 180);

  // 整圈经度（Cesium 对极点/很高相机会返回 -π..π）
  if (e - w >= 359.99) return [`-180,${fmt(s)},180,${fmt(n)}`];

  if (w > e) {
    // 跨日期变更线：[w,180] ∪ [-180,e]
    return [`${fmt(w)},${fmt(s)},180,${fmt(n)}`, `-180,${fmt(s)},${fmt(e)},${fmt(n)}`];
  }
  return [`${fmt(w)},${fmt(s)},${fmt(e)},${fmt(n)}`];
}
