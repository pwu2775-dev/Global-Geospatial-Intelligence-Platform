/** 街景查看器浮窗状态（当前打开的影像 + 浮窗位置/尺寸，位置尺寸跨会话记忆）。 */

import { create } from "zustand";
import { persist } from "zustand/middleware";

export const PANEL_MIN_W = 320;
export const PANEL_MIN_H = 220;
export const PANEL_MAX_W = 1000;
export const PANEL_MAX_H = 800;

interface StreetviewState {
  openImageId: string | null;
  open: (imageId: string) => void;
  close: () => void;

  // 浮窗几何（null = 用默认锚点，即右下角）
  panelX: number | null;
  panelY: number | null;
  panelW: number;
  panelH: number;
  setPanelPos: (x: number, y: number) => void;
  setPanelSize: (w: number, h: number) => void;

  // 覆盖层渐进细分显示（仿 Google Earth 街景）：开启时低缩放级别把密集
  // 影像点合并显示为聚合点/序列线，放大后才细分为逐张可点击的精确点位；
  // 关闭时全程只显示精确点位图层（z14+ 才可见任何覆盖标记）。
  progressiveDetail: boolean;
  setProgressiveDetail: (v: boolean) => void;

  // 查看器右下角的当前位置小地图（可关闭）
  showMinimap: boolean;
  setShowMinimap: (v: boolean) => void;
}

export const useStreetviewStore = create<StreetviewState>()(
  persist(
    (set) => ({
      openImageId: null,
      open: (imageId) => set({ openImageId: imageId }),
      close: () => set({ openImageId: null }),

      panelX: null,
      panelY: null,
      panelW: 560,
      panelH: 460,
      setPanelPos: (panelX, panelY) => set({ panelX, panelY }),
      setPanelSize: (panelW, panelH) => set({ panelW, panelH }),

      progressiveDetail: true,
      setProgressiveDetail: (progressiveDetail) => set({ progressiveDetail }),

      showMinimap: true,
      setShowMinimap: (showMinimap) => set({ showMinimap }),
    }),
    {
      name: "ggip-streetview",
      // 只记住浮窗位置/尺寸/细分显示开关/小地图开关，不记住会话内正在查看的影像
      partialize: (s) => ({
        panelX: s.panelX, panelY: s.panelY, panelW: s.panelW, panelH: s.panelH,
        progressiveDetail: s.progressiveDetail, showMinimap: s.showMinimap,
      }),
    },
  ),
);
