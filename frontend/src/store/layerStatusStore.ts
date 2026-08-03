/**
 * 图层数据状态注册表（运行时，不持久化）。
 *
 * 解决的问题：此前图层加载失败是**完全静默**的——后端返回空集合、MapLibre 照常
 * 渲染 0 个要素、组件里 `catch { }` 把异常吞掉，用户打开图层什么都没有，
 * 且无从判断是"信源挂了"还是"这里本来就没数据"。
 *
 * 这两种情况必须区分开，所以状态不是简单的成功/失败：
 *   loading  正在取数
 *   ok       取数成功且有要素
 *   empty    取数成功但当前视野内无要素（信源正常，不该报警）
 *   error    取数失败（信源异常，需要标红）
 */

import { create } from "zustand";

export type LayerState = "loading" | "ok" | "empty" | "error";

export interface LayerStatus {
  state: LayerState;
  /** 失败原因或补充说明，直接展示给用户 */
  message?: string;
  /** 最近一次状态变更时间戳（ms） */
  at: number;
}

interface LayerStatusStore {
  status: Record<string, LayerStatus>;
  markLoading: (layerId: string) => void;
  markOk: (layerId: string) => void;
  markEmpty: (layerId: string, message?: string) => void;
  markError: (layerId: string, message: string) => void;
  /** 图层关闭时清除，避免面板上残留已失效的旧状态 */
  clear: (layerId: string) => void;
}

/** 仅在状态真正变化时写入，避免 MapLibre 高频事件导致的无谓重渲染。 */
function put(
  set: (fn: (s: LayerStatusStore) => Partial<LayerStatusStore>) => void,
  layerId: string,
  next: Omit<LayerStatus, "at">,
) {
  set((s) => {
    const prev = s.status[layerId];
    if (prev && prev.state === next.state && prev.message === next.message) return {};
    return { status: { ...s.status, [layerId]: { ...next, at: Date.now() } } };
  });
}

export const useLayerStatusStore = create<LayerStatusStore>((set) => ({
  status: {},
  markLoading: (id) => put(set, id, { state: "loading" }),
  markOk: (id) => put(set, id, { state: "ok" }),
  markEmpty: (id, message) => put(set, id, { state: "empty", message }),
  markError: (id, message) => put(set, id, { state: "error", message }),
  clear: (id) =>
    set((s) => {
      if (!(id in s.status)) return {};
      const next = { ...s.status };
      delete next[id];
      return { status: next };
    }),
}));

/** 非组件上下文（MapLibre 事件回调、axios 拦截器）中的直接入口。 */
export const layerStatus = {
  loading: (id: string) => useLayerStatusStore.getState().markLoading(id),
  ok: (id: string) => useLayerStatusStore.getState().markOk(id),
  empty: (id: string, msg?: string) => useLayerStatusStore.getState().markEmpty(id, msg),
  error: (id: string, msg: string) => useLayerStatusStore.getState().markError(id, msg),
  clear: (id: string) => useLayerStatusStore.getState().clear(id),
};
