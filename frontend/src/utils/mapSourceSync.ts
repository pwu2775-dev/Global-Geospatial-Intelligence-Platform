/**
 * reconcile 回调里可安全调用的幂等写入助手。
 *
 * 背景（2026-09-24 多图层严重卡顿根因）：reconcileScheduler 在每次 styledata/idle 时重跑
 * 全部回调，而大量图层的 ensure() 写成了 `if (src) { src.setData(dataRef.current); return; }`、
 * 或每次都 setPaintProperty。setData/setPaintProperty 本身又会触发 data/styledata 事件 →
 * 调度器再跑一轮 → 形成帧率级的自激循环：44 个图层同开时地图静止也以 ~35 次/秒重绘，
 * road-tms 每秒把整份 GeoJSON 送进 worker 重新切片约 10 次。
 *
 * 这两个助手把"写入"变成"仅在确有变化时写入"，打断循环而不改变任何图层的数据语义：
 *  - dataRef.current 只在真正拉到新数据时才换引用，所以按引用比较就足够；
 *  - 样式重建后 source 是新对象，WeakMap 里没有记录，会照常推送一次。
 */

import type maplibregl from "maplibre-gl";

const lastPushed = new WeakMap<object, unknown>();

export function syncGeoJSONData(
  src: Pick<maplibregl.GeoJSONSource, "setData"> | undefined | null,
  data: GeoJSON.GeoJSON | string,
): void {
  if (!src) return;
  if (lastPushed.get(src) === data) return;
  lastPushed.set(src, data);
  src.setData(data as any);
}

export function setPaintIfChanged(
  map: Pick<maplibregl.Map, "getPaintProperty" | "setPaintProperty">,
  layerId: string,
  prop: string,
  value: unknown,
): void {
  if (JSON.stringify(map.getPaintProperty(layerId, prop)) === JSON.stringify(value)) return;
  map.setPaintProperty(layerId, prop, value as any);
}
