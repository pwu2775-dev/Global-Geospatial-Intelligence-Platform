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

/** off=未激活；rect=拖拽画矩形；polygon=点击加顶点圈选任意形状。 */
export type MosaicDrawMode = "off" | "rect" | "polygon";

export interface MosaicResultMeta {
  requestedZoom?: number;
  sourceId: string;
  sourceLabel: string;
  zoom: number;
  /** 整个选区的逻辑总尺寸（不管是否分块，都是这次导出覆盖的完整像素范围）。 */
  widthPx: number;
  heightPx: number;
  tileCount: number;
  failedTiles: number;
  bbox: MosaicBBox;
  /** 多边形圈选时的顶点（经纬度）；矩形选区为 null（形状即裁切框，无需另存）。 */
  polygon: number[][] | null;
  generatedAt: string;
  format: "jpeg" | "png";
  /** 超过单文件安全尺寸时会自动分块打包 ZIP；此时 resultUrl 指向 ZIP 而非单张图片。 */
  chunked: boolean;
  chunkRows: number;
  chunkCols: number;
  /** 分块时额外生成的缩略总览图（data URL），用于结果面板即时预览，不必解压 ZIP。 */
  previewDataUrl: string | null;
  /** 导出时是否写入了地理元数据（图片内嵌 EXIF/iTXt + 分块 ZIP 附带 metadata JSON）。 */
  metadataEmbedded?: boolean;
}

interface MosaicState {
  /** 当前的框选交互模式——与测量/空间查询三选一，互斥关系由 MeasureToolbar 维护。 */
  drawMode: MosaicDrawMode;
  bbox: MosaicBBox | null;
  /** 仅 drawMode 曾为 polygon 时有值——[lon,lat] 顶点列表，供瓦片裁切按形状抠图。 */
  polygon: number[][] | null;
  sourceId: string;
  status: MosaicStatus;
  /** 累计瓦片进度（跨全部分块）。 */
  progress: { done: number; total: number };
  /** 当前正在生成第几个分块——只有 chunkTotal > 1 时才有意义，用于 UI 展示"分块 X/Y"。 */
  chunkProgress: { index: number; total: number };
  resultUrl: string | null;
  resultMeta: MosaicResultMeta | null;
  error: string | null;

  setDrawMode: (mode: MosaicDrawMode) => void;
  /** 完成一次框选（矩形或多边形共用），polygon 传 null 表示矩形选区。 */
  setSelection: (bbox: MosaicBBox, polygon: number[][] | null) => void;
  clearSelection: () => void;
  setSourceId: (id: string) => void;
  setStatus: (status: MosaicStatus) => void;
  setProgress: (progress: { done: number; total: number }) => void;
  setChunkProgress: (chunkProgress: { index: number; total: number }) => void;
  setResult: (url: string, meta: MosaicResultMeta) => void;
  setError: (error: string | null) => void;
  reset: () => void;
}

export const useMosaicStore = create<MosaicState>((set, get) => ({
  drawMode: "off",
  bbox: null,
  polygon: null,
  sourceId: "esri-satellite",
  status: "idle",
  progress: { done: 0, total: 0 },
  chunkProgress: { index: 0, total: 0 },
  resultUrl: null,
  resultMeta: null,
  error: null,

  setDrawMode: (drawMode) =>
    set(drawMode !== "off" ? { drawMode, bbox: null, polygon: null, status: "idle", error: null } : { drawMode }),
  setSelection: (bbox, polygon) => set({ bbox, polygon, drawMode: "off", status: "selected", error: null }),
  clearSelection: () => set({ bbox: null, polygon: null, status: "idle" }),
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
      drawMode: "off", bbox: null, polygon: null, status: "idle",
      progress: { done: 0, total: 0 }, chunkProgress: { index: 0, total: 0 },
      resultUrl: null, resultMeta: null, error: null,
    });
  },
}));
