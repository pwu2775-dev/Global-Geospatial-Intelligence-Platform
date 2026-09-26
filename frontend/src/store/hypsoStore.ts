/** 分层设色地形（terrain-hypsometric）的显示设置：配色方案、透明度、是否给海底上色。 */
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { SchemeId } from "../utils/hypsometric";

export const HYPSO_LAYER_ID = "terrain-hypsometric";

interface State {
  scheme: SchemeId;
  opacity: number;
  ocean: boolean;
  setScheme: (s: SchemeId) => void;
  setOpacity: (v: number) => void;
  setOcean: (v: boolean) => void;
}

export const useHypsoStore = create<State>()(persist((set) => ({
  scheme: "classic", opacity: 0.65, ocean: false,
  setScheme: (scheme) => set({ scheme }),
  setOpacity: (opacity) => set({ opacity }),
  setOcean: (ocean) => set({ ocean }),
}), { name: "ggip-hypso", version: 1 }));
