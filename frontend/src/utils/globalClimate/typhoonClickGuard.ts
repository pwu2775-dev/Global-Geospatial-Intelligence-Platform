/**
 * 历史台风图层的点击认领(仿 utils/urbanThermal/clickGuard.ts)。
 * 只在点击真的命中路径点/线时才认领，其余点击照常触发位置检查器。
 * 事件先后顺序不可依赖，所以提供两条互补路径：
 *  1) 图层点击处理器命中后 markHistoryTyphoonClickConsumed() 打时间戳；
 *  2) 图层挂载时注册命中检测器(map.queryRenderedFeatures)，MapInteractions 传 lngLat 时同步判断，与顺序无关。
 */

let consumedAt = 0;
const WINDOW_MS = 300;
let hitTester: ((lngLat: { lng: number; lat: number }) => boolean) | null = null;

export function markHistoryTyphoonClickConsumed(): void { consumedAt = Date.now(); }

export function setHistoryTyphoonHitTester(fn: ((lngLat: { lng: number; lat: number }) => boolean) | null): void { hitTester = fn; }

/** true = 这次点击属于历史台风路径点/线，其他点击处理器应忽略。悬停光标不要传 lngLat 以外的东西。 */
export function historyTyphoonClickClaimed(lngLat?: { lng: number; lat: number }): boolean {
  if (Date.now() - consumedAt < WINDOW_MS) return true;
  if (lngLat && hitTester) {
    try { return hitTester(lngLat); } catch { return false; }
  }
  return false;
}

export function resetHistoryTyphoonClickGuard(): void { consumedAt = 0; hitTester = null; }
