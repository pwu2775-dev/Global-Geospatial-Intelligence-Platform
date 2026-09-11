import { create } from "zustand";
import type { Cbers4aScene } from "../types";

interface Cbers4aState {
  scenes: Cbers4aScene[];
  setScenes: (scenes: Cbers4aScene[]) => void;
}

export const useCbers4aStore = create<Cbers4aState>((set) => ({
  scenes: [],
  setScenes: (scenes) => set({ scenes }),
}));
