/** @vitest-environment jsdom */

/**
 * 宏观「民生与治理」—— 人类发展指数 HDI 卡片。
 *
 * 最关键的一条：**缺失 = `—`，绝不写 0**（0.0 是 HDI 的合法下界）；口径 note 必须出现
 * 「不是民权/自由」；HDI 数值按 3 位小数显示。
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchHdiSnapshot = vi.hoisted(() => vi.fn());
const fetchHdiCatalog = vi.hoisted(() => vi.fn());
const fetchHdiSeries = vi.hoisted(() => vi.fn());
vi.mock("../../api/hdi", () => ({ fetchHdiSnapshot, fetchHdiCatalog, fetchHdiSeries }));
vi.mock("./MacroCharts", () => ({ MacroTrendChart: ({ label }: {label: string}) => <div>{label}</div> }));
vi.mock("../../store/macroStore", () => ({
  useMacroStore: (sel: (s: { country: string }) => unknown) => sel({ country: "CHN" }),
}));

import HdiCard from "./HdiCard";

beforeEach(() => {
  fetchHdiSnapshot.mockReset();
  fetchHdiSeries.mockReset();
  fetchHdiCatalog.mockResolvedValue({ indicators: [{id: "hdi", minYear: 1990, maxYear: 2023}], dataset: {version: "2025 HDR"} });
});

afterEach(cleanup);

describe("HdiCard", () => {
  it("cancels an open historical series instead of reusing another country's cache", async () => {
    fetchHdiSnapshot.mockResolvedValue({country: "China", value: .797, period: "2023", unit: "指数"});
    fetchHdiSeries.mockResolvedValue({label:"China trend",time:["2023"],values:[.797],unit:"指数"});
    const view = render(<HdiCard country="CHN" />);
    await screen.findByText("0.797");
    fireEvent.click(screen.getByText("查看趋势"));
    await screen.findByText("China trend");
    const signal = fetchHdiSeries.mock.calls[0][4];
    fetchHdiSeries.mockResolvedValue({label:"USA trend",time:["2023"],values:[.938],unit:"指数"});
    view.rerender(<HdiCard country="USA" />);
    expect(signal.aborted).toBe(true);
    expect(screen.queryByText("China trend")).toBeNull();
    await screen.findByText("USA trend");
    expect(fetchHdiSeries).toHaveBeenLastCalledWith("USA", "hdi", 1990, 2023, expect.any(AbortSignal));
  });
  it("aborts old requests when country or selected year changes", async () => {
    fetchHdiSnapshot.mockResolvedValue({country: "China", value: 0, period: "2023", unit: "指数"});
    const view = render(<HdiCard country="CHN" year="2023" />);
    await screen.findByText("0.000");
    const signal = fetchHdiSnapshot.mock.calls[0][2];
    view.rerender(<HdiCard country="USA" year="2022" />);
    expect(signal.aborted).toBe(true);
    await waitFor(() => expect(fetchHdiSnapshot).toHaveBeenLastCalledWith("USA", "2022", expect.any(AbortSignal)));
    expect(await screen.findByText(/2025 HDR/)).toBeTruthy();
  });
  it("HDI 有值时显示三位小数与口径 note（不是民权/自由）", async () => {
    fetchHdiSnapshot.mockResolvedValue({
      iso3: "CHN", country: "China", indicator: "hdi", label: "人类发展指数 HDI",
      unit: "指数(0–1)", period: "2022", value: 0.788, status: "ok",
      hdicode: "High", note: "HDI 是综合指数，不是民权/自由/治理评分；缺失不代表 0。",
    });
    render(<HdiCard />);
    await waitFor(() => expect(screen.getByText("0.788")).toBeTruthy());
    expect(screen.getByText(/not 民权\/自由|不是民权/)).toBeTruthy();
  });

  it("HDI 缺失时显示 —，绝不显示 0", async () => {
    fetchHdiSnapshot.mockResolvedValue({
      iso3: "WLD", country: "全球", indicator: "hdi", label: "人类发展指数 HDI",
      unit: "指数(0–1)", period: null, value: null, status: "missing",
      note: "HDI 不是民权/自由评分。",
    });
    render(<HdiCard />);
    await waitFor(() => expect(screen.getByText("—")).toBeTruthy());
    expect(screen.queryByText(/^0(\.0+)?$/)).toBeNull();
  });

  it("后端返回 error 时如实显示，不显示数值", async () => {
    fetchHdiSnapshot.mockResolvedValue({
      iso3: "CHN", country: "China", indicator: "hdi", label: "人类发展指数 HDI",
      unit: "指数(0–1)", period: null, value: null, status: "missing",
      error: "UNDP HDI 数据不可用（需先下载本地数据集）",
    });
    render(<HdiCard />);
    await waitFor(() => expect(screen.getByText(/需先下载本地数据集/)).toBeTruthy());
    expect(screen.queryByText("0.788")).toBeNull();
  });
});
