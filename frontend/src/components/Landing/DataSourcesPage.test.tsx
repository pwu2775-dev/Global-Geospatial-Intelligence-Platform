/** @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const setViewSpy = vi.hoisted(() => vi.fn());
vi.mock("../../store/uiStore", () => ({
  useUIStore: (selector: (state: { setView: typeof setViewSpy }) => unknown) => selector({ setView: setViewSpy }),
}));

import DataSourcesPage from "./DataSourcesPage";

describe("DataSourcesPage", () => {
  afterEach(() => {
    cleanup();
    setViewSpy.mockClear();
  });

  it("渲染标题、品牌标记与至少覆盖航空/海事/气象/OSINT 几个既有功能领域的分类", () => {
    render(<DataSourcesPage />);
    expect(screen.getByText("数据源与覆盖")).toBeTruthy();
    // 品牌标：复用现成的官方图标资源，而不是另画一版
    const mark = document.querySelector("img.ggipsrc-mark");
    expect(mark).not.toBeNull();
    expect(mark?.getAttribute("src")).toBe("/ggip-favicon.svg");

    for (const title of ["航空", "海事", "气象与海洋", "OSINT 信源", "太空与科研", "监控画面"]) {
      expect(screen.getByText(title)).toBeTruthy();
    }
  });

  it("每个数据源条目都有名称和说明文字，不是只有名字的空壳", () => {
    render(<DataSourcesPage />);
    expect(screen.getByText("OpenSky Network")).toBeTruthy();
    expect(screen.getByText(/实时 ADS-B 位置/)).toBeTruthy();
  });

  it("「返回首页」按钮切换回 landing 视图（页首与页脚各一个）", () => {
    render(<DataSourcesPage />);
    const buttons = screen.getAllByText("返回首页");
    expect(buttons.length).toBeGreaterThanOrEqual(2);
    fireEvent.click(buttons[0]);
    expect(setViewSpy).toHaveBeenCalledWith("landing");
  });

  it("「进入地图」按钮切换到 map 视图（页首与页脚各一个）", () => {
    render(<DataSourcesPage />);
    const buttons = screen.getAllByText("进入地图");
    expect(buttons.length).toBeGreaterThanOrEqual(2);
    fireEvent.click(buttons[0]);
    expect(setViewSpy).toHaveBeenCalledWith("map");
  });
});
