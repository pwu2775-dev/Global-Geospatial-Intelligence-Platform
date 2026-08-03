/** 顶层视图切换：登录页(首页) / 地图页。不持久化 → 每次进入默认显示首页。 */

import { create } from "zustand";

interface UIState {
  view: "landing" | "map";
  setView: (v: "landing" | "map") => void;
}

export const useUIStore = create<UIState>((set) => ({
  view: "landing",
  setView: (view) => set({ view }),
}));
