/** @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api/client", () => ({
  default: { get: vi.fn(() => Promise.reject(new Error("offline"))) },
}));
const setViewSpy = vi.hoisted(() => vi.fn());
vi.mock("../../store/uiStore", () => ({
  useUIStore: (selector: (state: { setView: typeof setViewSpy }) => unknown) => selector({ setView: setViewSpy }),
}));

function setMotionPreference(reduced: boolean) {
  vi.stubGlobal("matchMedia", () => ({
    matches: reduced,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

async function renderLanding() {
  const { default: LandingPage } = await import("./LandingPage");
  return render(<LandingPage />);
}

describe("Landing media policy", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    Object.defineProperty(navigator, "connection", { configurable: true, value: undefined });
  });

  it("reduce-motion 用户只看到 poster，不挂载视频源", async () => {
    setMotionPreference(true);
    const view = await renderLanding();
    expect(view.container.querySelector("video")).toBeNull();
    expect(view.container.querySelector(".ggipl-film-poster")).toBeTruthy();
  });

  it("Save-Data 用户不挂载视频源", async () => {
    setMotionPreference(false);
    Object.defineProperty(navigator, "connection", { configurable: true, value: { saveData: true } });
    const view = await renderLanding();
    expect(view.container.querySelector("video")).toBeNull();
  });

  it("普通用户使用 metadata 预加载视频", async () => {
    setMotionPreference(false);
    const view = await renderLanding();
    const video = view.container.querySelector("video");
    expect(video).toBeTruthy();
    expect(video?.getAttribute("preload")).toBe("metadata");
  });
});

describe("Landing 数据源与覆盖 按钮", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    setViewSpy.mockClear();
  });

  it("点击「数据源与覆盖」跳转到 sources 视图，而不是此前那个在绝大多数视口高度下\
什么都不做的 scrollIntoView", async () => {
    setMotionPreference(true); // 跳过视频加载分支，测试只关心按钮行为
    await renderLanding();
    fireEvent.click(screen.getByText("数据源与覆盖"));
    expect(setViewSpy).toHaveBeenCalledWith("sources");
  });
});
