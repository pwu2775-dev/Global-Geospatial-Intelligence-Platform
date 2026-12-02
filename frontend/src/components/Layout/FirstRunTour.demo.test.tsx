/** @vitest-environment jsdom */
/**
 * 首次启动指引在演示模式下的行为。isDemo 是编译期常量（普通构建恒为 false），
 * 这里在模块加载前把 ../../demo 整体 mock 成演示态，验证 AI 步骤改成「完整版可用」说明且指引能走完。
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("../../demo", () => ({ isDemo: true, DEMO_HIDDEN_TABS: new Set(["agent", "localdata"]) }));

import FirstRunTour from "./FirstRunTour";
import { FIRST_RUN_TOUR_KEY, FIRST_RUN_TOUR_VERSION } from "./firstRunTourSteps";
import { useUIStore } from "../../store/uiStore";
import { useAppearanceStore } from "../../store/appearanceStore";
import { useLanguageStore } from "../../i18n/store";

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("ggip-first-run-notice", "1");
  useUIStore.setState({ tourPending: false, sidebarTab: null, keysAnchor: null });
  useAppearanceStore.setState({ modalFx: false });
  useLanguageStore.setState({ language: "zh-CN" });
});
afterEach(() => cleanup());

it("AI 步骤的「去密钥面板配模型」改为「完整版可用」说明，不跳转密钥面板，且指引能走完", () => {
  render(<FirstRunTour />);
  for (let i = 0; i < 6; i++) fireEvent.click(screen.getByRole("button", { name: "下一步" }));
  const dlg = screen.getByRole("dialog");
  expect(dlg.textContent).toContain("完整版可用");
  expect(dlg.textContent).toContain("在线演示不含 AI 助手");
  expect(screen.queryByRole("button", { name: "去密钥面板配模型" })).toBeNull();
  // 「工作区」步骤会主动请求展开侧栏到图层页（既有行为）；这里只断言没有跳到密钥面板
  expect(useUIStore.getState().sidebarTab).not.toBe("keys");
  expect(useUIStore.getState().keysAnchor).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "下一步" }));
  fireEvent.click(screen.getByRole("button", { name: "下一步" }));
  fireEvent.click(screen.getByRole("button", { name: "完成" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(localStorage.getItem(FIRST_RUN_TOUR_KEY)).toBe(String(FIRST_RUN_TOUR_VERSION));
});
