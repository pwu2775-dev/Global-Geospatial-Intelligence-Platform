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

  it("「浮窗查看」打开一个传送到 body 的浮窗，展示采样地点/经纬度/数据时间，且原内联图表不消失", async () => {
    get.mockResolvedValue({ data: resp() });
    render(<PointWeatherHistory lat={30} lon={120} placeName="上海市" />);
    await screen.findByRole("tablist", { name: "历史气象指标" });

    expect(screen.queryByRole("dialog", { name: "历史气象参考浮窗" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "以浮窗放大显示历史气象参考" }));

    const dialog = await screen.findByRole("dialog", { name: "历史气象参考浮窗" });
    expect(dialog.parentElement).toBe(document.body); // 确认走了 createPortal，不是原地渲染
    expect(within(dialog).getByText("上海市")).toBeTruthy();
    // 原侧栏内联的标签页仍在（不受浮窗打开影响），所以同名标签会有两份
    expect(screen.getAllByRole("tab", { name: "最高温" }).length).toBe(2);

    fireEvent.click(within(dialog).getByRole("button", { name: "关闭浮窗" }));
    expect(screen.queryByRole("dialog", { name: "历史气象参考浮窗" })).toBeNull();
  });

  it("浮窗内容区实测高度较大时，图表 SVG 会跟着变高，而不是维持内联侧栏的固定高度（此前的空白 bug）", async () => {
    // jsdom 不做真实布局，clientHeight 恒为 0；把 HTMLDivElement.prototype.clientHeight
    // 打个桩，模拟"浮窗被拖得很高"时 ChartFrame 内部 ResizeObserver 量出的真实可用高度。
    const proto = HTMLDivElement.prototype;
    const orig = Object.getOwnPropertyDescriptor(proto, "clientHeight");
    Object.defineProperty(proto, "clientHeight", { configurable: true, get: () => 900 });
    try {
      get.mockResolvedValue({ data: resp() });
      render(<PointWeatherHistory lat={30} lon={120} />);
      await screen.findByRole("tablist", { name: "历史气象指标" });
      fireEvent.click(screen.getByRole("button", { name: "以浮窗放大显示历史气象参考" }));
      const dialog = await screen.findByRole("dialog", { name: "历史气象参考浮窗" });

      const svgs = within(dialog).getAllByRole("img", { name: /逐年同日对比图/ });
      const modalSvgHeight = Number(svgs[0].getAttribute("height"));
      // 内联侧栏那份（不在 dialog 里）应该仍是未拉伸的默认高度 210。
      const inlineSvg = screen.getAllByRole("img", { name: /逐年同日对比图/ }).find((s) => !dialog.contains(s))!;
      expect(Number(inlineSvg.getAttribute("height"))).toBe(210);
      expect(modalSvgHeight).toBeGreaterThan(210);
    } finally {
      if (orig) Object.defineProperty(proto, "clientHeight", orig);
    }
  });
});
