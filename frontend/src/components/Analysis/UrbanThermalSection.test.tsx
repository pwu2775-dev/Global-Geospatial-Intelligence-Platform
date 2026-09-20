/** @vitest-environment jsdom */

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../MapView/MapView", () => ({ useMap: () => null }));

import UrbanThermalSection from "./UrbanThermalSection";
import { useUrbanThermalStore } from "../../store/urbanThermalStore";
import { makeSyntheticInputs } from "../../utils/urbanThermal/fixtures";
import { computeThermal } from "../../utils/urbanThermal/model";
import { DEFAULT_SCENARIO } from "../../utils/urbanThermal/types";

function seed() {
  const inputs = makeSyntheticInputs(12, 12);
  inputs.notes = ["人口强度为建成区比例估算"];
  inputs.sources.dem = "unavailable";
  useUrbanThermalStore.setState({
    center: { lat: 39.9, lon: 116.4 }, inputs, result: computeThermal(inputs, DEFAULT_SCENARIO), status: "ready", hour: 14,
  });
}

describe("UrbanThermalSection", () => {
  beforeEach(() => { useUrbanThermalStore.getState().clear(); useUrbanThermalStore.setState({ center: null, hour: 14 }); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it("初始态：常驻性质声明，无中心点时开始分析给出明确错误", () => {
    render(<UrbanThermalSection />);
    expect(screen.getByText("诊断降尺度估算，非实测地表温度")).toBeTruthy();
    expect(screen.getByText("未选择")).toBeTruthy();
    fireEvent.click(screen.getByText("开始分析"));
    expect(useUrbanThermalStore.getState().status).toBe("error");
    expect(screen.getByText(/请先在地图上选取分析中心点/)).toBeTruthy();
  });

  it("灌入合成结果后渲染摘要、滑块、数据源与 notes", () => {
    seed();
    render(<UrbanThermalSection />);
    expect(screen.getByText("打开分析看板")).toBeTruthy();
    expect(screen.getAllByRole("slider").length).toBe(7); // 时间轴 + 6 情景
    expect(screen.getByText(/人口强度为建成区比例估算/)).toBeTruthy();
    expect(screen.getByText(/地形（不可用）/)).toBeTruthy();
    fireEvent.click(screen.getByText("打开分析看板"));
    expect(useUrbanThermalStore.getState().dashboardOpen).toBe(true);
    fireEvent.click(screen.getByText("绝对温度"));
    expect(useUrbanThermalStore.getState().colorMode).toBe("absolute");
  });

  it("选点与画线互斥，卸载时退出模式", () => {
    seed();
    const { unmount } = render(<UrbanThermalSection />);
    fireEvent.click(screen.getByText("在地图上选点"));
    expect(useUrbanThermalStore.getState().pickingCenter).toBe(true);
    fireEvent.click(screen.getByText("绘制剖面线"));
    expect(useUrbanThermalStore.getState().drawingTransect).toBe(true);
    expect(useUrbanThermalStore.getState().pickingCenter).toBe(false);
    unmount();
    expect(useUrbanThermalStore.getState().drawingTransect).toBe(false);
  });

  it("播放每 500 ms 前进 1 小时（23 后回绕），暂停即停止", () => {
    vi.useFakeTimers();
    seed();
    useUrbanThermalStore.setState({ hour: 22 });
    render(<UrbanThermalSection />);
    fireEvent.click(screen.getByText("播放"));
    act(() => { vi.advanceTimersByTime(500); });
    expect(useUrbanThermalStore.getState().hour).toBe(23);
    act(() => { vi.advanceTimersByTime(500); });
    expect(useUrbanThermalStore.getState().hour).toBe(0);
    fireEvent.click(screen.getByText("暂停"));
    act(() => { vi.advanceTimersByTime(2000); });
    expect(useUrbanThermalStore.getState().hour).toBe(0);
  });

  it("加载错误显示后端给出的明确原因", () => {
    useUrbanThermalStore.setState({ status: "error", error: "关键数据源暂不可用", result: null, inputs: null });
    render(<UrbanThermalSection />);
    expect(screen.getByText("关键数据源暂不可用")).toBeTruthy();
  });

  it("情景滑块联动 store，重置回基线", () => {
    seed();
    render(<UrbanThermalSection />);
    const sliders = screen.getAllByRole("slider");
    fireEvent.change(sliders[1], { target: { value: "0.3" } });
    expect(useUrbanThermalStore.getState().scenario.green_delta).toBeCloseTo(0.3);
    fireEvent.click(screen.getByText("重置"));
    expect(useUrbanThermalStore.getState().scenario.green_delta).toBe(0);
  });
});
