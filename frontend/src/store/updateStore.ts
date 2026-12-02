/**
 * 检查更新的运行时状态（不持久化）与「自动检查」的本地偏好。
 * 自动检查：启动后延迟几秒静默查一次，24 小时内不重复；有新版只出标记，不弹窗。
 */
import { create } from "zustand";
import { appUpdateApi, type UpdateCheck, type UpdateInfo, type UpdateProgress } from "../api/appUpdate";

const LS_LAST = "ggip-update-last-check";
const LS_AUTO = "ggip-update-auto";
const DAY_MS = 24 * 3600 * 1000;

function lsGet(k: string): string | null { try { return localStorage.getItem(k); } catch { return null; } }
function lsSet(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* 隐私模式：本次会话内有效即可 */ } }

export function autoCheckEnabled(): boolean { return lsGet(LS_AUTO) !== "0"; }
export function setAutoCheckEnabled(on: boolean) { lsSet(LS_AUTO, on ? "1" : "0"); }
export function autoCheckDue(now = Date.now()): boolean {
  const last = Number(lsGet(LS_LAST)) || 0;
  return now - last >= DAY_MS;
}

interface UpdateStore {
  info: UpdateInfo | null;
  check: UpdateCheck | null;
  progress: UpdateProgress | null;
  checking: boolean;
  checkedAt: number | null;
  loadInfo: () => Promise<void>;
  runCheck: (force?: boolean) => Promise<void>;
  startDownload: () => Promise<void>;
  pollProgress: () => Promise<UpdateProgress | null>;
}

export const useUpdateStore = create<UpdateStore>((set, get) => ({
  info: null, check: null, progress: null, checking: false, checkedAt: null,
  loadInfo: async () => {
    if (get().info) return;
    try { set({ info: await appUpdateApi.info() }); } catch { /* 后端不可达：保持 null，界面显示「暂时无法检查」 */ }
  },
  runCheck: async (force = false) => {
    if (get().checking) return;
    set({ checking: true });
    try {
      const check = await appUpdateApi.check(force);
      lsSet(LS_LAST, String(Date.now()));
      set({ check, checkedAt: Date.now() });
    } catch {
      set({ check: { status: "unavailable", latest_version: null, notes: null, published_at: null, asset: null, can_auto_install: false }, checkedAt: Date.now() });
    } finally { set({ checking: false }); }
  },
  startDownload: async () => {
    await appUpdateApi.download();
    set({ progress: { state: "downloading", received: 0, total: get().check?.asset?.size ?? null, error: null } });
  },
  pollProgress: async () => {
    try { const progress = await appUpdateApi.progress(); set({ progress }); return progress; } catch { return null; }
  },
}));

/** 有可用的新版本（用于关于入口的小红点）。 */
export const selectUpdateAvailable = (s: UpdateStore) => s.check?.status === "available";
