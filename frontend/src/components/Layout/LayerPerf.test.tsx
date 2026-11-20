/** @vitest-environment jsdom */

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useMapStore } from "../../store/mapStore";
import { LayerCountBadge, PerfPanel } from "./LayerPerf";
import StatusPanel from "./StatusPanel";
import type { MapLayer } from "../../types";

// 其余两个子页面依赖 EventSource 等浏览器接口，与本测试无关
vi.mock("./StatusServiceList", () => ({ default: () => <div>信源列表内容</div> }));
vi.mock("./StatusTopology", () => ({ default: () => <div>拓扑内容</div> }));

const layer = (id: string, name: string): MapLayer => ({ id, name, type: "geojson", enabled_by_default: false });
const initial = useMapStore.getState();

beforeEach(() => {
  (window as unknown as { __ggipMap: unknown }).__ggipMap = null;
  useMapStore.setState({
    availableLayers: [layer("aircraft", "航班"), layer("weather-wind", "风场"), layer("osint-ooni", "网络干预测量"), layer("grid-mgrs", "MGRS")],
    activeLayerIds: new Set(["aircraft", "weather-wind"]),
  });
});
afterEach(() => { cleanup(); useMapStore.setState({ availableLayers: initial.availableLayers, activeLayerIds: initial.activeLayerIds }); });

describe("状态栏图层计数与负载弹窗", () => {
  it("显示「已开启/总数」，随开关实时变化", () => {
    render(<LayerCountBadge />);
    expect(screen.getByLabelText("图层负载").textContent).toContain("2/4");
    act(() => useMapStore.setState({ activeLayerIds: new Set(["aircraft", "weather-wind", "grid-mgrs"]) }));
    expect(screen.getByLabelText("图层负载").textContent).toContain("3/4");
  });

  it("总表没加载时显示 —，不显示 0/0", () => {
    useMapStore.setState({ availableLayers: [] });
    render(<LayerCountBadge />);
    expect(screen.getByLabelText("图层负载").textContent).toContain("—");
  });

  it("悬停弹出已开启图层，带类型颜色；没有地图引擎时给出说明而不是编造耗时", () => {
    render(<LayerCountBadge />);
    fireEvent.mouseEnter(screen.getByLabelText("图层负载"));
    const tip = screen.getByRole("tooltip");
    expect(tip.textContent).toContain("图层负载");
    expect(tip.textContent).toContain("航班");
    expect(tip.textContent).toContain("风场");
    expect(tip.textContent).not.toContain("网络干预测量");   // 未开启的不列
    expect(tip.textContent).toContain("无法采集绘制耗时");
    expect(tip.textContent).toContain("气象图层");           // 类型图例
  });
});

describe("状态 → 性能 页", () => {
  it("状态面板新增「性能」子页面", () => {
    render(<StatusPanel />);
    fireEvent.click(screen.getByRole("button", { name: "性能" }));
    expect(document.body.textContent).toContain("已开启 2 个图层");
  });

  it("性能页可单独渲染并支持按耗时/按类型切换", () => {
    render(<PerfPanel />);
    fireEvent.click(screen.getByRole("button", { name: "按类型" }));
    expect(document.body.textContent).toContain("航班");
  });
});
