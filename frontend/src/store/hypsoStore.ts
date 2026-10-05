/** 分层设色地形（terrain-hypsometric）的显示设置：配色方案、透明度、是否给海底上色。 */
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { SchemeId } from "../utils/hypsometric";
import type { DemKind, DemMode } from "../utils/demSource";

export const HYPSO_LAYER_ID = "terrain-hypsometric";

interface State {
  scheme: SchemeId;
  opacity: number;
  ocean: boolean;
  /** 高程源：auto=视野内有 Mapterhorn 高精度覆盖就用它，否则 AWS；aws=一律 AWS */
  demMode: DemMode;
  /** 当前实际在用的高程源（运行时状态，不持久化），供面板显示 */
  activeDem: DemKind;
  setScheme: (s: SchemeId) => void;
  setOpacity: (v: number) => void;
  setOcean: (v: boolean) => void;
  setDemMode: (m: DemMode) => void;
  setActiveDem: (k: DemKind) => void;
}

export const useHypsoStore = create<State>()(persist((set) => ({
  scheme: "classic", opacity: 0.65, ocean: false, demMode: "auto", activeDem: "aws",
  setScheme: (scheme) => set({ scheme }),
  setOpacity: (opacity) => set({ opacity }),
  setOcean: (ocean) => set({ ocean }),
  setDemMode: (demMode) => set({ demMode }),
  setActiveDem: (activeDem) => set({ activeDem }),
}), {
  name: "ggip-hypso", version: 2,
  partialize: ({ scheme, opacity, ocean, demMode }) => ({ scheme, opacity, ocean, demMode }),
  migrate: (old) => ({ demMode: "auto", ...(old as object) }) as never,
}));
