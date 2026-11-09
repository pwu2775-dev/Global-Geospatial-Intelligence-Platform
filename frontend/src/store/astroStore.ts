/** 航天「天文观测」浮窗工作台的 UI 状态（与 SolarWorkspace / LaunchAnalytics 同款极简 store）。 */

import { create } from "zustand";

export type AstroTab = "today" | "planets" | "series" | "sites";

export const ASTRO_TABS: readonly [AstroTab, string][] = [
  ["today", "今日天象"], ["planets", "行星天象"], ["series", "时序统计"], ["sites", "台址光污染"],
];

interface AstroState {
  open: boolean;
  tab: AstroTab;
  /** 从入口按钮打开，可指定直接落到某个分区。 */
  show: (tab?: AstroTab) => void;
  close: () => void;
  setTab: (tab: AstroTab) => void;
}

export const useAstroStore = create<AstroState>((set) => ({
  open: false,
  tab: "today",
  show: (tab = "today") => set({ open: true, tab }),
  close: () => set({ open: false }),
  setTab: (tab) => set({ tab }),
}));
