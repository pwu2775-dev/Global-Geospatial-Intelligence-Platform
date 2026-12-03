/** @vitest-environment jsdom */
/**
 * 演示站首次进入弹窗串联与首页介绍区测试：
 *  - 弹窗顺序：欢迎弹窗（DemoWelcome）→ 项目介绍弹窗（DemoIntro）→ 使用声明（FirstRunNotice），绝不重叠
 *  - 首次出现且只出现一次，localStorage 持久化记忆；隐私模式 localStorage 抛错仍可正常关闭与衔接
 *  - 项目介绍弹窗：分页切换（按钮 / 键盘方向键）、跳过、最后一页继续进入使用声明
 *  - 三语文案齐全（DemoShowcase TEXT 与 DemoIntro DEMO_INTRO_TEXT）
 */
import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./index", () => ({ isDemo: true }));

import DemoWelcome, { DEMO_WELCOME_KEY, demoWelcomePending } from "./DemoWelcome";
import DemoIntro, { DEMO_INTRO_KEY, DEMO_INTRO_TEXT, demoIntroPending } from "./DemoIntro";
import { DemoShowcase, TEXT as SHOWCASE_TEXT } from "./DemoShowcase";
import FirstRunNotice, { FIRST_RUN_NOTICE_KEY, FIRST_RUN_NOTICE_VERSION } from "../components/Layout/FirstRunNotice";
import { useAppearanceStore } from "../store/appearanceStore";
import { useLanguageStore } from "../i18n/store";
import { useUIStore } from "../store/uiStore";

function DemoModalChain() {
  const [welcomeHold, setWelcomeHold] = useState(() => demoWelcomePending());
  const [introHold, setIntroHold] = useState(() => demoIntroPending());
  return (
    <>
      <DemoWelcome onDone={() => setWelcomeHold(false)} />
      <DemoIntro hold={welcomeHold} onDone={() => setIntroHold(false)} />
      <FirstRunNotice hold={welcomeHold || introHold} />
    </>
  );
}

beforeEach(() => {
  localStorage.clear();
  useAppearanceStore.setState({ modalFx: false });
  useLanguageStore.setState({ language: "zh-CN" });
  useUIStore.setState({ tourPending: false });
});

afterEach(() => {
  vi.restoreAllMocks();
  cleanup();
});

describe("Demo onboarding modal sequence", () => {
  it("严格按 欢迎弹窗 → 项目介绍弹窗 → 使用声明 顺序出现，且不重叠", () => {
    render(<DemoModalChain />);

    // 1. 仅显示欢迎弹窗
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("dialog").textContent).toContain("欢迎来到 GGIP 在线演示");

    // 关闭欢迎弹窗 → 弹出项目介绍弹窗第 1 页
    fireEvent.click(screen.getByRole("button", { name: "开始体验" }));
    expect(localStorage.getItem(DEMO_WELCOME_KEY)).toBe("1");
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("dialog").textContent).toContain("在一个地球上联动全球公开情报");

    // 逐页翻阅 5 页（前 4 页点下一页，最后一页点继续前往使用声明）
    for (let i = 0; i < 4; i++) {
      fireEvent.click(screen.getByRole("button", { name: "下一页" }));
    }
    expect(screen.getByRole("dialog").textContent).toContain("桌面完整版解锁实时数据与内置 AI 助手");

    // 点击最后一页按钮 → 写入 localStorage 并交接给使用声明
    fireEvent.click(screen.getByRole("button", { name: "继续前往使用声明" }));
    expect(localStorage.getItem(DEMO_INTRO_KEY)).toBe("1");
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("dialog").getAttribute("aria-labelledby")).toBe("ggip-first-run-title");

    // 确认使用声明 → 写入 localStorage 并触发 tourPending
    fireEvent.click(screen.getByRole("button", { name: "我已了解" }));
    expect(localStorage.getItem(FIRST_RUN_NOTICE_KEY)).toBe(FIRST_RUN_NOTICE_VERSION);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(useUIStore.getState().tourPending).toBe("auto");
  });

  it("看过后不再弹出（localStorage 记忆）", () => {
    localStorage.setItem(DEMO_WELCOME_KEY, "1");
    localStorage.setItem(DEMO_INTRO_KEY, "1");
    localStorage.setItem(FIRST_RUN_NOTICE_KEY, FIRST_RUN_NOTICE_VERSION);

    render(<DemoModalChain />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("项目介绍弹窗支持跳过与键盘方向键切换", () => {
    localStorage.setItem(DEMO_WELCOME_KEY, "1");
    render(<DemoModalChain />);

    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("dialog").textContent).toContain("01 / 05");

    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByRole("dialog").textContent).toContain("02 / 05");

    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(screen.getByRole("dialog").textContent).toContain("01 / 05");

    // 点跳过直接交接给使用声明
    fireEvent.click(screen.getByRole("button", { name: "跳过" }));
    expect(localStorage.getItem(DEMO_INTRO_KEY)).toBe("1");
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("dialog").getAttribute("aria-labelledby")).toBe("ggip-first-run-title");
  });

  it("隐私模式下 localStorage 抛错也能正常完成欢迎与项目介绍弹窗并交接给使用声明", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("SecurityError"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("SecurityError"); });

    render(<DemoModalChain />);

    expect(screen.getByRole("dialog").textContent).toContain("欢迎来到 GGIP 在线演示");
    fireEvent.click(screen.getByRole("button", { name: "开始体验" }));

    expect(screen.getByRole("dialog").textContent).toContain("项目导览");
    fireEvent.click(screen.getByRole("button", { name: "跳过" }));

    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("dialog").getAttribute("aria-labelledby")).toBe("ggip-first-run-title");
  });
});

describe("DemoShowcase & trilingual completeness", () => {
  it("DemoShowcase 与 DemoIntro 的所有文案条目均包含非空 zh-CN / en / ja 三语", () => {
    for (const [key, trio] of Object.entries(SHOWCASE_TEXT)) {
      expect(trio["zh-CN"].trim().length, `DemoShowcase.${key} zh-CN`).toBeGreaterThan(0);
      expect(trio.en.trim().length, `DemoShowcase.${key} en`).toBeGreaterThan(0);
      expect(trio.ja.trim().length, `DemoShowcase.${key} ja`).toBeGreaterThan(0);
    }
    for (const [key, trio] of Object.entries(DEMO_INTRO_TEXT)) {
      expect(trio["zh-CN"].trim().length, `DemoIntro.${key} zh-CN`).toBeGreaterThan(0);
      expect(trio.en.trim().length, `DemoIntro.${key} en`).toBeGreaterThan(0);
      expect(trio.ja.trim().length, `DemoIntro.${key} ja`).toBeGreaterThan(0);
    }
  });

  it("DemoShowcase 可切换工作区并保留全部下载徽章、进入地图按钮及法律链接", () => {
    const onEnter = vi.fn();
    render(<DemoShowcase onEnter={onEnter} />);

    // 切换工作区 tab
    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(4);
    fireEvent.click(tabs[2]);
    expect(tabs[2].getAttribute("aria-selected")).toBe("true");

    // 进入地图按钮
    fireEvent.click(screen.getByRole("button", { name: "进入演示地图" }));
    expect(onEnter).toHaveBeenCalledTimes(1);

    // 徽章与法律链接
    expect(screen.getByText("Microsoft Store")).toBeTruthy();
    expect(screen.getByText("GitHub")).toBeTruthy();
    expect(screen.getByText("Releases")).toBeTruthy();
    expect(screen.getByRole("link", { name: "隐私政策" }).getAttribute("href")).toBe("/privacy");
    expect(screen.getByRole("link", { name: "服务条款" }).getAttribute("href")).toBe("/terms");
  });
});
