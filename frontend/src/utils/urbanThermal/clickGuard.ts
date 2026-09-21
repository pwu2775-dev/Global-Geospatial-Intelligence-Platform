/**
 * 热环境分析的「选点 / 画线」点击让位。
 * 事件顺序不可依赖：UrbanThermalLayer 的点击处理器会在同一次点击里把
 * pickingCenter 置回 false，若 MapInteractions 后执行就看不到模式了。
 * 因此模式下的点击由图层打上时间戳，MapInteractions 同时检查「当前模式」与「刚被消费」。
 */

import { useUrbanThermalStore } from "../../store/urbanThermalStore";
import { cellIndexAt } from "./gridGeometry";

let consumedAt = 0;
const WINDOW_MS = 300;

export function markThermalClickConsumed(): void { consumedAt = Date.now(); }

/** 点击位置是否落在当前显示的热环境格网内（掩膜外的格不算）。仅依赖 store 状态，与事件执行顺序无关。 */
export function thermalCellHit(lng: number, lat: number): boolean {
  const s = useUrbanThermalStore.getState();
  if (!s.inputs || !s.result) return false;
  const idx = cellIndexAt(s.inputs.grid, lng, lat);
  if (idx == null) return false;
  const mk = s.inputs.mask;
  return !(mk && mk.length === s.inputs.grid.cols * s.inputs.grid.rows && !mk[idx]);
}

/**
 * true = 这次点击属于热环境分析，其他点击处理器应直接忽略：
 * 选点/画线/框选模式下的点击，或（传入 lngLat 时）点在正在显示的格网上——后者由图层选中格并打开看板，
 * 不应再触发原有的位置检查器/气象侧栏。悬停光标只传模式判断，不传 lngLat（悬停格网不应变十字）。
 */
export function thermalClickClaimed(lngLat?: { lng: number; lat: number }): boolean {
  const s = useUrbanThermalStore.getState();
  if (s.pickingCenter || s.drawingTransect || s.drawingArea !== null || Date.now() - consumedAt < WINDOW_MS) return true;
  return !!lngLat && thermalCellHit(lngLat.lng, lngLat.lat);
}

export function resetThermalClickGuard(): void { consumedAt = 0; }
