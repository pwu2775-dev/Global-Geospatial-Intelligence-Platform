/**
 * 航天面板内部跨页签联动——极小的 UI 状态 store。
 *
 * 场景一：科研分区（ResearchSites）的在轨望远镜详情点「发射场详情」按钮，
 * 切换 SpacePanel 到「发射场/回收场」页签并自动展开对应发射场卡片。
 * SpacePanel 订阅 focusSiteId 做页签切换，LaunchSites 订阅做卡片展开，
 * 展开后调用 clearSiteFocus 复位，避免重复触发。
 * 场景二：发射场详情点「查看本场全部历史发射」→ 切到「历史档案」页签，
 * 并把该场 nameEn 交给档案组件预置筛选（后端负责归一化到档案 site 名）。
 * 消费后由 clearArchiveSite 复位，同样避免重复触发。
 */

import { create } from "zustand";

interface SpaceUiState {
  focusSiteId: string | null;
  requestSiteDetail: (id: string) => void;
  clearSiteFocus: () => void;
  archiveSite: string | null;
  requestArchiveSite: (nameEn: string) => void;
  clearArchiveSite: () => void;
}

export const useSpaceUiStore = create<SpaceUiState>((set) => ({
  focusSiteId: null,
  requestSiteDetail: (id) => set({ focusSiteId: id }),
  clearSiteFocus: () => set({ focusSiteId: null }),
  archiveSite: null,
  requestArchiveSite: (nameEn) => set({ archiveSite: nameEn }),
  clearArchiveSite: () => set({ archiveSite: null }),
}));
