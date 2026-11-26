/**
 * 统一通知中心：项目里所有临时提示（图层加载失败、Overpass 查询失败、图层过多等）都推到这里，
 * 由右下角 NoticeStack 统一以滑入横幅显示，不再各自在画面中下方画一个小条。
 *
 * - push：同 id 只更新内容，不重复弹出、不重复响铃；新 id 才响提示音。
 * - dismiss：先标记 leaving 播放滑出动画，动画结束后由 NoticeStack 调 remove 真正移除。
 */
import { create } from "zustand";
import { playCue, type SoundCue } from "../utils/sound";

export type NoticeTone = "info" | "warn" | "error" | "alert";

export interface Notice {
  id: string;
  tone: NoticeTone;
  /** 警报类型（tone=alert 时决定强调色与音型），如 conflict / disaster。 */
  kind?: string;
  title: string;
  body?: string;
  /** 来源标注，如「ACLED」「红绿灯位置」。 */
  source?: string;
  /** 自动关闭毫秒数；0 表示不自动关闭。默认 10 秒。 */
  autoCloseMs?: number;
  action?: { label: string; run: () => void };
  createdAt: number;
  leaving?: boolean;
}

export type NoticeInput = Omit<Notice, "createdAt" | "leaving"> & { silent?: boolean };

export const NOTICE_AUTO_CLOSE_MS = 10_000;
export const NOTICE_MAX = 5;

interface NoticeState {
  notices: Notice[];
  push: (n: NoticeInput) => void;
  dismiss: (id: string) => void;
  remove: (id: string) => void;
  clear: () => void;
}

function cueFor(n: NoticeInput): SoundCue {
  if (n.tone === "alert") return (n.kind as SoundCue) || "breaking";
  return n.tone === "error" ? "error" : "notice";
}

export const useNoticeStore = create<NoticeState>((set, get) => ({
  notices: [],
  push: (input) => {
    const { silent, ...n } = input;
    const existing = get().notices.find((x) => x.id === n.id);
    if (existing && !existing.leaving) {
      set({ notices: get().notices.map((x) => (x.id === n.id ? { ...x, ...n } : x)) });
      return;
    }
    const next: Notice = { autoCloseMs: NOTICE_AUTO_CLOSE_MS, ...n, createdAt: Date.now() };
    const rest = get().notices.filter((x) => x.id !== n.id);
    // 超过上限时把最旧的标记为离场（仍走滑出动画）
    const live = rest.filter((x) => !x.leaving);
    const overflow = live.length >= NOTICE_MAX ? new Set(live.slice(0, live.length - NOTICE_MAX + 1).map((x) => x.id)) : new Set<string>();
    set({ notices: [...rest.map((x) => (overflow.has(x.id) ? { ...x, leaving: true } : x)), next] });
    if (!silent) playCue(cueFor(input));
  },
  dismiss: (id) => set({ notices: get().notices.map((x) => (x.id === id ? { ...x, leaving: true } : x)) }),
  remove: (id) => set({ notices: get().notices.filter((x) => x.id !== id) }),
  clear: () => set({ notices: [] }),
}));

/** 便捷函数：在非组件代码里推通知。 */
export const pushNotice = (n: NoticeInput) => useNoticeStore.getState().push(n);
export const dismissNotice = (id: string) => useNoticeStore.getState().dismiss(id);
