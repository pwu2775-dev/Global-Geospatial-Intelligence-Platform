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
  /** 切到「密钥」面板后要滚动定位的分组（如 "ai-connections"）；密钥面板消费后置回 null，不持久化。 */
  keysAnchor: string | null;
  /** 「问 AI」：其他面板请求在智能体对话里预填的问题（含上下文）；对话页签消费后置回 null，不持久化。 */
  agentPrompt: string | null;
  /**
   * 请求播放首次启动指引；FirstRunTour 消费后置回 false，不持久化。
   * "auto"：声明确认后接续播放，已看过（或有新增步骤）时按已看版本决定播哪些；
   * "full"：「关于」里点重看，无视已看记录播完整指引，且不改动已看记录。
   */
  tourPending: false | "auto" | "full";
}

export const useUIStore = create<UIState>()(persist((set) => ({
  view: "landing",
  setView: (view) => set({ view }),
  sidebarTab: null,
  keysAnchor: null,
  agentPrompt: null,
  tourPending: false,
}), {
  name: "ggip-ui-settings",
  version: 1,
  // sidebarTab 是一次性跨组件请求，不持久化（否则刷新后又被拉回旧 Tab）
  partialize: (s) => ({ view: s.view }),
}));
