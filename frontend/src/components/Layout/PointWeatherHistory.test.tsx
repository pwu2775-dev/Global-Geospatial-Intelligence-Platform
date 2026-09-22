/** @vitest-environment jsdom */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

vi.mock("../../api/client", () => ({ default: { get: vi.fn() } }));
import apiClient from "../../api/client";
import PointWeatherHistory from "./PointWeatherHistory";

const get = apiClient.get as unknown as ReturnType<typeof vi.fn>;

function metric(name_zh: string, unit: string, years: number[]) {
  return {
    unit, name_zh,
    years: years.map((year, i) => ({ year, values: [1 + i, 2 + i, 3 + i] })),
  };
}

function resp(years: number[] = [2020, 2021, 2022]) {
  return {
    lat: 30, lon: 120, generated_at: "2026-09-22T00:00:00Z",
    baseline_from: 1991, baseline_to: 2020, current_year: 2026,
    metrics: {
      temp_max: metric("每日最高气温", "°C", years),
      temp_min: metric("每日最低气温", "°C", years),
      precipitation: metric("每日降水量", "mm", years),
      humidity: metric("日均相对湿度", "%", years),
      wind: metric("每日最大风速", "km/h", years),
    },
    source_name: "Open-Meteo Archive/Forecast API",
    source_url: "https://open-meteo.com/",
    note: null,
  };
}

beforeEach(() => { get.mockReset(); });
afterEach(() => cleanup());

describe("PointWeatherHistory", () => {
  it("加载中显示提示", () => {
    get.mockReturnValue(new Promise(() => {})); // 永不 resolve
    render(<PointWeatherHistory lat={30} lon={120} />);
    expect(screen.getByText("历史气象数据加载中…")).toBeTruthy();
  });

  it("失败态展示后端 detail", async () => {
    get.mockRejectedValue(Object.assign(new Error("x"), { response: { status: 500, data: { detail: "上游数据源不可用" } } }));
    render(<PointWeatherHistory lat={30} lon={120} />);
    await screen.findByText(/历史气象数据暂不可用：上游数据源不可用/);
  });

  it("渲染 5 个标签且默认选中最高温，可切换", async () => {
    get.mockResolvedValue({ data: resp() });
    render(<PointWeatherHistory lat={30} lon={120} />);
    await screen.findByRole("tablist", { name: "历史气象指标" });
    for (const label of ["最高温", "最低温", "降水", "湿度", "风速"]) {
      expect(screen.getByRole("tab", { name: label })).toBeTruthy();
    }
    expect(screen.getByRole("tab", { name: "最高温" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText(/每日最高气温：逐年同日对比/)).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: "风速" }));
    expect(screen.getByRole("tab", { name: "风速" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tab", { name: "最高温" }).getAttribute("aria-selected")).toBe("false");
    expect(screen.getByText(/每日最大风速：逐年同日对比/)).toBeTruthy();
  });

  it("添加更早年份：触发新请求并把结果合并进已有 years", async () => {
    get.mockResolvedValue({ data: resp([2020, 2021, 2022]) });
    render(<PointWeatherHistory lat={30} lon={120} />);
    await screen.findByRole("tablist", { name: "历史气象指标" });
    expect(get).toHaveBeenCalledTimes(1);

    get.mockResolvedValueOnce({ data: resp([2020, 2021, 2022, 2010]) });
    fireEvent.change(screen.getByLabelText("添加更早年份"), { target: { value: "2010" } });
    fireEvent.click(screen.getByText("添加"));

    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    expect(get.mock.calls[1][1]?.params?.extra_years).toBe("2010");

    // 合并后的 2010 年应出现在 YearOverlayChart 自带的「叠加年份」下拉框里
    const select = await screen.findByLabelText("叠加年份");
    await waitFor(() => expect(within(select).getByRole("option", { name: "2010" })).toBeTruthy());
  });

  it("超过 4 个额外年份时提示且不发请求", async () => {
    get.mockResolvedValue({ data: resp([2020, 2021, 2022]) });
    render(<PointWeatherHistory lat={30} lon={120} />);
    await screen.findByRole("tablist", { name: "历史气象指标" });
    expect(get).toHaveBeenCalledTimes(1);

    const input = screen.getByLabelText("添加更早年份");
    const addBtn = screen.getByText("添加");
    for (const yr of [2010, 2009, 2008, 2007]) {
      get.mockResolvedValueOnce({ data: resp([2020, 2021, 2022, yr]) });
      fireEvent.change(input, { target: { value: String(yr) } });
      fireEvent.click(addBtn);
      // eslint-disable-next-line no-await-in-loop
      await waitFor(() => expect(get).toHaveBeenCalledTimes(2 + [2010, 2009, 2008, 2007].indexOf(yr)));
    }
    expect(get).toHaveBeenCalledTimes(5); // 1 次初始 + 4 次追加

    fireEvent.change(input, { target: { value: "2006" } });
    fireEvent.click(addBtn);
    await screen.findByText("最多同时对比 4 个额外年份，请先移除一个");
    expect(get).toHaveBeenCalledTimes(5); // 未再发请求
  });
});
