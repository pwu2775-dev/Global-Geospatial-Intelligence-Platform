/**
 * 谷歌地球式滚轮缩放的纯计算部分。
 * 实测谷歌地球网页版（2026-10-06）：每格把视距乘 ~0.87、平滑动画、光标下的地点始终留在光标下。
 * Cesium 默认滚轮是"一格一跳 + 惯性"，每格幅度随拾取结果变化，手感生硬。
 */

/** 每格视距倍率（谷歌地球实测 5 格 13,774 km → 7,003 km） */
export const ZOOM_PER_NOTCH = 0.87;
/** 平滑时间常数（ms）：剩余缩放量按 exp(-t/τ) 衰减，约 3τ 内基本完成 */
export const ZOOM_TAU_MS = 90;
/** 单次事件的格数上限，只防异常值：浏览器会把快速连滚的多格合并成一个事件（实测 5 格合成 deltaY=500），上限太小会吞掉滚动 */
const MAX_NOTCHES_PER_EVENT = 10;

/** 滚轮增量 → 格数（正 = 拉远）。deltaMode：0 像素（一格约 100）、1 行（一格约 3 行）、2 页。 */
export function notchesFromWheel(deltaY: number, deltaMode: number): number {
  const n = deltaMode === 0 ? deltaY / 100 : deltaMode === 1 ? deltaY / 3 : Math.sign(deltaY) * Infinity;
  return Math.max(-MAX_NOTCHES_PER_EVENT, Math.min(MAX_NOTCHES_PER_EVENT, n));
}

/** 本帧应完成的部分：剩余量 remaining 中取走 1-exp(-dt/τ)，dt 异常时有界。 */
export function smoothStep(remaining: number, dtMs: number, tauMs = ZOOM_TAU_MS): number {
  if (!(dtMs > 0)) return 0;
  return remaining * (1 - Math.exp(-dtMs / tauMs));
}
