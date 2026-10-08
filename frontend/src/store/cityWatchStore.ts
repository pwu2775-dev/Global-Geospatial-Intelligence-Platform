import { create } from "zustand";
import { persist } from "zustand/middleware";
import { MAX_WATCH_CITIES, normalizeCityIds, CITY_BY_ID } from "../utils/cityWatch";

interface CityWatchState {
  selectedIds: string[];
  enabled: boolean;
  toggleCity(id: string): void;
  setEnabled(enabled: boolean): void;
}
export const useCityWatchStore = create<CityWatchState>()(persist((set) => ({
  selectedIds: [],
  enabled: true,
  toggleCity: (id) => {
    if (!Object.prototype.hasOwnProperty.call(CITY_BY_ID, id)) return;
    set(s => ({ selectedIds: s.selectedIds.includes(id) ? s.selectedIds.filter(x => x !== id) : s.selectedIds.length < MAX_WATCH_CITIES ? [...s.selectedIds, id] : s.selectedIds }));
  },
  setEnabled: (enabled) => set({ enabled }),
}), {
  name: "ggip-city-watch", version: 1,
  partialize: s => ({ selectedIds: s.selectedIds, enabled: s.enabled }),
  merge: (raw, current) => {
    const saved = raw as Partial<CityWatchState> | null;
    return { ...current, selectedIds: normalizeCityIds(saved?.selectedIds), enabled: typeof saved?.enabled === "boolean" ? saved.enabled : true };
  },
}));
