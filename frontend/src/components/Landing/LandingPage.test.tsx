/** @vitest-environment jsdom */

import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api/client", () => ({
  default: { get: vi.fn(() => Promise.reject(new Error("offline"))) },
}));
vi.mock("../../store/uiStore", () => ({
  useUIStore: (selector: (state: { setView: () => void }) => unknown) => selector({ setView: () => {} }),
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
