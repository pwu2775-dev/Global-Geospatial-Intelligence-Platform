/** 外观/主题设置（全局，持久化）。通过覆盖 index.css 的设计变量实现换肤。 */

import { create } from "zustand";
import { persist } from "zustand/middleware";

export type ThemeMode = "dark" | "light";
export type FontChoice = "default" | "sans" | "mono" | "serif";
/** 动效：system = 跟随系统「减少动态效果」；full = 始终开启；reduced = 始终减少。 */
export type MotionMode = "system" | "full" | "reduced";
/** 界面风格：classic = 现有外观；tactical = 战术终端收敛版；hud = HUD 玻璃浮层版。只换视觉，不改功能。 */
export type UiStyle = "classic" | "tactical" | "hud";

/** 界面语言（与 i18n 的 Language 一致；这里单独声明避免 store 间循环依赖）。 */
export type UiLanguage = "zh-CN" | "en" | "ja";

export const DEFAULTS = {
  theme: "dark" as ThemeMode,
  /** 主题跟随系统亮暗（开启后系统切换会自动改 theme）。 */
  followSystemTheme: false,
  accent: "#44ff88",
  font: "default" as FontChoice,
  zoom: 100,
  modalFx: true,
  motion: "system" as MotionMode,
  uiStyle: "classic" as UiStyle,
};

export const ZOOM_MIN = 80, ZOOM_MAX = 130, ZOOM_STEP = 5;

export const ACCENT_PRESETS: { key: "green" | "blue" | "amber" | "magenta" | "teal" | "purple"; name: string; c: string }[] = [
  { key: "green", name: "磷光绿", c: "#44ff88" },
  { key: "blue", name: "青蓝", c: "#3b82f6" },
  { key: "amber", name: "琥珀", c: "#ffb020" },
  { key: "magenta", name: "品红", c: "#ff4d8d" },
  { key: "teal", name: "青绿", c: "#22d3d3" },
  { key: "purple", name: "紫", c: "#a97bff" },
];

export const FONT_LABELS: { id: FontChoice; name: string; hint: string }[] = [
  { id: "default", name: "默认", hint: "Noto Sans SC，圆润无锯齿" },
  { id: "sans", name: "系统", hint: "西文用系统界面字体，中文仍用 Noto Sans SC" },
  { id: "mono", name: "等宽", hint: "西文与数字等宽，终端质感" },
  { id: "serif", name: "衬线", hint: "Noto Serif SC 宋体风格" },
];

export const MOTION_LABELS: { id: MotionMode; name: string; hint: string }[] = [
  { id: "system", name: "跟随系统", hint: "系统开了「减少动态效果」时自动减少" },
  { id: "full", name: "完整", hint: "保留全部过渡与动画" },
  { id: "reduced", name: "减少", hint: "关闭过渡与动画，只保留必要的状态变化" },
];

export const UI_STYLE_LABELS: { id: UiStyle; name: string; hint: string }[] = [
  { id: "classic", name: "经典", hint: "现有外观：纯黑面板、等宽小字、直角贴边" },
  { id: "tactical", name: "战术终端", hint: "收敛版：冷调中性色、中文最小 11px、统一开关与分隔，布局不变" },
  { id: "hud", name: "HUD 浮层", hint: "地图铺满，顶栏、侧栏、详情和状态栏悬浮为半透明圆角面板" },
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

// 中文一律先走打包的 Noto 字体：系统的微软雅黑粗体 / 宋体在小字号下有点阵 hinting，笔画方正有锯齿
export const FONT_VARS: Record<FontChoice, string | null> = {
  default: null,
  sans: "'Segoe UI Variable Text','Segoe UI',system-ui,-apple-system,'Noto Sans SC Variable','PingFang SC','Microsoft YaHei UI',sans-serif",
  mono: "'Cascadia Code','JetBrains Mono','Consolas','Noto Sans SC Variable','PingFang SC','Microsoft YaHei UI',monospace",
  serif: "Georgia,'Times New Roman','Noto Serif SC Variable','Songti SC','Source Han Serif SC',serif",
};

/** 系统当前的亮暗偏好（无 matchMedia 时按暗色）。 */
export function systemTheme(): ThemeMode {
  try { return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark"; } catch { return "dark"; }
}

// 运行时会写入/清除的全部变量（切回默认时统一清空）
export const MANAGED_VARS = [
  ...Object.keys(LIGHT_VARS),
  "--live", "--green", "--accent-hi", "--accent-dim", "--font-body",
];

interface AppearanceState {
  theme: ThemeMode;
  followSystemTheme: boolean;
  accent: string;
  font: FontChoice;
  zoom: number;
  modalFx: boolean;
  motion: MotionMode;
  uiStyle: UiStyle;
  /** 手动选亮 / 暗会关闭「跟随系统」。 */
  setTheme: (t: ThemeMode) => void;
  /** 开启后立即按系统当前亮暗设置 theme；关闭则保持当前 theme。 */
  setFollowSystemTheme: (v: boolean) => void;
  setMotion: (m: MotionMode) => void;
  setUiStyle: (u: UiStyle) => void;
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
      setTheme: (theme) => set({ theme, followSystemTheme: false }),
      setFollowSystemTheme: (followSystemTheme) => set(followSystemTheme ? { followSystemTheme, theme: systemTheme() } : { followSystemTheme }),
      setMotion: (motion) => set({ motion }),
      setUiStyle: (uiStyle) => set({ uiStyle }),
      setAccent: (accent) => set({ accent }),
      setFont: (font) => set({ font }),
      setZoom: (zoom) => set({ zoom }),
      setModalFx: (modalFx) => set({ modalFx }),
      reset: () => set({ ...DEFAULTS }),
    }),
    { name: "ggip-appearance" },
  ),
);

// ── 外观配置的导出 / 导入（JSON，带版本号；导入时逐项校验，非法项丢弃并报告） ─────────────

export interface ExtraAppearanceFlags {
  globeAtmosphere: boolean; globeStarfield: boolean; globeAdvancedFx: boolean;
  mapillaryProgressiveDetail: boolean; solarBloom: boolean;
}
/** 三维视效 / 街景 / 太阳系泛光的出厂值（与 mapStore、streetviewStore、solarPrefs 的默认一致）。 */
export const EXTRA_DEFAULTS: ExtraAppearanceFlags = {
  globeAtmosphere: true, globeStarfield: true, globeAdvancedFx: false, mapillaryProgressiveDetail: true, solarBloom: true,
};

export interface AppearanceConfig {
  version: 1;
  theme: ThemeMode; followSystemTheme: boolean; accent: string; font: FontChoice; zoom: number; modalFx: boolean; motion: MotionMode;
  /** 界面风格（后加字段：旧配置没有它时按经典处理）。 */
  uiStyle: UiStyle;
  /** 界面语言（后加字段：旧配置没有它时按 zh-CN 处理）。 */
  language: UiLanguage;
  extra: ExtraAppearanceFlags;
}

export function buildAppearanceConfig(s: Pick<AppearanceState, "theme" | "followSystemTheme" | "accent" | "font" | "zoom" | "modalFx" | "motion" | "uiStyle">, extra: ExtraAppearanceFlags, language: UiLanguage = "zh-CN"): AppearanceConfig {
  return { version: 1, theme: s.theme, followSystemTheme: s.followSystemTheme, accent: s.accent.toLowerCase(), font: s.font, zoom: s.zoom, modalFx: s.modalFx, motion: s.motion, uiStyle: s.uiStyle, language, extra };
}

const HEX = /^#[0-9a-fA-F]{6}$/;
export function parseAppearanceConfig(text: string): { ok: true; config: AppearanceConfig; ignored: string[] } | { ok: false; error: "backupInvalidJson" | "backupInvalidObject" | "backupInvalidVersion" } {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, error: "backupInvalidJson" }; }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "backupInvalidObject" };
  const o = raw as Record<string, unknown>;
  if (o.version !== 1) return { ok: false, error: "backupInvalidVersion" };
  const ignored: string[] = [];
  const pick = <T,>(key: string, ok: (v: unknown) => boolean, fallback: T): T => {
    if (o[key] === undefined) return fallback;
    if (ok(o[key])) return o[key] as T;
    ignored.push(key); return fallback;
  };
  const bool = (v: unknown) => typeof v === "boolean";
  const extraIn = (o.extra && typeof o.extra === "object" ? o.extra : {}) as Record<string, unknown>;
  const extra = { ...EXTRA_DEFAULTS };
  for (const k of Object.keys(EXTRA_DEFAULTS) as (keyof ExtraAppearanceFlags)[]) {
    if (extraIn[k] === undefined) continue;
    if (bool(extraIn[k])) extra[k] = extraIn[k] as boolean; else ignored.push(`extra.${k}`);
  }
  const zoomRaw = pick<number>("zoom", (v) => typeof v === "number" && Number.isFinite(v), DEFAULTS.zoom);
  const zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(zoomRaw / ZOOM_STEP) * ZOOM_STEP));
  return {
    ok: true, ignored,
    config: {
      version: 1,
      theme: pick<ThemeMode>("theme", (v) => v === "dark" || v === "light", DEFAULTS.theme),
      followSystemTheme: pick<boolean>("followSystemTheme", bool, DEFAULTS.followSystemTheme),
      accent: pick<string>("accent", (v) => typeof v === "string" && HEX.test(v), DEFAULTS.accent).toLowerCase(),
      font: pick<FontChoice>("font", (v) => FONT_LABELS.some((f) => f.id === v), DEFAULTS.font),
      zoom,
      modalFx: pick<boolean>("modalFx", bool, DEFAULTS.modalFx),
      motion: pick<MotionMode>("motion", (v) => MOTION_LABELS.some((m) => m.id === v), DEFAULTS.motion),
      uiStyle: pick<UiStyle>("uiStyle", (v) => UI_STYLE_LABELS.some((u) => u.id === v), DEFAULTS.uiStyle),
      language: pick<UiLanguage>("language", (v) => v === "zh-CN" || v === "en" || v === "ja", "zh-CN"),
      extra,
    },
  };
}
