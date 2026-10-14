// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import IndustrialMonitor, { industrialFrequencyLabel } from "./IndustrialMonitor";
import { fetchUnidoCatalog, fetchUnidoSeries } from "../../api/production";
vi.mock("../../api/production", () => ({fetchUnidoCatalog:vi.fn(),fetchUnidoSeries:vi.fn()}));
vi.mock("../Macro/MacroCharts", () => ({MacroTrendChart:()=> <div>industrial chart</div>}));
afterEach(() => {cleanup(); vi.clearAllMocks();});
describe("independent industrial monitoring", () => {
 it("retains actual cadence labels", () => {expect(industrialFrequencyLabel("monthly")).toBe("月度"); expect(industrialFrequencyLabel("quarterly")).toBe("季度"); expect(industrialFrequencyLabel("annual")).toBe("年度");});
 it("reports unavailable upstream without plotting invented observations", async () => {
  vi.mocked(fetchUnidoCatalog).mockResolvedValue({dataset:"IIP",status:"unavailable",countries:[],variables:[],activities:[],periods:[]});
  render(<IndustrialMonitor country="CHN"/>);
  await screen.findByText("UNIDO 源站暂不可用，请稍后重新打开。");
  expect(fetchUnidoSeries).not.toHaveBeenCalled();
  expect(screen.queryByText("industrial chart")).toBeNull();
 });
 it("uses dynamic catalog selections, annual CIP and raw unconverted units", async () => {
  vi.mocked(fetchUnidoCatalog).mockImplementation(async dataset => ({dataset,status:"ok",countries:[{c:"China",iso3:"CHN"}],variables:[{c:dataset === "IIP" ? "53" : "cip",lang:{en:"Published metric"}}],activities:dataset === "CIP" ? [] : [{c:"C",lang:{en:"Manufacturing"}}],periods:[]}));
  vi.mocked(fetchUnidoSeries).mockImplementation(async (country,dataset,variable,activity,frequency) => ({country,dataset,variable,activity,frequency,unit:"source-defined (unconverted)",source:"UNIDO",source_url:"https://stat.unido.org",time:["2020"],values:[0],status:"ok"}));
  render(<IndustrialMonitor country="CHN"/>);
  await waitFor(() => expect(fetchUnidoSeries).toHaveBeenCalledWith("CHN","IIP","53","C","monthly",expect.any(AbortSignal)));
  fireEvent.change(screen.getByLabelText("数据库"),{target:{value:"CIP"}});
  await waitFor(() => expect(fetchUnidoSeries).toHaveBeenLastCalledWith("CHN","CIP","cip","C","annual",expect.any(AbortSignal)));
  await screen.findByText("单位遵循源定义，保留原始数值，未换算成百分比。");
  expect(screen.queryByLabelText("UNIDO 行业")).toBeNull();
 });
});
