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
import type { MapDiagnosticId } from "../i18n/catalogs/mapDiagnostics";

export type LayerState = "loading" | "ok" | "empty" | "error";

export interface LayerStatus {
  state: LayerState;
  /** 失败原因或补充说明，直接展示给用户 */
  message?: string;
  diagnosticId?: MapDiagnosticId;
  /** 最近一次状态变更时间戳（ms） */
  at: number;
}

interface LayerStatusStore {
  status: Record<string, LayerStatus>;
  markLoading: (layerId: string) => void;
  markOk: (layerId: string) => void;
  markEmpty: (layerId: string, message?: string, diagnosticId?: MapDiagnosticId) => void;
  markError: (layerId: string, message?: string, diagnosticId?: MapDiagnosticId) => void;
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
    if (prev && prev.state === next.state && prev.message === next.message && prev.diagnosticId === next.diagnosticId) return {};
    return { status: { ...s.status, [layerId]: { ...next, at: Date.now() } } };
  });
}

/**
 * 错误粘滞窗口：error 之后短时间内的 ok/empty 一律忽略，错误须"持续成功"才解除。
 *
 * 背景（侧栏上下闪烁的根因）：瓦片/轮询源在"部分请求成功、部分失败"时（本地代理
 * 间歇拦截外部域名、GIBS 超出 maxzoom 的 404、上游偶发 5xx 等），error↔ok 会以
 * 秒级反复翻转——图层面板里该图层的错误提示行随之不停出现/消失，列表整体上下
 * 跳动。粘滞窗口保证只要错误还在持续发生就保持 error 展示，不再闪。
 *
 * lastErrorAt 是旁路时间表：markError 即使因去重不触发重渲染，也持续刷新该时间，
 * 使"持续失败"的图层不会因第一次错误的时间戳太老而被提前解除。
 */
const ERROR_STICKY_MS = 8000;
const lastErrorAt = new Map<string, number>();
const lastEmptyAt = new Map<string, number>();

/** 提示行（error/empty）在粘滞窗口内不允许被 ok 清除——否则轮询图层的
 * 「无要素/正常」会以轮询周期反复翻转，图层面板整列上下跳动。 */
const inNoteStickyWindow = (id: string) => {
  const now = Date.now();
  const errAt = lastErrorAt.get(id);
  if (errAt !== undefined && now - errAt < ERROR_STICKY_MS) return true;
  const emptyAt = lastEmptyAt.get(id);
  return emptyAt !== undefined && now - emptyAt < ERROR_STICKY_MS;
};

export const useLayerStatusStore = create<LayerStatusStore>((set, get) => ({
  status: {},
  markLoading: (id) => {
    // error/empty 提示行已可见时不回落 loading：loading 本身无提示行，
    // 会让提示行闪没再闪回（每次轮询抖一次）
    const prev = get().status[id];
    if (prev && (prev.state === "error" || prev.state === "empty")) return;
    put(set, id, { state: "loading" });
  },
  markOk: (id) => {
    if (inNoteStickyWindow(id)) return;
    put(set, id, { state: "ok" });
  },
  markEmpty: (id, message, diagnosticId) => {
    if (lastErrorAt.has(id) && Date.now() - (lastErrorAt.get(id) as number) < ERROR_STICKY_MS) return;
    lastEmptyAt.set(id, Date.now());
    put(set, id, { state: "empty", message, ...(diagnosticId && { diagnosticId }) });
  },
  markError: (id, message, diagnosticId) => {
    lastErrorAt.set(id, Date.now());
    put(set, id, { state: "error", message, ...(diagnosticId && { diagnosticId }) });
  },
  clear: (id) => {
    lastErrorAt.delete(id);
    lastEmptyAt.delete(id);
    set((s) => {
      if (!(id in s.status)) return {};
      const next = { ...s.status };
      delete next[id];
      return { status: next };
    });
  },
}));

/** 非组件上下文（MapLibre 事件回调、axios 拦截器）中的直接入口。 */
export const layerStatus = {
  loading: (id: string) => useLayerStatusStore.getState().markLoading(id),
  ok: (id: string) => useLayerStatusStore.getState().markOk(id),
  empty: (id: string, msg?: string) => useLayerStatusStore.getState().markEmpty(id, msg),
  error: (id: string, msg: string) => useLayerStatusStore.getState().markError(id, msg),
  diagnostic: (id: string, diagnosticId: MapDiagnosticId, detail?: string) => {
    const store = useLayerStatusStore.getState();
    if (diagnosticId === "emptyView") store.markEmpty(id, undefined, diagnosticId);
    else store.markError(id, detail, diagnosticId);
  },
  clear: (id: string) => useLayerStatusStore.getState().clear(id),
};
