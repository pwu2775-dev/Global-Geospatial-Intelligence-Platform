/** @vitest-environment jsdom */

/**
 * 切换语言后关键界面文案确实跟着变（不只是 store 里的值变了）。
 * 用首页 LandingPage 做代表：它同时含标题、按钮、能力卡与计数器标签。
 */

import { cleanup, render, screen } from "@testing-library/react";
import { act } from "react-dom/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../api/client", () => ({
  default: { get: vi.fn(() => Promise.reject(new Error("offline"))) },
}));
const setViewSpy = vi.hoisted(() => vi.fn());
vi.mock("../store/uiStore", () => ({
  useUIStore: (selector: (state: { setView: typeof setViewSpy }) => unknown) => selector({ setView: setViewSpy }),
}));

// LandingPage 用 matchMedia 判断「减少动态效果」
vi.stubGlobal("matchMedia", () => ({
  matches: true,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
}));

async function renderLanding(language: "zh-CN" | "en" | "ja") {
  const { useLanguageStore } = await import("./index");
  act(() => { useLanguageStore.setState({ language, manual: true }); });
  const { default: LandingPage } = await import("../components/Landing/LandingPage");
  return render(<LandingPage />);
}

describe("切换语言后关键界面文案变化", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("中文：标题与「进入地图」按钮为中文", async () => {
    await renderLanding("zh-CN");
    expect(screen.getByText("全球地理空间")).toBeTruthy();
    expect(screen.getAllByText("进入地图").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/准实时目标追踪/).length).toBeGreaterThan(0);
  });

  it("英文：同一组文案切换为英文", async () => {
    await renderLanding("en");
    expect(screen.getByText("Global Geospatial")).toBeTruthy();
    expect(screen.getAllByText("Enter Map").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Near-real-time tracking/).length).toBeGreaterThan(0);
    expect(screen.queryByText("全球地理空间")).toBeNull();
  });

  it("日文：同一组文案切换为日文", async () => {
    await renderLanding("ja");
    expect(screen.getByText("グローバル地理空間")).toBeTruthy();
    expect(screen.getAllByText("地図を開く").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/ほぼリアルタイム追跡/).length).toBeGreaterThan(0);
  });
});