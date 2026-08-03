/**
 * useReconcile — 把图层组件的结构性 reconcile 挂到中央调度器（见 utils/reconcileScheduler）。
 *
 * 取代此前每个图层文件里重复的：
 *   useEffect(() => {
 *     if (!map) return;
 *     reconcile();
 *     map.on("styledata", reconcile);
 *     map.on("idle", reconcile);          // 竞态兜底，容易被遗忘
 *     return () => { map.off("styledata", reconcile); map.off("idle", reconcile); };
 *   }, [map, reconcile]);
 *
 * 用法不变：callback 仍是幂等的"按需 addLayer/removeLayer"，仍需自己在
 * 单独的 useEffect 里处理"开关切换 → 立即 reconcile"与"卸载 → 清理图层/源"
 * （这两件事和 map 生命周期事件无关，不属于本 hook 的职责）。
 */

import { useEffect } from "react";
import type maplibregl from "maplibre-gl";
import { registerReconciler } from "../utils/reconcileScheduler";

export function useReconcile(map: maplibregl.Map | null | undefined, callback: () => void) {
  useEffect(() => {
    if (!map) return;
    return registerReconciler(map, callback);
  }, [map, callback]);
}
