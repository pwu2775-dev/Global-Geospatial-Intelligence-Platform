/** 外观/主题设置（全局，持久化）。通过覆盖 index.css 的设计变量实现换肤。 */

import { create } from "zustand";
import { persist } from "zustand/middleware";

export type ThemeMode = "dark" | "light";
export type FontChoice = "default" | "sans" | "mono" | "serif";

export const DEFAULTS = {
  theme: "dark" as ThemeMode,
  accent: "#44ff88",
  font: "default" as FontChoice,
  zoom: 100,
  modalFx: true,
};

export const ACCENT_PRESETS: { name: string; c: string }[] = [
  { name: "磷光绿", c: "#44ff88" },
  { name: "青蓝", c: "#3b82f6" },
  { name: "琥珀", c: "#ffb020" },
  { name: "品红", c: "#ff4d8d" },
  { name: "青绿", c: "#22d3d3" },
  { name: "紫", c: "#a97bff" },
];

export const FONT_LABELS: { id: FontChoice; name: string }[] = [
  { id: "default", name: "默认" },
  { id: "sans", name: "无衬线" },
  { id: "mono", name: "等宽" },
  { id: "serif", name: "衬线" },
];

// 亮色主题：覆盖近黑面板配色为浅色（地图底图仍由用户在「底图」中自选）
export const LIGHT_VARS: Record<string, string> = {
  "--bg": "#eef1f5",
  "--bg-secondary": "#e4e8ee",
  "--surface": "#ffffff",
  "--surface-hover": "#e8ecf2",
  "--surface-active": "#d9e2f5",
  "--border": "#738093",
  "--border-strong": "#657387",
  "--border-subtle": "#c3cbd6",
  "--text": "#141821",
  "--text-secondary": "#2f3742",
  "--text-dim": "#586170",
  "--text-muted": "#526071",
  "--text-faint": "#566274",
  "--accent": "#1b2330",
  "--bg-1": "rgba(255,255,255,0.94)",
  "--bg-2": "#f3f5f9",
  "--bg-active": "rgba(0,0,0,0.05)",
  "--overlay-light": "rgba(0,0,0,0.04)",
  "--overlay-medium": "rgba(0,0,0,0.09)",
  "--shadow": "0 4px 20px rgba(20,30,50,0.18)",
  "--shadow-sm": "0 1px 6px rgba(20,30,50,0.14)",
  "--panel-bg": "#fafbfd",
  "--status-bg": "rgba(248,250,253,0.97)",
  "--control-track": "#c6cdd8",
  "--scrollbar": "#8995a6",
  "--scrollbar-hover": "#657387",
  "--on-accent": "#ffffff",
  "--critical": "#b42332",
  "--red": "#b42332",
  "--high": "#984400",
  "--elevated": "#805000",
  "--amber": "#805000",
  "--yellow": "#805000",
  "--normal": "#216c3b",
  "--info": "#245caa",
  "--accent-cyan": "#245caa",
  "--border-2": "#738093",
};

export const FONT_VARS: Record<FontChoice, string | null> = {
  default: null,
  sans: "'PingFang SC','Microsoft YaHei UI','Segoe UI',system-ui,-apple-system,sans-serif",
  mono: "'Cascadia Code','JetBrains Mono','Consolas','Microsoft YaHei',monospace",
  serif: "Georgia,'Times New Roman','Songti SC','SimSun',serif",
};

// 运行时会写入/清除的全部变量（切回默认时统一清空）
export const MANAGED_VARS = [
  ...Object.keys(LIGHT_VARS),
  "--live", "--green", "--accent-hi", "--accent-dim", "--font-body",
];

interface AppearanceState {
  theme: ThemeMode;
  accent: string;
  font: FontChoice;
  zoom: number;
  modalFx: boolean;
  setTheme: (t: ThemeMode) => void;
  setAccent: (c: string) => void;
  setFont: (f: FontChoice) => void;
  setZoom: (z: number) => void;
  setModalFx: (v: boolean) => void;
  reset: () => void;
}

export const useAppearanceStore = create<AppearanceState>()(
  persist(
    (set) => ({
      ...DEFAULTS,
      setTheme: (theme) => set({ theme }),
      setAccent: (accent) => set({ accent }),
      setFont: (font) => set({ font }),
      setZoom: (zoom) => set({ zoom }),
      setModalFx: (modalFx) => set({ modalFx }),
      reset: () => set({ ...DEFAULTS }),
    }),
    { name: "ggip-appearance" },
  ),
);
