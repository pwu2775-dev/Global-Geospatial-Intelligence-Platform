/** @vitest-environment jsdom */

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../MapView/MapView", () => ({ useMap: () => null }));
vi.mock("../../utils/urbanThermal/polygonMask", () => {
  const ringBBox = (r: [number, number][]) => [
    Math.min(...r.map((p) => p[0])), Math.min(...r.map((p) => p[1])),
    Math.max(...r.map((p) => p[0])), Math.max(...r.map((p) => p[1])),
  ];
  const bboxSizeKm = (b: number[]) => ({
    widthKm: (b[2] - b[0]) * 111.32 * Math.cos((((b[1] + b[3]) / 2) * Math.PI) / 180),
    heightKm: (b[3] - b[1]) * 111.32,
  });
  return {
    MAX_SIDE_KM: 50, MIN_SIDE_KM: 1,
    ringBBox, bboxSizeKm,
    validateAreaBBox: (b: any) => {
      const { widthKm, heightKm } = bboxSizeKm(b);
      if (Math.max(widthKm, heightKm) > 50) return { ok: false, reason: `范围过大：最长边 ${Math.max(widthKm, heightKm).toFixed(1)} km，上限 50 km` };
      if (Math.min(widthKm, heightKm) < 1) return { ok: false, reason: "范围过小" };
      return { ok: true };
    },
    ringAreaKm2: () => 12.3,
    pointInRing: () => true,
    maskFromRing: (g: any) => new Uint8Array(g.cols * g.rows).fill(1),
  };
});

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
  beforeEach(() => { useUrbanThermalStore.getState().clear(); useUrbanThermalStore.setState({ center: null, hour: 14, areaMode: "circle", drawnArea: null, drawingArea: null, draftRing: [] }); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it("初始态：常驻性质声明；无中心点时开始分析禁用并提示", () => {
    render(<UrbanThermalSection />);
    expect(screen.getByText("诊断降尺度估算，非实测地表温度")).toBeTruthy();
    expect(screen.getByText("未选择")).toBeTruthy();
    expect((screen.getByText("开始分析") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/请先选择中心点/)).toBeTruthy();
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

  describe("手动选区", () => {
    const RECT = { kind: "rect" as const, bbox: [116.3, 39.85, 116.5, 39.95] as [number, number, number, number],
      ring: [[116.3, 39.85], [116.5, 39.85], [116.5, 39.95], [116.3, 39.95]] as [number, number][] };
    const start = () => screen.getByText("开始分析") as HTMLButtonElement;

    it("三选一分段按钮；切换类型不清掉圆形的中心点与另一类型已画的范围", () => {
      useUrbanThermalStore.setState({ center: { lat: 39.9, lon: 116.4 }, drawnArea: RECT });
      render(<UrbanThermalSection />);
      expect(start().disabled).toBe(false);
      fireEvent.click(screen.getByText("矩形"));
      expect(useUrbanThermalStore.getState().areaMode).toBe("rect");
      expect(screen.getByText("重画范围")).toBeTruthy();
      fireEvent.click(screen.getByText("多边形"));
      expect(useUrbanThermalStore.getState().areaMode).toBe("polygon");
      expect(screen.getByText("框选范围")).toBeTruthy(); // 多边形还没画
      expect(start().disabled).toBe(true);
      expect(screen.getByText(/请先框选分析范围/)).toBeTruthy();
      fireEvent.click(screen.getByText("圆形"));
      expect(useUrbanThermalStore.getState().center).toEqual({ lat: 39.9, lon: 116.4 });
      expect(useUrbanThermalStore.getState().drawnArea).toEqual(RECT);
      expect(start().disabled).toBe(false);
    });

    it("矩形：框选按钮进入绘制；完成后显示尺寸并可开始分析；清除后禁用", () => {
      useUrbanThermalStore.setState({ areaMode: "rect" });
      render(<UrbanThermalSection />);
      expect(start().disabled).toBe(true);
      fireEvent.click(screen.getByText("框选范围"));
      expect(useUrbanThermalStore.getState().drawingArea).toBe("rect");
      expect(screen.getByText(/第一个角点/)).toBeTruthy();
      act(() => { useUrbanThermalStore.getState().setDrawnArea(RECT); useUrbanThermalStore.getState().setDrawingArea(null); });
      expect(screen.getByText(/17\.\d × 11\.\d km/)).toBeTruthy();
      expect(start().disabled).toBe(false);
      fireEvent.click(screen.getByText("清除"));
      expect(useUrbanThermalStore.getState().drawnArea).toBeNull();
      expect(start().disabled).toBe(true);
    });

    it("尺寸越界：红字 reason 并禁用开始分析", () => {
      useUrbanThermalStore.setState({ areaMode: "rect", drawnArea: { ...RECT, bbox: [116, 39, 117.5, 40] } });
      render(<UrbanThermalSection />);
      expect(screen.getByText(/范围过大/)).toBeTruthy();
      expect(start().disabled).toBe(true);
    });

    it("多边形：完成在顶点 < 3 时禁用；撤销/取消/完成", () => {
      useUrbanThermalStore.setState({ areaMode: "polygon" });
      render(<UrbanThermalSection />);
      fireEvent.click(screen.getByText("框选范围"));
      const done = () => screen.getByText("完成") as HTMLButtonElement;
      expect(done().disabled).toBe(true);
      act(() => { useUrbanThermalStore.getState().setDraftRing([[116.3, 39.85], [116.5, 39.85]]); });
      expect(done().disabled).toBe(true);
      act(() => { useUrbanThermalStore.getState().setDraftRing([[116.3, 39.85], [116.5, 39.85], [116.4, 39.95]]); });
      expect(done().disabled).toBe(false);
      fireEvent.click(screen.getByText("撤销上一点"));
      expect(useUrbanThermalStore.getState().draftRing).toHaveLength(2);
      act(() => { useUrbanThermalStore.getState().setDraftRing([[116.3, 39.85], [116.5, 39.85], [116.4, 39.95]]); });
      fireEvent.click(done());
      const st = useUrbanThermalStore.getState();
      expect(st.drawnArea?.kind).toBe("polygon");
      expect(st.drawnArea?.bbox).toEqual([116.3, 39.85, 116.5, 39.95]);
      expect(st.drawingArea).toBeNull();
      expect(screen.getByText(/面积 12\.3 km²/)).toBeTruthy();
      // 取消
      fireEvent.click(screen.getByText("重画范围"));
      act(() => { useUrbanThermalStore.getState().setDraftRing([[116.3, 39.85]]); });
      fireEvent.click(screen.getByText("取消"));
      expect(useUrbanThermalStore.getState().drawingArea).toBeNull();
      expect(useUrbanThermalStore.getState().draftRing).toEqual([]);
    });
  });
});
