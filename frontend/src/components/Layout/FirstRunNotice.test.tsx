/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import FirstRunNotice, { FIRST_RUN_NOTICE_KEY, FIRST_RUN_NOTICE_VERSION } from "./FirstRunNotice";
import { useLanguageStore } from "../../i18n/store";
import { FIRST_RUN_NOTICE_TEXT } from "../../i18n/catalogs/firstRunNotice";
import { incompleteIds } from "../../i18n/catalog";
import { useUIStore } from "../../store/uiStore";
import { useAppearanceStore } from "../../store/appearanceStore";

/** FadeModal 的遮罩层：role=dialog 在卡片内层，卡片再往上一层才是遮罩（transitionend 监听在遮罩上） */
function overlay(): HTMLElement {
  return screen.getByRole("dialog").parentElement?.parentElement as HTMLElement;
}

beforeEach(() => {
  localStorage.clear();
  useLanguageStore.setState({ language: "zh-CN" });
  useUIStore.setState({ tourPending: false });
  useAppearanceStore.setState({ modalFx: true });
});
afterEach(() => cleanup());

describe("首次进入地图页的使用声明", () => {
  it("首次进入时弹出，包含数据来源、使用范围、图层仅供参考、隐私四部分", () => {
    render(<FirstRunNotice />);
    const text = screen.getByRole("dialog").textContent ?? "";
    for (const s of ["数据来源", "使用范围", "图层与标注", "隐私", "不代表本项目或项目作者的立场"]) expect(text).toContain(s);
  });

  it("点「我已了解」后记录版本，再次进入不再弹出", () => {
    render(<FirstRunNotice />);
    fireEvent.click(screen.getByRole("button", { name: "我已了解" }));
    expect(localStorage.getItem(FIRST_RUN_NOTICE_KEY)).toBe(FIRST_RUN_NOTICE_VERSION);
    cleanup();
    render(<FirstRunNotice />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("确认后不立刻开指引：等声明淡出结束（transitionend）才置 tourPending", () => {
    render(<FirstRunNotice />);
    fireEvent.click(screen.getByRole("button", { name: "我已了解" }));
    expect(useUIStore.getState().tourPending).toBe(false);
    expect(overlay()).toBeTruthy();
    fireEvent.transitionEnd(overlay());
    expect(useUIStore.getState().tourPending).toBe("auto");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("淡出期间 transitionend 没触发时，兜底定时器到点也会开指引", () => {
    vi.useFakeTimers();
    try {
      render(<FirstRunNotice />);
      fireEvent.click(screen.getByRole("button", { name: "我已了解" }));
      expect(useUIStore.getState().tourPending).toBe(false);
      act(() => { vi.advanceTimersByTime(180 * 4); });
      expect(useUIStore.getState().tourPending).toBe("auto");
    } finally {
      vi.useRealTimers();
    }
  });

  it("关掉动效（modalFx=false）时不用等淡出，确认后立刻开指引", () => {
    useAppearanceStore.setState({ modalFx: false });
    render(<FirstRunNotice />);
    fireEvent.click(screen.getByRole("button", { name: "我已了解" }));
    expect(useUIStore.getState().tourPending).toBe("auto");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("确认过的是旧版本时，新版本声明会再弹一次", () => {
    localStorage.setItem(FIRST_RUN_NOTICE_KEY, "0");
    render(<FirstRunNotice />);
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("英文界面全为英文", () => {
    useLanguageStore.setState({ language: "en" });
    render(<FirstRunNotice />);
    const text = screen.getByRole("dialog").textContent ?? "";
    expect(text).toContain("Before you start");
    expect(text).not.toMatch(/[一-鿿]/);
  });

  it("三语齐全", () => {
    expect(incompleteIds(FIRST_RUN_NOTICE_TEXT)).toEqual([]);
  });
});
