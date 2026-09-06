/**
 * 高分辨率卫星影像拼接导出工具的状态。
 *
 * 只保存"这一步该显示什么"的轻量状态；实际的瓦片抓取/画布拼接/裁切/编码
 * 逻辑在 utils/tileMosaic.ts（纯函数，不依赖本 store），由消费组件
 * （SatelliteMosaicTool.tsx）驱动调用——AbortController 这类不可序列化对象
 * 不放进 store，留在组件的 ref 里。
 */

import { create } from "zustand";
import type { MosaicBBox } from "../utils/tileMosaic";

export type MosaicStatus = "idle" | "selected" | "probing" | "fetching" | "done" | "error";

export interface MosaicResultMeta {
  sourceId: string;
  sourceLabel: string;
  zoom: number;
  /** 整个选区的逻辑总尺寸（不管是否分块，都是这次导出覆盖的完整像素范围）。 */
  widthPx: number;
  heightPx: number;
  tileCount: number;
  failedTiles: number;
  bbox: MosaicBBox;
  generatedAt: string;
  format: "jpeg" | "png";
  /** 超过单文件安全尺寸时会自动分块打包 ZIP；此时 resultUrl 指向 ZIP 而非单张图片。 */
  chunked: boolean;
  chunkRows: number;
  chunkCols: number;
}

interface MosaicState {
  /** 拖拽画矩形选区的模式是否开启（与测量/空间查询三选一，互斥关系由 MeasureToolbar 维护）。 */
  active: boolean;
  bbox: MosaicBBox | null;
  sourceId: string;
  status: MosaicStatus;
  /** 累计瓦片进度（跨全部分块）。 */
  progress: { done: number; total: number };
  /** 当前正在生成第几个分块——只有 chunkTotal > 1 时才有意义，用于 UI 展示"分块 X/Y"。 */
  chunkProgress: { index: number; total: number };
  resultUrl: string | null;
  resultMeta: MosaicResultMeta | null;
  error: string | null;

  setActive: (active: boolean) => void;
  setBbox: (bbox: MosaicBBox | null) => void;
  setSourceId: (id: string) => void;
  setStatus: (status: MosaicStatus) => void;
  setProgress: (progress: { done: number; total: number }) => void;
  setChunkProgress: (chunkProgress: { index: number; total: number }) => void;
  setResult: (url: string, meta: MosaicResultMeta) => void;
  setError: (error: string | null) => void;
  reset: () => void;
}

export const useMosaicStore = create<MosaicState>((set, get) => ({
  active: false,
  bbox: null,
  sourceId: "esri-satellite",
  status: "idle",
  progress: { done: 0, total: 0 },
  chunkProgress: { index: 0, total: 0 },
  resultUrl: null,
  resultMeta: null,
  error: null,

  setActive: (active) => set(active ? { active, bbox: null, status: "idle", error: null } : { active }),
  setBbox: (bbox) => set({ bbox, active: false, status: bbox ? "selected" : "idle", error: null }),
  setSourceId: (sourceId) => set({ sourceId }),
  setStatus: (status) => set({ status }),
  setProgress: (progress) => set({ progress }),
  setChunkProgress: (chunkProgress) => set({ chunkProgress }),
  setResult: (resultUrl, resultMeta) => {
    const prev = get().resultUrl;
    if (prev) URL.revokeObjectURL(prev);
    set({ resultUrl, resultMeta, status: "done", error: null });
  },
  setError: (error) => set({ error, status: error ? "error" : get().status }),
  reset: () => {
    const prev = get().resultUrl;
    if (prev) URL.revokeObjectURL(prev);
    set({
      active: false, bbox: null, status: "idle",
      progress: { done: 0, total: 0 }, chunkProgress: { index: 0, total: 0 },
      resultUrl: null, resultMeta: null, error: null,
    });
  },
}));
