/** @vitest-environment jsdom */
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { useApplyAppearance } from "./useAppearance";
import { ACCENT_PRESETS, DEFAULTS, LIGHT_VARS, useAppearanceStore } from "../store/appearanceStore";
import { contrastRatio, themeAccent } from "../utils/themeContrast";
import { useMapStore } from "../store/mapStore";

function Appearance() { useApplyAppearance(); return null; }
afterEach(() => { cleanup(); useAppearanceStore.setState(DEFAULTS); });

it("亮色文字、语义色和所有强调色在面板背景上保持可读", () => {
  const backgrounds = ["--bg", "--bg-secondary", "--surface", "--bg-2", "--surface-active"].map(k => LIGHT_VARS[k]);
  for (const key of ["--text", "--text-secondary", "--text-dim", "--text-muted", "--text-faint", "--critical", "--amber", "--info", "--normal"]) {
    for (const bg of backgrounds) expect(contrastRatio(LIGHT_VARS[key], bg), key).toBeGreaterThanOrEqual(4.5);
  }
  for (const { c } of [...ACCENT_PRESETS, { c: "#fff" }, { c: "#000" }, { c: "#ff0" }]) {
    for (const bg of backgrounds) expect(contrastRatio(themeAccent(c, "light"), bg), c).toBeGreaterThanOrEqual(4.5);
    // 暗色主题：本身可读的颜色原样返回；#000 这类在近黑背景上看不见的会被提亮到 4.5:1
    if (c === "#000") expect(contrastRatio(themeAccent(c, "dark"), "#1a1a1a")).toBeGreaterThanOrEqual(4.5);
    else expect(themeAccent(c, "dark")).toBe(c);
  }
  for (const key of ["--border", "--border-strong", "--border-2"]) {
    for (const bg of backgrounds) expect(contrastRatio(LIGHT_VARS[key], bg), key).toBeGreaterThanOrEqual(3);
  }
});

it("亮暗切换同步 CSS 主题且不修改图层或用户原始强调色", () => {
  const layers = useMapStore.getState().activeLayerIds;
  useAppearanceStore.setState({ ...DEFAULTS, theme: "light" });
  render(<Appearance />);
  expect(document.documentElement.dataset.theme).toBe("light");
  expect(document.documentElement.style.colorScheme).toBe("light");
  expect(document.documentElement.style.getPropertyValue("--live")).not.toBe(DEFAULTS.accent);
  expect(useAppearanceStore.getState().accent).toBe(DEFAULTS.accent);
  expect(useMapStore.getState().activeLayerIds).toBe(layers);
  act(() => useAppearanceStore.getState().setTheme("dark"));
  expect(document.documentElement.dataset.theme).toBe("dark");
  expect(document.documentElement.style.getPropertyValue("--bg")).toBe("");
  expect(document.documentElement.style.getPropertyValue("--live")).toBe(DEFAULTS.accent);
  expect(useMapStore.getState().activeLayerIds).toBe(layers);
});

it("暗色主题下过暗的自选强调色被提亮，保存的原色不变", () => {
  useAppearanceStore.setState({ ...DEFAULTS, accent: "#1a1a80" });
  render(<Appearance />);
  const shown = document.documentElement.style.getPropertyValue("--accent-hi");
  expect(shown).not.toBe("#1a1a80");
  expect(contrastRatio(shown, "#1a1a1a")).toBeGreaterThanOrEqual(4.5);
  expect(useAppearanceStore.getState().accent).toBe("#1a1a80");
});

function mockMatchMedia(matches: Record<string, boolean>) {
  const listeners = new Map<string, Set<() => void>>();
  window.matchMedia = ((q: string) => ({
    get matches() { return !!matches[q]; }, media: q,
    addEventListener: (_: string, cb: () => void) => { (listeners.get(q) ?? listeners.set(q, new Set()).get(q)!).add(cb); },
    removeEventListener: (_: string, cb: () => void) => { listeners.get(q)?.delete(cb); },
  })) as never;
  return { flip: (q: string, v: boolean) => { matches[q] = v; listeners.get(q)?.forEach((cb) => cb()); } };
}

it("跟随系统：开启后对齐系统亮暗并随系统变化；手动选主题会关闭跟随", () => {
  const mq = mockMatchMedia({ "(prefers-color-scheme: light)": false });
  render(<Appearance />);
  act(() => useAppearanceStore.getState().setFollowSystemTheme(true));
  expect(useAppearanceStore.getState().theme).toBe("dark");
  act(() => mq.flip("(prefers-color-scheme: light)", true));
  expect(useAppearanceStore.getState().theme).toBe("light");
  expect(document.documentElement.dataset.theme).toBe("light");
  expect(useAppearanceStore.getState().followSystemTheme).toBe(true);
  act(() => useAppearanceStore.getState().setTheme("dark"));
  expect(useAppearanceStore.getState().followSystemTheme).toBe(false);
});

it("界面风格写到根元素 data-ui-style，切换后立即更新", () => {
  render(<Appearance />);
  // 默认（首次启动）是 HUD 浮层风格
  expect(document.documentElement.dataset.uiStyle).toBe("hud");
  act(() => useAppearanceStore.getState().setUiStyle("tactical"));
  expect(document.documentElement.dataset.uiStyle).toBe("tactical");
  act(() => useAppearanceStore.getState().setUiStyle("classic"));
  expect(document.documentElement.dataset.uiStyle).toBe("classic");
  act(() => useAppearanceStore.getState().reset());
  expect(document.documentElement.dataset.uiStyle).toBe("hud");
});

it("减少动效：跟随系统 / 手动减少 / 手动完整", () => {
  const mq = mockMatchMedia({ "(prefers-reduced-motion: reduce)": true });
  render(<Appearance />);
  expect(document.documentElement.dataset.motion).toBe("reduced");           // 默认 system，系统要求减少
  act(() => useAppearanceStore.getState().setMotion("full"));
  expect(document.documentElement.dataset.motion).toBe("full");
  act(() => useAppearanceStore.getState().setMotion("system"));
  act(() => mq.flip("(prefers-reduced-motion: reduce)", false));
  expect(document.documentElement.dataset.motion).toBe("full");
  act(() => useAppearanceStore.getState().setMotion("reduced"));
  expect(document.documentElement.dataset.motion).toBe("reduced");
});
