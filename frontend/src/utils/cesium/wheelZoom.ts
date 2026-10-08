/**
 * 谷歌地球式滚轮缩放的纯计算部分。
 * 实测谷歌地球网页版（2026-10-06）：每格把视距乘 ~0.87、平滑动画、光标下的地点始终留在光标下。
 * Cesium 默认滚轮是"一格一跳 + 惯性"，每格幅度随拾取结果变化，手感生硬。
 */

/** 每格视距倍率：谷歌地球实测（2026-10-07）放大 1/2/3/5 格各总共 ×0.67/0.59/0.50/0.43，折合每格约 0.84/0.77/0.80/0.84，取 0.8（第一格更强，未建模） */
export const ZOOM_PER_NOTCH = 0.8;
/** 平滑时间常数（ms）：谷歌地球实测一格滚轮的画面缩放按指数趋近，τ 约 120–190 ms（均值 145），全程约 500 ms；NASA Eyes 约 36 ms（更跟手）。剩余量按 exp(-t/τ) 衰减 */
export const ZOOM_TAU_MS = 145;
/** 单次事件的格数上限，只防异常值：浏览器会把快速连滚的多格合并成一个事件（实测 5 格合成 deltaY=500），上限太小会吞掉滚动 */
const MAX_NOTCHES_PER_EVENT = 10;

/** 滚轮增量 → 格数（正 = 拉远）。deltaMode：0 像素（一格约 100）、1 行（一格约 3 行）、2 页。 */
export function notchesFromWheel(deltaY: number, deltaMode: number): number {
  if (!Number.isFinite(deltaY) || deltaY === 0) return 0;
  const n = deltaMode === 0 ? deltaY / 100 : deltaMode === 1 ? deltaY / 3 : Math.sign(deltaY) * Infinity;
  return Math.max(-MAX_NOTCHES_PER_EVENT, Math.min(MAX_NOTCHES_PER_EVENT, n));
}

/** 反向输入丢弃旧方向余量；累计最多保留四倍视距，避免连续事件产生长时间失控滑行。 */
export function accumulateZoom(remaining: number, delta: number): number {
  if (!Number.isFinite(delta)) return Number.isFinite(remaining) ? remaining : 0;
  const previous = Number.isFinite(remaining) && remaining * delta >= 0 ? remaining : 0;
  return Math.max(-Math.log(4), Math.min(Math.log(4), previous + delta));
}

/** 本帧应完成的部分：剩余量 remaining 中取走 1-exp(-dt/τ)，dt 异常时有界。 */
export function smoothStep(remaining: number, dtMs: number, tauMs = ZOOM_TAU_MS): number {
  if (!(dtMs > 0)) return 0;
  return remaining * (1 - Math.exp(-dtMs / tauMs));
}
