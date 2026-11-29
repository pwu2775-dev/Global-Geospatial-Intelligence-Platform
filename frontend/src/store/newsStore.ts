/**
 * 新闻面板的跨组件状态：国家筛选（地图图层点击 → 面板联动）与信源组开关。
 *
 * 组开关持久化在 localStorage（ggip-news-groups）：值为用户显式选择过的组集合，
 * 未选过的组不写进去——这时 /news 不带 groups 参数，由后端按 enabled_default 决定，
 * 目录更新默认值时无需迁移旧偏好。
 */
import { create } from "zustand";

export const NEWS_GROUPS_KEY = "ggip-news-groups";

export function readNewsGroups(): Record<string, boolean> | null {
  try {
    const raw = localStorage.getItem(NEWS_GROUPS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return Object.fromEntries(
      Object.entries(parsed).filter(([, v]) => typeof v === "boolean"),
    ) as Record<string, boolean>;
  } catch {
    return null;
  }
}

export function writeNewsGroups(groups: Record<string, boolean>): void {
  try {
    localStorage.setItem(NEWS_GROUPS_KEY, JSON.stringify(groups));
    window.dispatchEvent(new CustomEvent("ggip-news-groups"));
  } catch {
    /* 存储不可用时静默：只影响下次会话的默认值 */
  }
}

interface NewsStore {
  /** 按国家筛选（ISO2）；null 为不筛选 */
  countryFilter: string | null;
  setCountryFilter: (iso2: string | null) => void;
  /** 用户显式选择的信源组开关；null = 从未改过，跟随 enabled_default */
  groups: Record<string, boolean> | null;
  setGroups: (groups: Record<string, boolean>) => void;
  reloadGroups: () => void;
}

export const useNewsStore = create<NewsStore>((set) => ({
  countryFilter: null,
  setCountryFilter: (iso2) => set({ countryFilter: iso2 }),
  groups: readNewsGroups(),
  setGroups: (groups) => {
    writeNewsGroups(groups);
    set({ groups });
  },
  reloadGroups: () => set({ groups: readNewsGroups() }),
}));
