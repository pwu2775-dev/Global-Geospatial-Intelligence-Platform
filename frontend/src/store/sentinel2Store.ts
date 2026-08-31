import { create } from "zustand";
import type { Sentinel2Scene } from "../types";

interface Sentinel2State {
  scenes: Sentinel2Scene[];
  setScenes: (scenes: Sentinel2Scene[]) => void;
}

export const useSentinel2Store = create<Sentinel2State>((set) => ({
  scenes: [],
  setScenes: (scenes) => set({ scenes }),
}));
