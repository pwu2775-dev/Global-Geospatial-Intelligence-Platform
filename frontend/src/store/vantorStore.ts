import { create } from "zustand";
import type { VantorAcquisition, VantorEvent } from "../types";

interface VantorState {
  events: VantorEvent[];
  setEvents: (events: VantorEvent[]) => void;
  selectedEventId: string | null;
  setSelectedEventId: (id: string | null) => void;
  acquisitions: VantorAcquisition[];
  setAcquisitions: (acquisitions: VantorAcquisition[]) => void;
  acquisitionsFailedCount: number | null;
  setAcquisitionsFailedCount: (count: number | null) => void;
}

export const useVantorStore = create<VantorState>((set) => ({
  events: [],
  setEvents: (events) => set({ events }),
  selectedEventId: null,
  setSelectedEventId: (selectedEventId) => set({ selectedEventId }),
  acquisitions: [],
  setAcquisitions: (acquisitions) => set({ acquisitions }),
  acquisitionsFailedCount: null,
  setAcquisitionsFailedCount: (acquisitionsFailedCount) => set({ acquisitionsFailedCount }),
}));
