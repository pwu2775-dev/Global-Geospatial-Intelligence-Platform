/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import HistoricalTimeline from "./HistoricalTimeline";
import { useMapStore } from "../../store/mapStore";

afterEach(cleanup);
describe("HistoricalTimeline", () => {
  beforeEach(() => useMapStore.setState({ historicalMapYear: 1900, activeBasemapId: "openhistoricalmap" }));
  it("非 OHM 底图时不显示", () => {
    useMapStore.setState({ activeBasemapId: "carto-dark" });
    render(<HistoricalTimeline />);
    expect(screen.queryByRole("group", { name: "历史时间轴" })).toBeNull();
  });
  it("步进、拖动与输入都改变共享年份", () => {
    render(<HistoricalTimeline />);
    fireEvent.click(screen.getByRole("button", { name: "时间轴减少 10 年" }));
    expect(useMapStore.getState().historicalMapYear).toBe(1890);
    fireEvent.click(screen.getByRole("button", { name: "时间轴增加 1 年" }));
    expect(useMapStore.getState().historicalMapYear).toBe(1891);
    fireEvent.change(screen.getByLabelText("时间轴"), { target: { value: "1000" } });
    expect(useMapStore.getState().historicalMapYear).toBe(2025);
    const input = screen.getByLabelText("时间轴年份");
    fireEvent.change(input, { target: { value: "1066" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(useMapStore.getState().historicalMapYear).toBe(1066);
  });
});
