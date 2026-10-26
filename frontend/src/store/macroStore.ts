import { create } from "zustand";
import { persist } from "zustand/middleware";
export type MacroPage = "overview" | "region" | "compare" | "trend" | "watch" | "organizations" | "risks" | "livelihood" | "live" | "health" | "tech" | "education";
interface MacroState {
  open: boolean; country: string; page: MacroPage; watch: string[]; compare: string[]; pinned: string[];
  setOpen: (v: boolean) => void; setCountry: (v: string) => void; setPage: (v: MacroPage) => void;
  toggleWatch: (v: string) => void; toggleCompare: (v: string) => void; togglePinned: (v: string) => void;
}
export const useMacroStore = create<MacroState>()(persist((set) => ({
  open: false, country: "WLD", page: "overview", watch: [], compare: ["CHN", "USA", "DEU", "JPN"],
  pinned: ["gdp", "air_passengers", "container_teu", "renewables"],
  setOpen: open => set({ open }), setCountry: country => set({ country }), setPage: page => set({ page }),
  toggleWatch: code => set(s => ({ watch: s.watch.includes(code) ? s.watch.filter(c => c !== code) : [...s.watch, code] })),
  toggleCompare: code => set(s => ({ compare: s.compare.includes(code) ? s.compare.length > 2 ? s.compare.filter(c => c !== code) : s.compare : s.compare.length < 5 ? [...s.compare, code] : s.compare })),
  togglePinned: id => set(s => ({ pinned: s.pinned.includes(id) ? s.pinned.length > 1 ? s.pinned.filter(c => c !== id) : s.pinned : s.pinned.length < 6 ? [...s.pinned, id] : s.pinned })),
}), { name: "ggip-macro-settings", partialize: s => ({ country: s.country, page: s.page, watch: s.watch, compare: s.compare, pinned: s.pinned }) }));
