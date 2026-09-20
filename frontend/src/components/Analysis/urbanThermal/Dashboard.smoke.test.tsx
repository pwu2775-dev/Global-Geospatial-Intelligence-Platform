// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useUrbanThermalStore } from "../../../store/urbanThermalStore";
import { makeSyntheticInputs } from "../../../utils/urbanThermal/fixtures";
import { CLASS_KEYS, HOURS, emptyResult, type ThermalResult } from "../../../utils/urbanThermal/types";
import Dashboard from "./Dashboard";

/** 非零合成结果（仅供看板冒烟测试；不改共享文件）。 */
function synth(): { inputs: ReturnType<typeof makeSyntheticInputs>; result: ThermalResult } {
  const inputs = makeSyntheticInputs();
  const r = emptyResult(inputs);
  const n = r.nCells;
  for (let h = 0; h < HOURS; h++) {
    for (let i = 0; i < n; i++) {
      const imp = inputs.factors.impervious[i];
      const a = (imp - 0.4) * 4 * (0.5 + 0.5 * Math.sin(((h - 8) / 24) * 2 * Math.PI));
      r.anom[h][i] = a;
      r.contrib.surface[h][i] = a * 0.7;
      r.contrib.water[h][i] = -a * 0.1;
      r.contrib.anthro[h][i] = a * 0.3;
      r.contrib.terrain[h][i] = -a * 0.9 + a * 1.0 - a * 0.3 + 0; // 仅演示，不要求闭合
      r.temp[h][i] = r.ta[h] + a;
      r.windU[h][i] = 2 + Math.sin(i / 7); r.windV[h][i] = Math.cos(i / 5);
      r.updraft[h][i] = a * 5;
    }
    r.circulation.meanSpeed[h] = 0.5 + 0.4 * Math.sin(h / 4);
    r.circulation.maxUpdraft[h] = 8 + 6 * Math.sin(h / 3);
    r.uhi[h] = 2 * Math.sin(h / 6);
    CLASS_KEYS.forEach((k, ki) => { r.classMean[k][h] = k === "bare" ? null : (ki - 1.5) * Math.sin(h / 5); });
  }
  return { inputs, result: r };
}

beforeEach(() => {
  useUrbanThermalStore.setState({ dashboardOpen: true, result: null, inputs: null, selectedCell: null, transect: null, status: "idle" });
});
afterEach(cleanup);

describe("UrbanThermalDashboard", () => {
  it("dashboardOpen=false renders nothing", () => {
    useUrbanThermalStore.setState({ dashboardOpen: false });
    const { container } = render(<Dashboard />);
    expect(container.innerHTML).toBe("");
  });

  it("empty state (result null) is friendly and keeps the disclaimer", () => {
    const { getByText } = render(<Dashboard />);
    expect(getByText(/诊断降尺度估算，非实测地表温度/)).toBeTruthy();
    expect(getByText(/尚无分析结果/)).toBeTruthy();
  });

  it("renders all five charts with a non-zero result; transect not-ready degrades gracefully", () => {
    const { inputs, result } = synth();
    useUrbanThermalStore.setState({
      inputs, result, status: "ready", selectedCell: 30,
      transect: [[116.32, 39.87], [116.48, 39.95]],
    });
    const { container, getAllByText, getByText } = render(<Dashboard />);
    expect(container.querySelectorAll("svg[role=img]").length).toBeGreaterThanOrEqual(4);
    expect(getByText("24 小时温度曲线")).toBeTruthy();
    expect(getByText("土地利用 × 小时")).toBeTruthy();
    expect(getByText("局地环流")).toBeTruthy();
    expect(getByText(/因子贡献分解/)).toBeTruthy();
    // transect.ts 若仍是占位实现则显示"未就绪"，否则渲染剖面图——两者都不得崩溃
    expect(getAllByText(/剖面/).length).toBeGreaterThan(0);
    // 数据表切换
    const tableBtn = getAllByText("数据表")[0];
    fireEvent.click(tableBtn);
    expect(container.querySelectorAll("table").length).toBe(1);
    // 图内 null 类（裸地）在注脚中被说明
    expect(container.textContent).toContain("裸地");
  });

  it("clicking the temperature plot writes the hour into the store", () => {
    const { inputs, result } = synth();
    useUrbanThermalStore.setState({ inputs, result, status: "ready", hour: 14 });
    const { container } = render(<Dashboard />);
    const svg = container.querySelector("svg[aria-label^='24 小时']")!;
    const rect = Array.from(svg.querySelectorAll("rect")).find((r) => r.getAttribute("fill") === "transparent")!;
    rect.getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 100, right: 300, bottom: 100, x: 0, y: 0, toJSON() {} }) as DOMRect;
    act(() => { fireEvent.pointerMove(rect, { clientX: 0, clientY: 10 }); });
    act(() => { fireEvent.click(rect); });
    expect(useUrbanThermalStore.getState().hour).toBe(0);
  });

  it("no selected cell shows the guidance text", () => {
    const { inputs, result } = synth();
    useUrbanThermalStore.setState({ inputs, result, status: "ready", selectedCell: null });
    const { getByText } = render(<Dashboard />);
    expect(getByText(/在地图上点击一个格子/)).toBeTruthy();
  });
});

describe("transect with a working sampler", () => {
  beforeEach(() => vi.resetModules());
  it("renders the section and the honesty label", async () => {
    vi.doMock("../../../utils/urbanThermal/transect", () => ({
      sampleTransect: (_g: unknown, a: [number, number], b: [number, number], n = 60) =>
        Array.from({ length: n }, (_, i) => ({ distKm: (i / (n - 1)) * 10, lng: a[0] + (b[0] - a[0]) * i / (n - 1), lat: a[1] + (b[1] - a[1]) * i / (n - 1), cell: i })),
      sampleField: (_g: unknown, f: ArrayLike<number>, s: unknown[]) => s.map((_, i) => f[i] ?? null),
    }));
    const { default: D } = await import("./Dashboard");
    const { useUrbanThermalStore: store } = await import("../../../store/urbanThermalStore");
    const { inputs, result } = synth();
    store.setState({ dashboardOpen: true, inputs, result, status: "ready", transect: [[116.32, 39.87], [116.48, 39.95]] });
    const { container } = render(<D />);
    expect(container.querySelector("svg[aria-label^='剖面']")).toBeTruthy();
    expect(container.textContent).toContain("垂直结构为诊断推断，非探空实测");
    vi.doUnmock("../../../utils/urbanThermal/transect");
  });
});
