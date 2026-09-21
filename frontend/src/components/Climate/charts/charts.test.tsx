// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import LineChart from "./LineChart";
import YearOverlayChart from "./YearOverlayChart";
import BarRanking from "./BarRanking";
import Sparkline from "./Sparkline";
import { trendOverLastYears } from "../../../utils/globalClimate/analysis";

afterEach(cleanup);
const source = { name: "测试源", url: "https://example.org/x", fetchedAt: "2026-09-20T00:00:00Z" };

// 40 个年点：2000..2039，v = 400 + 2*(year-2000)
const yearly = Array.from({ length: 40 }, (_, i) => ({ t: String(2000 + i), v: 400 + 2 * i }));

describe("LineChart", () => {
  it("渲染标题(含单位)、来源、更新时间，悬停十字线读数为最近点的精确值", () => {
    render(<LineChart title="二氧化碳" unit="ppm" points={yearly} source={source} digits={1} />);
    expect(screen.getByText("二氧化碳（ppm）")).toBeTruthy();
    expect(screen.getByText(/测试源/)).toBeTruthy();
    expect(screen.getByText(/数据更新：2026-09-2\d/)).toBeTruthy();
    const hit = screen.getByTestId("line-hit");
    // jsdom 中 rect 宽为 0 -> 回退按绘图区宽度；clientX=0 对应最左端 = 2000 年，值 400.0
    fireEvent.mouseMove(hit, { clientX: 0, clientY: 10 });
    const tip = screen.getByRole("tooltip");
    expect(tip.textContent).toContain("2000");
    expect(tip.textContent).toContain("400.0 ppm");
    fireEvent.mouseLeave(hit);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("时间范围预设：近 10 年只保留末尾 10 年跨度", () => {
    render(<LineChart title="二氧化碳" unit="ppm" points={yearly} source={source} />);
    fireEvent.click(screen.getByRole("button", { name: "近 10 年" }));
    expect(screen.getByRole("button", { name: "近 10 年" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "数据表" }));
    // 数据表倒序：首行为 2039；窗口下界 2039.5-10=2029.5 含端点，即 2029..2039 共 11 个点
    const rows = screen.getAllByRole("row");
    expect(rows.length).toBe(1 + 11);
    expect(rows[1].textContent).toContain("2039");
  });

  it("趋势线：显示所用区间与 R²", () => {
    const trend = trendOverLastYears(yearly, 10)!;
    render(<LineChart title="二氧化碳" unit="ppm" points={yearly} source={source} trend={trend} trendLabel="近 10 年趋势" />);
    expect(screen.getByText(/近 10 年趋势区间 2030 – 2039/)).toBeTruthy();
    expect(screen.getByText(/R² = 1\.000/)).toBeTruthy();
  });

  it("有效点不足时明示而不是画空图", () => {
    render(<LineChart title="x" unit="u" points={[{ t: "2000", v: null }]} source={source} />);
    expect(screen.getByText(/有效数据不足/)).toBeTruthy();
  });
});

// 三个年份、各 366 天：year = base + day*0.01
const mkYear = (year: number, base: number, last = 366) =>
  ({ year, values: Array.from({ length: 366 }, (_, d) => (d < last ? base + d * 0.01 : null)) });
const YEARS = [mkYear(1995, 10), mkYear(2005, 12), mkYear(2010, 8), mkYear(2024, 14, 200)];

describe("YearOverlayChart", () => {
  it("默认高亮最近年 + 同日最高/最低年，显示排名与基线偏差", () => {
    render(<YearOverlayChart title="全球 2 m 气温" unit="°C" years={YEARS} source={source} />);
    expect(screen.getByRole("button", { name: /隐藏 2024 年/ }).textContent).toContain("最近年");
    expect(screen.getByRole("button", { name: /隐藏 2005 年/ }).textContent).toContain("同日最高");
    expect(screen.getByRole("button", { name: /隐藏 2010 年/ }).textContent).toContain("同日最低");
    const s = screen.getByTestId("today-summary").textContent!;
    // 2024 最后有效日下标 199；值 14+1.99=15.99，为 4 年中最高 -> 排第 1 高
    expect(s).toContain("在 4 年记录中排第 1 高");
    // 基线 1995/2005/2010 同日均值 = (10+12+8)/3 + 1.99 = 11.99；偏差 4.00
    expect(s).toContain("+4.00");
    expect(s).toContain("同日历史最高 2005");
  });

  it("图例点击隐藏某年后，该年从数据表列中消失", () => {
    render(<YearOverlayChart title="t" unit="°C" years={YEARS} source={source} />);
    fireEvent.click(screen.getByRole("button", { name: "数据表" }));
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toContain("2005");
    fireEvent.click(screen.getByRole("button", { name: "图表" }));
    fireEvent.click(screen.getByRole("button", { name: /隐藏 2005 年/ }));
    expect(screen.getByRole("button", { name: /显示 2005 年/ }).getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "数据表" }));
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).not.toContain("2005");
  });

  it("悬停十字线读数：第 0 天各年精确值与基线均值", () => {
    render(<YearOverlayChart title="t" unit="°C" years={YEARS} source={source} />);
    fireEvent.mouseMove(screen.getByTestId("overlay-hit"), { clientX: 0, clientY: 5 });
    const tip = screen.getByRole("tooltip").textContent!;
    expect(tip).toContain("1 月 1 日");
    expect(tip).toContain("14.00 °C"); // 2024
    expect(tip).toContain("12.00 °C"); // 2005
    expect(tip).toContain("10.00 °C"); // 均值 (10+12+8)/3
  });

  it("下拉叠加额外年份", () => {
    render(<YearOverlayChart title="t" unit="°C" years={YEARS} source={source} />);
    expect(screen.queryByRole("button", { name: /隐藏 1995 年/ })).toBeNull();
    fireEvent.change(screen.getByLabelText("叠加年份"), { target: { value: "1995" } });
    expect(screen.getByRole("button", { name: /隐藏 1995 年/ })).toBeTruthy();
  });
});

describe("BarRanking / Sparkline", () => {
  it("行点击回调、无回调时不可点击", () => {
    const onRow = vi.fn();
    const items = [
      { key: "a", label: "甲", value: 10, valueText: "10 Mt" },
      { key: "b", label: "乙", value: 5, valueText: "5 Mt", color: "#ff0000" },
    ];
    const { unmount } = render(<BarRanking title="排名" items={items} source={source} valueHead="Mt" onRowClick={onRow} />);
    fireEvent.click(screen.getAllByTestId("bar-row")[1]);
    expect(onRow).toHaveBeenCalledWith(items[1]);
    unmount();
    render(<BarRanking title="排名" items={items} source={source} valueHead="Mt" />);
    expect(screen.getAllByTestId("bar-row")[0].getAttribute("tabindex")).toBeNull();
  });

  it("Sparkline 少于 2 点不渲染", () => {
    const { container } = render(<Sparkline values={[1]} label="x" />);
    expect(container.querySelector("svg")).toBeNull();
    const r2 = render(<Sparkline values={[1, 2, 3]} label="y" />);
    expect(r2.container.querySelector("path")).toBeTruthy();
  });
});
