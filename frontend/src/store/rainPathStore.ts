/**
 * 雨滴流向（terrain-rainpath）：右键"雨滴流向何处"→ 后端 NDJSON 流（/terrain/rain-path/stream）
 * 依次推送 进度(取 DEM → 沿地形追踪[含部分路径] → 河流湖库 → 行政区) → 路径结果 → 水体/行政区上下文。
 * 用 AbortController + 递增序号丢弃过期请求；不持久化。
 * 结果是 DEM 自然地形推算，不含管网/水渠/大坝，仅作示意。
 */

import { create } from "zustand";
import { textOf } from "../i18n/catalog";
import { P6D_ANALYSIS_TEXT } from "../i18n/catalogs/p6dAnalysis";
import { currentLanguage } from "../i18n/store";
import type { Language } from "../i18n/types";
import apiClient from "../api/client";
import { useMapStore } from "./mapStore";

export const RAINPATH_LAYER_ID = "terrain-rainpath";

export interface RainPathResult {
  coords: [number, number, number][]; // lon, lat, elev_m
  length_km: number; start_elev_m: number; end_elev_m: number; drop_m: number;
  steps: number; pits_crossed: number; stop: string; stop_text: string;
  start: { lon: number; lat: number; elev_m: number };
  dem: { source: string; zoom: number; tiles: number };
  caveat: string;
  /** 混合追踪：DEM 下坡段与 OSM 河道段（下标指向 coords，首尾相接） */
  segments?: { mode: "dem" | "river"; start: number; end: number; names: string[] }[];
  river_km?: number; dem_km?: number; river_source?: string | null; notes?: string[];
}
export interface RainWaterRow { name: string; kind: string; from_km: number; to_km: number }
export interface RainContext {
  rivers: RainWaterRow[]; waters?: RainWaterRow[];
  admin: { name: string; lon: number; lat: number }[];
  notes: string[]; attribution?: string; caveat?: string;
  hydrology?: RainHydrology | null;
}
export interface RainHydrology {
  discharge: { km: number; lon: number; lat: number; current: number; past_mean: number; forecast_max: number | null }[];
  sst: { value: number; unit: string } | null;
  notes: string[]; source?: string; caveat?: string;
}

export type RainStage = "dem" | "trace" | "rivers" | "admin" | "done";
export interface RainProgress {
  stage: RainStage; steps: number; tiles: number; km: number; elev: number | null; startElev: number | null;
  waterDone: boolean; adminDone: number; adminTotal: number; traceDone: boolean; text: string;
  /** 后端给出的追踪完成度估算 0–1（DEM 段按下降高程，河道段按已流长度），缺省则前端自己估 */
  frac: number | null;
}

export const STAGE_LABELS: { key: RainStage; label: string }[] = [
  { key: "dem", label: "取高程" }, { key: "trace", label: "追踪流路" }, { key: "rivers", label: "河流湖库" }, { key: "admin", label: "行政区" },
];

const STAGE_KEY: Record<RainStage, string> = {
  dem: "rainStageDem", trace: "rainStageTrace", rivers: "rainStageRivers", admin: "rainStageAdmin", done: "rainProgressDone",
};

const tx = (id: string, lang: Language = currentLanguage()): string =>
  textOf(lang, P6D_ANALYSIS_TEXT[id], "p6dAnalysis", id);

export function stageLabel(stage: RainStage, lang: Language = currentLanguage()): string {
  return tx(STAGE_KEY[stage], lang);
}

const emptyProgress = (lang: Language = currentLanguage()): RainProgress => ({
  stage: "dem", steps: 0, tiles: 0, km: 0, elev: null, startElev: null,
  waterDone: false, adminDone: 0, adminTotal: 0, traceDone: false, text: tx("rainProgressDem", lang), frac: null,
});

/** 估算总进度 0–100：追踪阶段按"已下降高程/总应下降高程"（终点≈海平面）估算，后两阶段按完成度。 */
export function progressPct(p: RainProgress): number {
  if (p.stage === "done") return 100;
  if (!p.traceDone) {
    if (p.stage === "dem") return 3;
    if (p.frac != null) return 5 + 60 * Math.max(0, Math.min(0.98, p.frac));
    const f = p.startElev != null && p.startElev > 5 && p.elev != null
      ? (p.startElev - p.elev) / p.startElev : Math.min(1, p.steps / 3000);
    return 5 + 60 * Math.max(0, Math.min(0.98, f));
  }
  const water = p.waterDone ? 15 : 0;
  const admin = p.adminTotal > 0 ? 17 * Math.min(1, p.adminDone / p.adminTotal) : 0;
  return Math.min(99, 67 + water + admin);
}

interface State {
  origin: { lon: number; lat: number } | null;
  result: RainPathResult | null;
  partial: [number, number, number][] | null;
  context: RainContext | null;
  progress: RainProgress | null;
  loading: boolean;
  ctxLoading: boolean;
  error: string | null;
  panelOpen: boolean;
  /** 剖面悬停的路径点下标（地图上同步画一个标记） */
  hover: number | null;
  seq: number;
  request: (lon: number, lat: number) => Promise<void>;
  clear: () => void;
  setPanelOpen: (v: boolean) => void;
  setHover: (i: number | null) => void;
}

/** 逐行读取 NDJSON 流，遇到完整的一行就回调；返回时流已读完。 */
export async function readNdjson(
  reader: { read: () => Promise<{ done: boolean; value?: Uint8Array }> },
  onEvent: (e: Record<string, unknown>) => void,
): Promise<void> {
  const dec = new TextDecoder();
  let buf = "";
  const flush = (line: string) => {
    if (!line.trim()) return;
    try { onEvent(JSON.parse(line)); } catch { /* 忽略损坏行 */ }
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (value) buf += dec.decode(value, { stream: !done });
    let nl = buf.indexOf("\n");
    while (nl >= 0) { flush(buf.slice(0, nl)); buf = buf.slice(nl + 1); nl = buf.indexOf("\n"); }
    if (done) { flush(buf); return; }
  }
}

/** 河名去重：同名河段只保留首次出现（顺序 = 流向），用于摘要展示。 */
export function uniqueRivers(rivers: RainWaterRow[]): RainWaterRow[] {
  const seen = new Set<string>();
  return rivers.filter((r) => (seen.has(r.name) ? false : (seen.add(r.name), true)));
}

let controller: AbortController | null = null;

export const useRainPathStore = create<State>((set, get) => ({
  origin: null, result: null, partial: null, context: null, progress: null,
  loading: false, ctxLoading: false, error: null, panelOpen: false, hover: null, seq: 0,
  setPanelOpen: (panelOpen) => set({ panelOpen }),
  setHover: (hover) => set({ hover }),
  request: async (lon, lat) => {
    controller?.abort();
    controller = new AbortController();
    const seq = get().seq + 1;
    set({ seq, origin: { lon, lat }, loading: true, ctxLoading: false, error: null, result: null, partial: null, context: null,
      progress: emptyProgress(), panelOpen: true, hover: null });
    const ms = useMapStore.getState();
    if (!ms.activeLayerIds.has(RAINPATH_LAYER_ID)) ms.toggleLayer(RAINPATH_LAYER_ID);
    const alive = () => get().seq === seq;
    const patch = (p: Partial<RainProgress>) => set((s) => (s.seq === seq && s.progress ? { progress: { ...s.progress, ...p } } : {}));
    const base = String(apiClient.defaults.baseURL ?? "/api/v1").replace(/\/$/, "");
    try {
      const resp = await fetch(`${base}/terrain/rain-path/stream?lon=${lon}&lat=${lat}`, { signal: controller.signal });
      if (!resp.ok || !resp.body) throw new Error(`HTTP ${resp.status}`);
      await readNdjson(resp.body.getReader() as never, (e) => {
        if (!alive()) return;
        const type = e.type as string;
        if (type === "progress") {
          const stage = e.stage as RainStage;
          if (stage === "trace") {
            patch({ stage: "trace", steps: e.steps as number, tiles: e.tiles as number, km: e.km as number,
              elev: (e.elev as number | null) ?? null, startElev: e.start_elev as number, frac: (e.frac as number | undefined) ?? null, text: (e.text as string) ?? tx("rainProgressTrace") });
            if (Array.isArray(e.coords)) set({ partial: e.coords as [number, number, number][] });
          } else if (stage === "rivers") {
            if (e.done) patch({ waterDone: true }); else patch({ stage: "rivers", text: (e.text as string) ?? tx("rainProgressRivers") });
          } else if (stage === "admin") {
            patch({ adminDone: (e.done_n as number) ?? 0, adminTotal: (e.total as number) ?? 0,
              ...(e.done ? {} : { stage: "admin" as RainStage, text: (e.text as string) ?? tx("rainProgressAdmin") }) });
          } else if (stage === "dem") patch({ stage: "dem", text: (e.text as string) ?? tx("rainProgressDem") });
        } else if (type === "result") {
          const { type: _t, ...rest } = e; void _t;
          set({ result: rest as unknown as RainPathResult, partial: null, loading: false, ctxLoading: true });
          patch({ traceDone: true, stage: "rivers", text: tx("rainProgressRiversFinal") });
        } else if (type === "context") {
          const { type: _t, ...rest } = e; void _t;
          set({ context: rest as unknown as RainContext, ctxLoading: false });
          patch({ stage: "done", waterDone: true, text: tx("rainProgressDone") });
        } else if (type === "error") {
          set({ error: (e.error as string) ?? tx("rainErrorTraceFailed"), loading: false, ctxLoading: false, progress: null, partial: null });
        }
      });
      if (alive() && get().loading) set({ loading: false, error: get().error ?? tx("rainErrorDisconnected"), progress: null });
      if (alive() && get().ctxLoading) set({ ctxLoading: false, context: { rivers: [], admin: [], notes: [tx("rainContextMissing")] } });
    } catch (e) {
      if ((e as { name?: string }).name === "AbortError" || !alive()) return;
      set({ loading: false, ctxLoading: false, progress: null, partial: null, error: (e as Error).message || tx("rainErrorRequestFailed") });
    }
  },
  clear: () => {
    controller?.abort();
    set((s) => ({ seq: s.seq + 1, origin: null, result: null, partial: null, context: null, progress: null,
      loading: false, ctxLoading: false, error: null, panelOpen: false, hover: null }));
  },
}));
