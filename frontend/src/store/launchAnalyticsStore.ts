/** 航天发射「统计与分析」浮窗工作台的 UI 状态（与 SolarWorkspace 同款极简 store）。 */

import { create } from "zustand";

export type AnalyticsTab = "overview" | "nations" | "types" | "success" | "topics";

/** 页签显示名在 i18n/catalogs/launchAnalyticsUi.ts 的 LAUNCH_TAB_TEXT，渲染期按 id 查。 */
export const ANALYTICS_TABS: readonly AnalyticsTab[] = [
  "overview", "nations", "types", "success", "topics",
];

interface LaunchAnalyticsState {
  open: boolean;
  tab: AnalyticsTab;
  /** 剔除星链/OneWeb/柯伊伯/千帆/国网等巨型星座任务（近三年约占总发射 1/3）。 */
  excludeMega: boolean;
  show: (tab?: AnalyticsTab) => void;
  close: () => void;
  setTab: (tab: AnalyticsTab) => void;
  setExcludeMega: (v: boolean) => void;
}

export const useLaunchAnalyticsStore = create<LaunchAnalyticsState>((set) => ({
  open: false,
  tab: "overview",
  excludeMega: false,
  show: (tab = "overview") => set({ open: true, tab }),
  close: () => set({ open: false }),
  setTab: (tab) => set({ tab }),
  setExcludeMega: (excludeMega) => set({ excludeMega }),
}));
