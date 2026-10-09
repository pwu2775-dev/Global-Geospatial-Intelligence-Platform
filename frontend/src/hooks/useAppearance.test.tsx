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
    expect(themeAccent(c, "dark")).toBe(c);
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
