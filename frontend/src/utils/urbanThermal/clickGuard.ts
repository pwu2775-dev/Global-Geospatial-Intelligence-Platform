/**
 * 热环境分析的「选点 / 画线」点击让位。
 * 事件顺序不可依赖：UrbanThermalLayer 的点击处理器会在同一次点击里把
 * pickingCenter 置回 false，若 MapInteractions 后执行就看不到模式了。
 * 因此模式下的点击由图层打上时间戳，MapInteractions 同时检查「当前模式」与「刚被消费」。
 */

import { useUrbanThermalStore } from "../../store/urbanThermalStore";

let consumedAt = 0;
const WINDOW_MS = 300;

export function markThermalClickConsumed(): void { consumedAt = Date.now(); }

/** true = 这次点击属于热环境分析的选点/画线，其他点击处理器应直接忽略。 */
export function thermalClickClaimed(): boolean {
  const s = useUrbanThermalStore.getState();
  return s.pickingCenter || s.drawingTransect || Date.now() - consumedAt < WINDOW_MS;
}

export function resetThermalClickGuard(): void { consumedAt = 0; }
