/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import FirstRunTour from "./FirstRunTour";
import { FIRST_RUN_TOUR_KEY, FIRST_RUN_TOUR_VERSION } from "./firstRunTourSteps";
import { useUIStore } from "../../store/uiStore";
import { useAppearanceStore } from "../../store/appearanceStore";
import { useLanguageStore } from "../../i18n/store";
import { FIRST_RUN_TOUR_TEXT } from "../../i18n/catalogs/firstRunTour";
import { incompleteIds } from "../../i18n/catalog";

function setup(opts: { seen?: boolean; notice?: boolean } = {}) {
  localStorage.clear();
  if (opts.seen) localStorage.setItem(FIRST_RUN_TOUR_KEY, String(FIRST_RUN_TOUR_VERSION));
  if (opts.notice !== false) localStorage.setItem("ggip-first-run-notice", "1");
  useUIStore.setState({ tourPending: false, sidebarTab: null, keysAnchor: null });
  useAppearanceStore.setState({ modalFx: true });
  document.documentElement.dataset.motion = "";
  useLanguageStore.setState({ language: "zh-CN" });
}

beforeEach(() => { cleanup(); setup(); });
afterEach(() => cleanup());

const card = () => document.querySelector<HTMLElement>("[data-tour-card]")!;
const layer = () => screen.getByTestId("first-run-tour");
const rectOf = (top: number, left: number, width: number, height: number): DOMRect =>
  ({ top, left, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

describe("首次启动指引", () => {
  it("声明已确认且未看过时自动播放，显示欢迎步骤", () => {
    render(<FirstRunTour />);
    const dlg = screen.getByRole("dialog");
    expect(dlg.textContent).toContain("欢迎使用 GGIP");
    expect(dlg.textContent).toContain("1 / 9");
  });

  it("已看过时不再自动播放", () => {
    setup({ seen: true });
    render(<FirstRunTour />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("声明未确认时不自动播放（由 FirstRunNotice 之后触发）", () => {
    setup({ notice: false });
    render(<FirstRunTour />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("tourPending=full 时即使看过也播放，且完成后不改已看记录", () => {
    setup({ seen: true });
    localStorage.setItem(FIRST_RUN_TOUR_KEY, "0");
    useUIStore.setState({ tourPending: "full" });
    render(<FirstRunTour />);
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(useUIStore.getState().tourPending).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "跳过" }));
    expect(localStorage.getItem(FIRST_RUN_TOUR_KEY)).toBe("0");
  });

  it("点「跳过」记录版本并关闭", () => {
    render(<FirstRunTour />);
    fireEvent.click(screen.getByRole("button", { name: "跳过" }));
    expect(localStorage.getItem(FIRST_RUN_TOUR_KEY)).toBe(String(FIRST_RUN_TOUR_VERSION));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("上一步在第一步禁用；下一步走完最后变「完成」并写入版本", () => {
    render(<FirstRunTour />);
    expect((screen.getByRole("button", { name: "上一步" }) as HTMLButtonElement).disabled).toBe(true);
    for (let i = 1; i < 9; i++) fireEvent.click(screen.getByRole("button", { name: "下一步" }));
    expect(screen.getByRole("button", { name: "完成" })).toBeTruthy();
    expect(localStorage.getItem(FIRST_RUN_TOUR_KEY)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "完成" }));
    expect(localStorage.getItem(FIRST_RUN_TOUR_KEY)).toBe(String(FIRST_RUN_TOUR_VERSION));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("键盘：→ 前进、← 后退、Esc 关闭并记录", () => {
    render(<FirstRunTour />);
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByRole("dialog").textContent).toContain("三个工作区");
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(screen.getByRole("dialog").textContent).toContain("1 / 9");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(localStorage.getItem(FIRST_RUN_TOUR_KEY)).toBe(String(FIRST_RUN_TOUR_VERSION));
  });

  it("目标元素不存在时降级：显示提示、不画镂空", () => {
    render(<FirstRunTour />);
    fireEvent.click(screen.getByRole("button", { name: "下一步" }));
    const dlg = screen.getByRole("dialog");
    expect(dlg.textContent).toContain("该入口当前未显示");
    expect(document.querySelector("[data-tour-hole]")).toBeNull();
  });

  it("目标元素存在时画镂空并定位卡片", () => {
    const el = document.createElement("button");
    el.setAttribute("data-tour", "alerts");
    el.getBoundingClientRect = () => rectOf(10, 100, 30, 26);
    document.body.appendChild(el);
    render(<FirstRunTour />);
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByRole("button", { name: "下一步" }));
    const hole = document.querySelector<HTMLElement>("[data-tour-hole]");
    expect(hole).toBeTruthy();
    expect(hole!.style.left).toBe("94px");
    el.remove();
  });

  it("「工作区」步骤找不到入口时请求展开侧栏到图层页", () => {
    render(<FirstRunTour />);
    fireEvent.click(screen.getByRole("button", { name: "下一步" }));
    expect(useUIStore.getState().sidebarTab).toBe("layers");
  });

  it("「去密钥面板配模型」结束指引并跳到 AI 模型连接", () => {
    render(<FirstRunTour />);
    for (let i = 0; i < 6; i++) fireEvent.click(screen.getByRole("button", { name: "下一步" }));
    fireEvent.click(screen.getByRole("button", { name: "去密钥面板配模型" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(useUIStore.getState().sidebarTab).toBe("keys");
    expect(useUIStore.getState().keysAnchor).toBe("ai-connections");
    expect(localStorage.getItem(FIRST_RUN_TOUR_KEY)).toBe(String(FIRST_RUN_TOUR_VERSION));
  });

  it("英文界面全为英文", () => {
    useLanguageStore.setState({ language: "en" });
    render(<FirstRunTour />);
    expect(screen.getByRole("dialog").textContent).toContain("Welcome to GGIP");
    expect(screen.getByRole("dialog").textContent).not.toMatch(/[一-鿿]/);
  });

  it("三语齐全", () => {
    expect(incompleteIds(FIRST_RUN_TOUR_TEXT)).toEqual([]);
  });

  it("窗口尺寸变化后重算位置不抛错", () => {
    render(<FirstRunTour />);
    act(() => { window.dispatchEvent(new Event("resize")); });
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});

describe("首次启动指引：上一轮修复回归", () => {
  it("目标在屏幕外时先 scrollIntoView 再量位置", () => {
    const el = document.createElement("button");
    el.setAttribute("data-tab-id", "agent");
    const spy = vi.fn();
    el.scrollIntoView = spy;
    el.getBoundingClientRect = () => rectOf(10, 10, 30, 26);
    document.body.appendChild(el);
    render(<FirstRunTour />);
    for (let i = 0; i < 6; i++) fireEvent.click(screen.getByRole("button", { name: "下一步" }));
    expect(document.querySelector("[data-tour-hole]")).toBeTruthy();
    expect(spy).toHaveBeenCalled();
    expect(spy).toHaveBeenCalledWith({ block: "nearest", inline: "nearest" });
    el.remove();
  });

  it("卡片实际高度大于估计值时，top + 高度不超过视口", () => {
    const vh = window.innerHeight;
    const el = document.createElement("button");
    el.setAttribute("data-tour", "alerts");
    el.getBoundingClientRect = () => rectOf(vh - 40, 100, 30, 26);
    document.body.appendChild(el);
    // 卡片内容区量到 400 高（超过 220 的估计值），底部必须夹回视口内
    const real = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      return this.hasAttribute("data-tour-card-body") ? rectOf(0, 0, 320, 400) : real.call(this);
    };
    try {
      render(<FirstRunTour />);
      for (let i = 0; i < 4; i++) fireEvent.click(screen.getByRole("button", { name: "下一步" }));
      const top = parseFloat(card().style.top);
      const h = parseFloat(card().style.height);
      expect(h).toBe(400);
      expect(top).toBeGreaterThanOrEqual(8);
      expect(top + h).toBeLessThanOrEqual(vh);
    } finally {
      HTMLElement.prototype.getBoundingClientRect = real;
      el.remove();
    }
  });
});

describe("首次启动指引：动效", () => {
  it("切步骤时卡片、镂空、遮罩都带 240ms ease-out 过渡", () => {
    render(<FirstRunTour />);
    const t = card().style.transition;
    expect(t).toContain("left 240ms");
    expect(t).toContain("top 240ms");
    expect(t).toContain("height 240ms");
    expect(t).toContain("cubic-bezier(0.22, 1, 0.36, 1)");
    const el = document.createElement("button");
    el.setAttribute("data-tab-id", "news");
    el.getBoundingClientRect = () => rectOf(10, 10, 30, 26);
    document.body.appendChild(el);
    try {
      for (let i = 0; i < 5; i++) fireEvent.click(screen.getByRole("button", { name: "下一步" }));
      // 镂空与遮罩：同一时长与缓动
      const tAll = "all 240ms cubic-bezier(0.22, 1, 0.36, 1)";
      expect(document.querySelector<HTMLElement>("[data-tour-hole]")!.style.transition).toBe(tAll);
      expect(document.querySelector<HTMLElement>("[data-tour-mask]")!.style.transition).toBe(tAll);
    } finally {
      el.remove();
    }
  });

  it("首次出现：不飞入，直接到位后淡入（opacity 0 + 轻微缩放 → 1）", () => {
    render(<FirstRunTour />);
    // render() 已 flush layout effects：此时应当已经翻到可见
    expect(layer().style.opacity).toBe("1");
    expect(card().style.transform).toBe("scale(1)");
    // 居中步骤的位置在首帧就应当是最终值：不依赖过渡从 (0,0) 滑过来
    const left = parseFloat(card().style.left);
    expect(left).toBeCloseTo(Math.max(8, (window.innerWidth - 320) / 2), 0);
    expect(card().style.top).not.toBe("0px");
  });

  it("关闭时先淡出（容器 opacity 0、卡片不可点），transitionend 落在容器上才卸载", () => {
    render(<FirstRunTour />);
    fireEvent.click(screen.getByRole("button", { name: "跳过" }));
    expect(localStorage.getItem(FIRST_RUN_TOUR_KEY)).toBe(String(FIRST_RUN_TOUR_VERSION));
    expect(layer()).toBeTruthy();
    expect(layer().style.opacity).toBe("0");
    expect(card().style.pointerEvents).toBe("none");
    // 冒泡上来的 transitionend（target 不是容器）不能提前卸载
    fireEvent.transitionEnd(card());
    expect(layer()).toBeTruthy();
    fireEvent.transitionEnd(layer());
    expect(screen.queryByTestId("first-run-tour")).toBeNull();
  });

  it("淡出期间 transitionend 没触发时，兜底定时器到点也会卸载", () => {
    vi.useFakeTimers();
    try {
      render(<FirstRunTour />);
      fireEvent.click(screen.getByRole("button", { name: "跳过" }));
      expect(layer()).toBeTruthy();
      act(() => { vi.advanceTimersByTime(240 * 4); });
      expect(screen.queryByTestId("first-run-tour")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("关闭淡出期间再按 Esc / 方向键不再响应", () => {
    render(<FirstRunTour />);
    fireEvent.click(screen.getByRole("button", { name: "跳过" }));
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(layer().style.opacity).toBe("0");
  });

  it("modalFx 关闭时不做任何过渡，关闭也立刻卸载", () => {
    useAppearanceStore.setState({ modalFx: false });
    render(<FirstRunTour />);
    expect(card().style.transition).toBe("none");
    expect(layer().style.transition).toBe("none");
    expect(layer().style.opacity).toBe("1");
    fireEvent.click(screen.getByRole("button", { name: "跳过" }));
    expect(screen.queryByTestId("first-run-tour")).toBeNull();
  });

  it("data-motion=reduced 时不做任何过渡", () => {
    document.documentElement.dataset.motion = "reduced";
    render(<FirstRunTour />);
    expect(card().style.transition).toBe("none");
    expect(document.querySelector<HTMLElement>("[data-tour-hole]")?.style.transition ?? "none").toBe("none");
  });

  it("居中步骤与贴边步骤之间切换连续：卡片样式对象不重建、只改数值", () => {
    const el = document.createElement("button");
    el.setAttribute("data-tab-id", "news");
    el.getBoundingClientRect = () => rectOf(100, 100, 30, 26);
    document.body.appendChild(el);
    try {
      render(<FirstRunTour />);
      const first = card();
      const before = first.style.left;
      for (let i = 0; i < 5; i++) fireEvent.click(screen.getByRole("button", { name: "下一步" }));
      expect(card()).toBe(first);
      expect(card().style.left).not.toBe(before);
    } finally {
      el.remove();
    }
  });
});
