import { create } from 'zustand';
export type SolarTab = 'realtime' | 'history' | 'events' | 'cycle' | 'daylight';
export const useSolarStore = create<{ open: boolean; tab: SolarTab; show: (tab?: SolarTab) => void; close: () => void; setTab: (tab: SolarTab) => void }>(set => ({
  open: false, tab: 'realtime', show: (tab = 'realtime') => set({ open: true, tab }), close: () => set({ open: false }), setTab: tab => set({ tab }),
}));
