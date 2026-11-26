/** 航天「天文观测」浮窗工作台的 UI 状态（与 SolarWorkspace / LaunchAnalytics 同款极简 store）。 */

import { create } from "zustand";
import { textOf } from "../i18n/catalog";
import { P6D_ANALYSIS_TEXT } from "../i18n/catalogs/p6dAnalysis";
import { currentLanguage } from "../i18n/store";
import type { Language } from "../i18n/types";

export type AstroTab = "today" | "planets" | "series" | "sites";

export const ASTRO_TABS: readonly [AstroTab, string][] = [
  ["today", "今日天象"], ["planets", "行星天象"], ["series", "时序统计"], ["sites", "台址光污染"],
];

const ASTRO_TAB_KEY: Record<AstroTab, string> = {
  today: "astroTabToday", planets: "astroTabPlanets", series: "astroTabSeries", sites: "astroTabSites",
};

export function astroTabs(lang: Language = currentLanguage()): readonly [AstroTab, string][] {
  return ASTRO_TABS.map(([id, label]) => {
    const key = ASTRO_TAB_KEY[id];
    return [id, textOf(lang, P6D_ANALYSIS_TEXT[key], "p6dAnalysis", key, label)] as [AstroTab, string];
  });
}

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
