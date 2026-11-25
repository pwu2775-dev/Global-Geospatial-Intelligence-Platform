/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import HistoricalYearControl from "./HistoricalYearControl";
import { useMapStore } from "../../store/mapStore";

afterEach(cleanup);
describe("HistoricalYearControl", () => {
  beforeEach(() => useMapStore.setState({ historicalMapYear: 1900 }));
  it("常用年代与步进按钮即时生效", () => {
    render(<HistoricalYearControl />);
    fireEvent.click(screen.getByRole("button", { name: "1500" }));
    expect(useMapStore.getState().historicalMapYear).toBe(1500);
    fireEvent.click(screen.getByRole("button", { name: "增加 10 年" }));
    expect(useMapStore.getState().historicalMapYear).toBe(1510);
    fireEvent.click(screen.getByRole("button", { name: "减少 100 年" }));
    expect(useMapStore.getState().historicalMapYear).toBe(1410);
  });
  it("输入年份回车提交，非法输入回退", () => {
    render(<HistoricalYearControl />);
    const input = screen.getByLabelText("历史年份（公元）") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "1066" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(useMapStore.getState().historicalMapYear).toBe(1066);
    fireEvent.change(input, { target: { value: "0" } });
    fireEvent.blur(input);
    expect(useMapStore.getState().historicalMapYear).toBe(1066);
    expect(input.value).toBe("1066");
  });
  it("拖动滑块即时改变年份", () => {
    render(<HistoricalYearControl />);
    fireEvent.change(screen.getByLabelText("拖动选择年份"), { target: { value: "1000" } });
    expect(useMapStore.getState().historicalMapYear).toBe(2025);
  });
});
