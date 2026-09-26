/** 标绘工具的瞬时 UI 状态（当前工具/待放军标/绘制中草稿），不持久化。 */
import { create } from "zustand";
import type { LngLat } from "./plotStore";
import { useMapStore } from "./mapStore";
import { useMosaicStore } from "./mosaicStore";
import { useRegionExportStore } from "./regionExportStore";

export type PlotTool = "off" | "symbol" | "text" | "line" | "polygon";

interface PlotUiState {
  panelOpen: boolean;
  tool: PlotTool;
  /** 待放置军标的 SIDC */
  sidc: string;
  label: string;
  color: string;
  arrow: boolean;
  dashed: boolean;
  draft: LngLat[];
  setPanelOpen: (v: boolean) => void;
  setTool: (t: PlotTool) => void;
  set: (p: Partial<Pick<PlotUiState, "sidc" | "label" | "color" | "arrow" | "dashed">>) => void;
  setDraft: (d: LngLat[]) => void;
}

export const usePlotUiStore = create<PlotUiState>((set) => ({
  panelOpen: false,
  tool: "off",
  sidc: "10031000001211000000",
  label: "",
  color: "#ffd24d",
  arrow: true,
  dashed: false,
  draft: [],
  setPanelOpen: (panelOpen) => set(panelOpen ? { panelOpen } : { panelOpen, tool: "off", draft: [] }),
  setTool: (tool) => {
    if (tool !== "off") {
      // 与测量/查询/拼接/区域导出互斥
      useMapStore.getState().setMeasureMode("off");
      useMapStore.getState().setQueryMode("off");
      useMosaicStore.getState().setDrawMode("off");
      useRegionExportStore.getState().setDrawMode("off");
    }
    set({ tool, draft: [] });
  },
  set: (p) => set(p),
  setDraft: (draft) => set({ draft }),
}));
