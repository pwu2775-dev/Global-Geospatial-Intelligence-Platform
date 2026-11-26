/**
 * 「本地数据」store：数据集清单、下载进度轮询、更新检查、删除。
 * 不持久化——磁盘状态以后端为准，每次打开面板重新拉取。
 */
import { create } from "zustand";
import apiClient from "../api/client";
import type { DatasetProgress, LocalDataset, UpdateCheck } from "../utils/globalClimate/types";
import { fill, textOf } from "../i18n/catalog";
import { P6D_MISC_TEXT } from "../i18n/catalogs/p6dMisc";
import { currentLanguage } from "../i18n/store";

const tx = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6D_MISC_TEXT[id], "p6dMisc", id);
  return v ? fill(s, v) : s;
};

/** 从 axios 错误里取后端 detail，取不到再退回 message，不吞错 */
export function errText(e: unknown, fallback = tx("localRequestFailed")): string {
  const err = e as { response?: { data?: { detail?: unknown } }; message?: string };
  const d = err?.response?.data?.detail;
  if (typeof d === "string" && d) return d;
  if (d && typeof d === "object") return JSON.stringify(d);
  return err?.message || fallback;
}

const POLL_MS = 1000;
/** 轮询定时器放模块级：按 id 防重复，组件卸载时统一清理 */
const timers: Record<string, ReturnType<typeof setTimeout>> = {};

/** 「按区域下载」的请求体。bbox 为 [w,s,e,n]；polygon 只影响高程裁切。 */
export interface RegionRequest {
  data_type: "admin" | "admin_tdt" | "roads" | "elevation";
  bbox: [number, number, number, number];
  polygon?: number[][] | null;
  place?: string | null;
}

interface LocalDataState {
  datasets: LocalDataset[];
  loading: boolean;
  error: string | null;
  progress: Record<string, DatasetProgress>;
  checking: Record<string, boolean>;
  /** 单个数据集的动作错误(下载/检查/删除失败)，按 id 展示在卡片上 */
  itemError: Record<string, string>;
  load: () => Promise<void>;
  download: (id: string) => Promise<void>;
  createRegion: (payload: RegionRequest) => Promise<void>;
  check: (id: string) => Promise<void>;
  checkAll: () => Promise<void>;
  remove: (id: string) => Promise<void>;
  stopPolling: () => void;
  reset: () => void;
}

const ACTIVE = new Set(["downloading", "building"]);

export const useLocalDataStore = create<LocalDataState>((set, get) => {
  const setItemError = (id: string, msg: string | null) =>
    set((s) => {
      const next = { ...s.itemError };
      if (msg) next[id] = msg; else delete next[id];
      return { itemError: next };
    });

  const poll = (id: string) => {
    timers[id] = setTimeout(async () => {
      try {
        const { data } = await apiClient.get<DatasetProgress>(`/localdata/datasets/${id}/progress`);
        set((s) => ({ progress: { ...s.progress, [id]: data } }));
        if (ACTIVE.has(data.state)) { poll(id); return; }
        delete timers[id];
        if (data.state === "error") setItemError(id, data.error || tx("localDownloadFailed"));
        await get().load();
      } catch (e) {
        // 轮询失败不终止：展示错误后继续重试，避免一次网络抖动丢失进度
        setItemError(id, errText(e, tx("localProgressFailed")));
        poll(id);
      }
    }, POLL_MS);
  };

  return {
    datasets: [], loading: false, error: null, progress: {}, checking: {}, itemError: {},

    async load() {
      set({ loading: true, error: null });
      try {
        const { data } = await apiClient.get<{ datasets: LocalDataset[] }>("/localdata/datasets");
        set({ datasets: data.datasets ?? [], loading: false });
        // 刷新后发现仍在进行的任务(例如页面重开)，自动续上轮询
        for (const d of data.datasets ?? []) if (ACTIVE.has(d.state) && !timers[d.id]) poll(d.id);
      } catch (e) {
        set({ loading: false, error: errText(e, tx("localLoadListFailed")) });
      }
    },

    async download(id) {
      if (timers[id]) return; // 已在轮询：防重复启动
      setItemError(id, null);
      try {
        await apiClient.post(`/localdata/datasets/${id}/download`);
        set((s) => ({
          datasets: s.datasets.map((d) => (d.id === id ? { ...d, state: "downloading" } : d)),
        }));
        if (!timers[id]) poll(id);
      } catch (e) {
        setItemError(id, errText(e, tx("localStartDownloadFailed")));
      }
    },

    async createRegion(payload) {
      set({ error: null });
      try {
        const { data } = await apiClient.post<{ id: string }>("/localdata/regions", payload);
        setItemError(data.id, null);
        if (!timers[data.id]) poll(data.id);
        // 后端的 _start 会先落一份 meta，所以 load() 之后这张卡片就会以"下载中"出现
        await get().load();
      } catch (e) {
        set({ error: errText(e, tx("localCreateRegionFailed")) });
      }
    },

    async check(id) {
      if (get().checking[id]) return;
      set((s) => ({ checking: { ...s.checking, [id]: true } }));
      setItemError(id, null);
      try {
        const { data } = await apiClient.post<UpdateCheck>(`/localdata/datasets/${id}/check`);
        set((s) => ({
          datasets: s.datasets.map((d) => d.id === id
            ? { ...d, update_available: data.update_available, last_checked_at: data.checked_at } : d),
        }));
      } catch (e) {
        setItemError(id, errText(e, tx("localCheckFailed")));
      } finally {
        set((s) => ({ checking: { ...s.checking, [id]: false } }));
      }
    },

    async checkAll() {
      const ids = get().datasets.filter((d) => d.exists).map((d) => d.id);
      await Promise.all(ids.map((id) => get().check(id)));
    },

    async remove(id) {
      setItemError(id, null);
      try {
        const { data } = await apiClient.delete<LocalDataset>(`/localdata/datasets/${id}`);
        set((s) => ({ datasets: s.datasets.map((x) => (x.id === data.id ? data : x)) }));
      } catch (e) {
        setItemError(id, errText(e, tx("localDeleteFailed")));
      }
    },

    stopPolling() {
      for (const k of Object.keys(timers)) { clearTimeout(timers[k]); delete timers[k]; }
    },

    reset() {
      get().stopPolling();
      set({ datasets: [], loading: false, error: null, progress: {}, checking: {}, itemError: {} });
    },
  };
});
