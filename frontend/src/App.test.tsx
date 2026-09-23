/** @vitest-environment jsdom */

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useUIStore } from "./store/uiStore";

const workspace = vi.hoisted(() => ({ loaded: vi.fn() }));
vi.mock("./components/MapView/MapWorkspace", () => ({
  default: () => { workspace.loaded(); return <div>MAP_WORKSPACE</div>; },
}));
vi.mock("./hooks/useAppearance", () => ({ useApplyAppearance: () => {} }));

import App from "./App";

function setWidth(width: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
  window.dispatchEvent(new Event("resize"));
}

describe("App map viewport gate", () => {
  afterEach(cleanup);

  beforeEach(() => {
    workspace.loaded.mockClear();
    useUIStore.setState({ view: "map" });
  });

  it("小于 1024px 时显示 PC 提示且不加载地图工作区", async () => {
    setWidth(390);
    render(<App />);

    expect(screen.getByText("请使用 PC 浏览器访问")).toBeTruthy();
    expect(workspace.loaded).not.toHaveBeenCalled();
  });

  it("1024px 及以上加载地图工作区", async () => {
    setWidth(1024);
    render(<App />);

    expect(await screen.findByText("MAP_WORKSPACE")).toBeTruthy();
    expect(workspace.loaded).toHaveBeenCalledTimes(1);
  });
});

describe("App sources view", () => {
  afterEach(cleanup);
  beforeEach(() => workspace.loaded.mockClear());

  it("view === 'sources' 渲染数据源与覆盖页，不受桌面宽度限制门控", async () => {
    setWidth(390); // 小于 1024px 的地图门控阈值，验证 sources 视图不受这个限制影响
    useUIStore.setState({ view: "sources" });
    render(<App />);

    expect(await screen.findByText("数据源与覆盖")).toBeTruthy();
    expect(screen.queryByText("请使用 PC 浏览器访问")).toBeNull();
    expect(workspace.loaded).not.toHaveBeenCalled();
  });
});
