/**
 * 顶层视图切换：登录页(首页) / 数据源与覆盖页 / 地图页。
 *
 * 持久化 view：此前不持久化，进过地图后刷新页面会退回首页——而 mapStore 里的
 * 视角/图层开关/底图等设置全都持久化了，唯独这个"是否已经进入过地图"的状态
 * 没存，导致误刷新一次就要重新点「进入地图」再等地图重建，体验很突兀。
 *
 * "sources"（数据源与覆盖）不持久化跨刷新的意义不大（不像地图那样重建成本高），
 * 但复用同一份 view 状态机简单一致，刷新后退回 sources 也无妨。
 */

import { create } from "zustand";
import { persist } from "zustand/middleware";

interface UIState {
  view: "landing" | "map" | "sources";
  setView: (v: "landing" | "map" | "sources") => void;
  /** 外部组件（如地图右键「查看详情」）请求侧栏切到的 Tab；侧栏消费后立即置回 null。 */
  sidebarTab: string | null;
}

export const useUIStore = create<UIState>()(persist((set) => ({
  view: "landing",
  setView: (view) => set({ view }),
  sidebarTab: null,
}), {
  name: "ggip-ui-settings",
  version: 1,
  // sidebarTab 是一次性跨组件请求，不持久化（否则刷新后又被拉回旧 Tab）
  partialize: (s) => ({ view: s.view }),
}));
