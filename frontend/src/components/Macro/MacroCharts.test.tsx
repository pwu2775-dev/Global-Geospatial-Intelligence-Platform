// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MacroCompareChart, MacroTrendChart } from "./MacroCharts";

afterEach(cleanup);
describe("MacroTrendChart", () => {
  it("compares countries on shared periods with separate gaps and a shared tooltip/table", () => {
    render(<MacroTrendChart times={["2021", "2022", "2023"]} values={[1, 2, 3]} primaryName="中国" label="GDP" unit="USD" source="WB" additionalSeries={[{ code: "USA", name: "美国", values: [100, null, 300], color: "#ff9900" }]} />);
    expect(screen.getByTestId("macro-trend-path-USA").getAttribute("d")?.match(/M/g)).toHaveLength(2);
    const hit = screen.getByTestId("macro-trend-hit");
    fireEvent.focus(hit); fireEvent.keyDown(hit, { key: "ArrowRight" });
    expect(screen.getByRole("tooltip").textContent).toContain("中国：2 USD");
    expect(screen.getByRole("tooltip").textContent).toContain("美国：缺失数据");
    fireEvent.click(screen.getByRole("button", { name: "数据表" }));
    expect(screen.getByRole("table").textContent).toContain("美国");
    expect(screen.getByRole("table").textContent).toContain("300 USD");
  });
  it("keeps null gaps separate from actual zero and exposes real periods and values", () => {
    const select = vi.fn();
    render(<MacroTrendChart times={["2021", "2022", "2023"]} values={[0, null, 3.1415926535]} label="GDP 增长" unit="%" source="World Bank" onSelectPeriod={select} />);
    expect(screen.getAllByTestId("macro-trend-point")).toHaveLength(2);
    expect(screen.getByTestId("macro-trend-path").getAttribute("d")?.match(/M/g)).toHaveLength(2);
    const hit = screen.getByTestId("macro-trend-hit");
    fireEvent.mouseMove(hit, { clientX: 0 });
    expect(screen.getByRole("tooltip").textContent).toContain("2021");
    expect(screen.getByRole("tooltip").textContent).toContain("0 %");
    fireEvent.keyDown(hit, { key: "ArrowRight" });
    expect(screen.getByRole("tooltip").textContent).toContain("2022");
    expect(screen.getByRole("tooltip").textContent).toContain("缺失数据");
    fireEvent.keyDown(hit, { key: "ArrowRight" });
    expect(screen.getByRole("tooltip").textContent).toContain("3.1415926535 %");
    fireEvent.keyDown(hit, { key: "Enter" });
    expect(select).toHaveBeenCalledWith("2023");
    fireEvent.mouseLeave(hit);
    expect(screen.getByRole("tooltip").textContent).toContain("2023");
  });
  it("selects an actual clicked period and shares the data table including missing records", () => {
    const select = vi.fn();
    render(<MacroTrendChart times={["2020", "2021"]} values={[12, null]} label="产出" unit="USD" source="WB" onSelectPeriod={select} />);
    fireEvent.mouseDown(screen.getByTestId("macro-trend-hit"), { clientX: 0 });
    fireEvent.mouseUp(screen.getByTestId("macro-trend-hit"), { clientX: 0 });
    expect(select).toHaveBeenCalledWith("2020");
    fireEvent.click(screen.getByRole("button", { name: "数据表" }));
    expect(screen.getAllByRole("row")).toHaveLength(3);
    expect(screen.getByRole("table").textContent).toContain("缺失数据");
    expect(screen.getByRole("table").textContent).toContain("12 USD");
  });
  it("range presets restrict records and reset returns the complete series", () => {
    render(<MacroTrendChart times={Array.from({ length: 20 }, (_, i) => String(2000 + i))} values={Array.from({ length: 20 }, (_, i) => i)} label="产出" unit="USD" source="WB" />);
    fireEvent.click(screen.getByRole("button", { name: "近 10 期" }));
    expect(screen.getAllByTestId("macro-trend-point")).toHaveLength(10);
    fireEvent.click(screen.getByRole("button", { name: "全部 / 重置" }));
    expect(screen.getAllByTestId("macro-trend-point")).toHaveLength(20);
  });
  it("clears selected range and pinned readings when changing the underlying series", () => {
    const { rerender } = render(<MacroTrendChart times={["2020", "2021"]} values={[1, 2]} label="增长" unit="%" source="WB" />);
    fireEvent.keyDown(screen.getByTestId("macro-trend-hit"), { key: "Enter" });
    expect(screen.getByText("已固定 2020")).toBeTruthy();
    rerender(<MacroTrendChart times={["2024", "2025"]} values={[9, 10]} label="增长" unit="%" source="WB" selectedPeriod="2020" />);
    expect(screen.queryByText("已固定 2020")).toBeNull();
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.mouseMove(screen.getByTestId("macro-trend-hit"), { clientX: 0 });
    expect(screen.getByRole("tooltip").textContent).toContain("2024");
    expect(screen.getByRole("tooltip").textContent).toContain("9 %");
  });
});

describe("MacroCompareChart", () => {
  it("draws negatives left of zero, keeps missing bars absent and exposes selection and raw readings", () => {
    const select = vi.fn();
    render(<MacroCompareChart label="增长率" unit="%" source="WB" period="2024" onSelectCountry={select} rows={[
      { code: "AAA", name: "甲国", flag: "us", value: -2.125, period: "2024", status: "ok" },
      { code: "BBB", name: "乙国", flag: null, value: 0, period: "2024", status: "ok" },
      { code: "CCC", name: "丙国", flag: null, value: null, period: null, status: "missing" },
      { code: "DDD", name: "丁国", flag: null, value: 4, period: "2024", status: "ok" },
    ]} />);
    expect(screen.getByAltText("甲国国旗").getAttribute("src")).toBe("/media/macro/flag-us.svg");
    expect(screen.queryByTestId("macro-bar-CCC")).toBeNull();
    expect(screen.getByTestId("macro-bar-BBB")).toBeTruthy();
    expect(screen.getByTestId("macro-bar-AAA").style.left).toBe("0%");
    expect(parseFloat(screen.getByTestId("macro-bar-DDD").style.left)).toBeGreaterThan(0);
    fireEvent.mouseEnter(screen.getByTestId("macro-compare-row-AAA"));
    expect(screen.getByRole("tooltip").textContent).toContain("2024");
    expect(screen.getByRole("tooltip").textContent).toContain("-2.125 %");
    expect(screen.getByRole("tooltip").textContent).toContain("可用");
    fireEvent.click(screen.getByTestId("macro-compare-row-AAA"));
    expect(select).toHaveBeenCalledWith("AAA");
    fireEvent.keyDown(screen.getByTestId("macro-compare-row-BBB"), { key: "Enter" });
    expect(select).toHaveBeenCalledWith("BBB");
  });
});

it('renders sparse short intraday ticks while keeping full timestamps in tooltip and table',()=>{
 const times=Array.from({length:269},(_,i)=>new Date(Date.UTC(2026,9,20,14)+i*5*60000).toISOString());
 render(<MacroTrendChart times={times} values={times.map((_,i)=>i)} label="太阳风" unit="km/s" source="NOAA"/>);
 const ticks=screen.getAllByTestId('macro-time-tick');expect(ticks.length).toBeLessThan(6);
 expect(ticks[0].childNodes[0].textContent).not.toContain('2026');
 expect(ticks[0].querySelector('title')?.textContent).toBe(times[0]);
 fireEvent.focus(screen.getByTestId('macro-trend-hit'));
 expect(screen.getByRole('tooltip').textContent).toContain(times[0]);
 fireEvent.click(screen.getByRole('button',{name:'数据表'}));
 expect(screen.getByRole('table').textContent).toContain(times[268]);
});
