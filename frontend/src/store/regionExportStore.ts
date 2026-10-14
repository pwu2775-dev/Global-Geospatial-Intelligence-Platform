/**
 * 「区域数据导出」工具的状态——框选一个区域后，同一个选区可以分别导出
 * 高程数据（ASCII Grid）、路网、行政区划（均为 GeoJSON + KML）三类数据，
 * 互不影响、可以任意顺序触发，所以每类各自维护一份独立的任务状态。
 *
 * 与 mosaicStore 是两个独立的 store（不复用、不耦合）——项目里灾害推演的
 * 五个 store 已经是这个约定：各自独立 pickMode，只在 MeasureToolbar /
 * MapInteractions 这类统一入口处做互斥协调，不往共享 store 里塞概念不同的
 * 状态。AbortController 等不可序列化对象不放 store，留组件 ref。
 */

import { create } from "zustand";
import type { MosaicBBox } from "../utils/tileMosaic";

export type RegionExportDrawMode = "off" | "rect" | "polygon";

export interface ExportJobState {
  status: "idle" | "running" | "done" | "error";
  /** 只有高程网格这种"单次请求内部还能细分阶段"的任务会用到；路网/行政区划是一次 POST 直接拿结果，恒为 null。 */
  progressLabel: string | null;
  error: string | null;
  files: { label: string; url: string; fileName: string; sizeBytes: number }[];
  featureCount: number | null;
}

const IDLE_JOB: ExportJobState = { status: "idle", progressLabel: null, error: null, files: [], featureCount: null };

export type ExportJobKey = "elevation" | "roads" | "adminBoundaries";

interface RegionExportState {
  selectionOwner: 'export' | 'site';
  drawMode: RegionExportDrawMode;
  bbox: MosaicBBox | null;
  polygon: number[][] | null;

  elevGridTarget: number; // 目标网格长边点数（低/中/高三档）

  jobs: Record<ExportJobKey, ExportJobState>;

  setDrawMode: (mode: RegionExportDrawMode, owner?: 'export' | 'site') => void;
  setSelection: (bbox: MosaicBBox, polygon: number[][] | null) => void;
  setElevGridTarget: (n: number) => void;
  updateJob: (key: ExportJobKey, patch: Partial<ExportJobState>) => void;
  resetJob: (key: ExportJobKey) => void;
  reset: () => void;
}

function revokeJobUrls(job: ExportJobState): void {
  for (const f of job.files) URL.revokeObjectURL(f.url);
}

export const useRegionExportStore = create<RegionExportState>((set, get) => ({
  selectionOwner: 'export',
  drawMode: "off",
  bbox: null,
  polygon: null,
  elevGridTarget: 45,
  jobs: { elevation: IDLE_JOB, roads: IDLE_JOB, adminBoundaries: IDLE_JOB },

  setDrawMode: (drawMode, owner = 'export') =>
    set(drawMode !== "off" ? { drawMode, bbox: null, polygon: null, selectionOwner: owner } : { drawMode }),
  setSelection: (bbox, polygon) => {
    // 新选区落定后，上一个选区的导出结果（如果有）已经不对应当前范围了——
    // 全部收回 object URL 并回到 idle，避免面板残留旧选区的下载按钮/要素计数，
    // 用户误以为那是当前选区的数据。
    const { jobs } = get();
    for (const key of Object.keys(jobs) as ExportJobKey[]) revokeJobUrls(jobs[key]);
    set({
      bbox, polygon, drawMode: "off",
      jobs: { elevation: IDLE_JOB, roads: IDLE_JOB, adminBoundaries: IDLE_JOB },
    });
  },
  setElevGridTarget: (elevGridTarget) => set({ elevGridTarget }),
  updateJob: (key, patch) => set((s) => ({ jobs: { ...s.jobs, [key]: { ...s.jobs[key], ...patch } } })),
  resetJob: (key) => {
    revokeJobUrls(get().jobs[key]);
    set((s) => ({ jobs: { ...s.jobs, [key]: IDLE_JOB } }));
  },
  reset: () => {
    const { jobs } = get();
    for (const key of Object.keys(jobs) as ExportJobKey[]) revokeJobUrls(jobs[key]);
    set({
      drawMode: "off", bbox: null, polygon: null, selectionOwner: 'export',
      jobs: { elevation: IDLE_JOB, roads: IDLE_JOB, adminBoundaries: IDLE_JOB },
    });
  },
}));
