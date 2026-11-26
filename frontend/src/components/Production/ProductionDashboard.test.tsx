// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { productionExportRows, productionStatus } from "./ProductionDashboard";
import type { ProductionSeries } from "../../api/production";
import { macroCsvCell } from "../Macro/macroUi";
describe("production raw record export", () => {
  it("preserves full history, null, zero, provenance and provider status", () => {
    const series: ProductionSeries = {country:"CHN",indicator:"cereal_yield",label:"谷物单产",unit:"kg/ha",time:["1960","1961","2023"],values:[0,null,12.5],source:"World Bank",source_code:"AG.YLD.CREL.KG",source_last_updated:"2026-01-01",dataset_version:"WDI-2",note:"annual",status:"ok"};
    const rows = productionExportRows(null, series, null);
    expect(rows.slice(2).map(r => r[4])).toEqual([0,null,12.5]);
    expect(rows.slice(2).map(r => r[5])).toEqual(["ok","missing","ok"]);
    expect(rows[1][6]).toContain('"source_last_updated":"2026-01-01"');
    expect(rows[1][6]).toContain('"dataset_version":"WDI-2"');
  });
  it("retains common period and missing comparison rows", () => {
    const rows = productionExportRows(null,null,{indicator:"manufacturing_share",label:"制造业",unit:"%",period:"2020",source:"World Bank",note:"common year",rows:[{code:"CHN",name:"中国",flag:"cn",period:"2020",value:0,status:"ok"},{code:"USA",name:"美国",flag:"us",period:"2020",value:null,status:"missing"}]});
    expect(rows.slice(2).map(r => [r[3],r[4],r[5]])).toEqual([["2020",0,"ok"],["2020",null,"missing"]]);
    expect(macroCsvCell("=SUM(1,1)")).toBe('"\'=SUM(1,1)"');
  });
  it("does not equate unknown or failed with missing", () => {
    expect(productionStatus("missing")).toBe("无报告值");
    expect(productionStatus("failed")).toBe("获取失败");
    expect(productionStatus()).toBe("状态未知");
  });
});
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import ProductionDashboard from "./ProductionDashboard";
import * as api from "../../api/production";
import { useLanguageStore } from "../../i18n";
import { incompleteIds } from "../../i18n/catalog";
import { PRODUCTION_INDICATOR_TEXT } from "../../i18n/catalogs/productionIndicators";
vi.mock("../../api/production", () => ({fetchProductionCatalog:vi.fn(),fetchProductionSnapshot:vi.fn(),fetchProductionSeries:vi.fn(),fetchProductionCompare:vi.fn(),fetchUnidoCatalog:vi.fn(),fetchUnidoSeries:vi.fn()}));
vi.mock("../Macro/MacroCharts", () => ({MacroTrendChart:({values,onSelectPeriod}: {values: number[]; onSelectPeriod?: (p:string)=>void}) => <div data-testid="production-trend">{values.join(",")}<button onClick={() => onSelectPeriod?.("2020")}>选定2020</button></div>,MacroCompareChart:() => <div>common compare</div>}));
const indicator = {id:"cereal_yield",label:"谷物单产",unit:"kg/ha",description:"annual",family:"agriculture" as const,source:"WB",source_code:"AG.YLD.CREL.KG",source_id:2,method_url:"https://data.worldbank.org",frequency:"annual"};
const snap = (country: string, value: number | null, status="ok") => ({country,label:country,family:"agriculture" as const,checked_at:"2026-01-01",metrics:{cereal_yield:{...indicator,value,period:"2023",status}}});
const history = (country:string,value:number) => ({country,indicator:indicator.id,label:indicator.label,unit:indicator.unit,time:["2020"],values:[value],source:"WB",note:""});
afterEach(cleanup);
beforeEach(() => {
 vi.clearAllMocks();
 vi.mocked(api.fetchProductionCatalog).mockResolvedValue({countries:[{code:"CHN",name:"中国",flag:null,lon:null,lat:null},{code:"USA",name:"美国",flag:null,lon:null,lat:null}],indicators:[indicator],country_catalog:{status:"ok"}});
 vi.mocked(api.fetchProductionSnapshot).mockImplementation(async country => snap(country,0));
 vi.mocked(api.fetchProductionSeries).mockImplementation(async country => history(country,12));
 vi.mocked(api.fetchProductionCompare).mockResolvedValue({indicator:indicator.id,label:indicator.label,unit:indicator.unit,period:null,rows:[],source:"WB",note:"no common year"});
});
describe("dashboard request integrity", () => {
 it("switches indicator data and controls without loading a different catalog", async () => {
  for (const [id, fields] of Object.entries(PRODUCTION_INDICATOR_TEXT)) expect(incompleteIds(fields), id).toEqual([]);
  try {
   useLanguageStore.getState().setLanguage("zh-CN");
   render(<ProductionDashboard/>);
   await screen.findByText("谷物单产");
   act(() => useLanguageStore.getState().setLanguage("en"));
   expect(screen.getByText("Cereal yield")).toBeTruthy();
   expect(screen.getByLabelText("Production country/region")).toBeTruthy();
   act(() => useLanguageStore.getState().setLanguage("ja"));
   expect(screen.getByText("穀物の単収")).toBeTruthy();
   expect(api.fetchProductionCatalog).toHaveBeenCalledTimes(1);
  } finally {
   act(() => useLanguageStore.setState({ language: "zh-CN", manual: false }));
  }
 });
 it("cancels obsolete country history and ignores its late response", async () => {
  let finish!: (value: api.ProductionSeries) => void;
  vi.mocked(api.fetchProductionSeries).mockImplementation(country => country === "CHN" ? new Promise(resolve => {finish=resolve;}) : Promise.resolve(history(country,99)));
  render(<ProductionDashboard/>);
  await waitFor(() => expect(api.fetchProductionSeries).toHaveBeenCalledTimes(1));
  const signal=vi.mocked(api.fetchProductionSeries).mock.calls[0][4];
  fireEvent.change(screen.getByLabelText("生产国家地区"),{target:{value:"USA"}});
  await waitFor(() => expect(screen.getByTestId("production-trend").textContent).toContain("99"));
  expect(signal?.aborted).toBe(true);
  await act(async () => finish(history("CHN",777)));
  expect(screen.getByTestId("production-trend").textContent).not.toContain("777");
 });
 it("year selection preserves loaded history and floating view shares state", async () => {
  render(<ProductionDashboard/>);
  await screen.findByTestId("production-trend");
  fireEvent.click(screen.getByText("选定2020"));
  await waitFor(() => expect(api.fetchProductionSnapshot).toHaveBeenLastCalledWith("CHN","2020","agriculture",expect.any(AbortSignal)));
  expect(api.fetchProductionSeries).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByLabelText("打开生产大屏分析"));
  expect((screen.getAllByLabelText("生产报告年份") as HTMLSelectElement[]).map(s=>s.value)).toEqual(["2020","2020"]);
  fireEvent.change(screen.getAllByLabelText("生产国家地区")[1],{target:{value:"USA"}});
  await waitFor(() => expect((screen.getAllByLabelText("生产国家地区") as HTMLSelectElement[]).map(s=>s.value)).toEqual(["USA","USA"]));
 });
 it("distinguishes real zero and failed observations", async () => {
  render(<ProductionDashboard/>);
  await screen.findByTestId("production-trend");
  expect(screen.getByText("0")).toBeTruthy();
  expect(screen.getByText("可用")).toBeTruthy();
  vi.mocked(api.fetchProductionSnapshot).mockResolvedValue(snap("USA",null,"failed"));
  fireEvent.change(screen.getByLabelText("生产国家地区"),{target:{value:"USA"}});
  await screen.findByText("获取失败");
  expect(screen.queryByText("0")).toBeNull();
 });
});

describe("shared industrial selection across sidebar and expanded view", () => {
 it("shares dataset, metric, activity and cadence, including CIP empty activity catalogs", async () => {
  vi.mocked(api.fetchProductionCatalog).mockResolvedValue({countries:[{code:"CHN",name:"中国",flag:null,lon:null,lat:null}],indicators:[{...indicator,id:"manufacturing_value",family:"industry"}],country_catalog:{status:"ok"}});
  vi.mocked(api.fetchUnidoCatalog).mockImplementation(async dataset => ({dataset,status:"ok",countries:[{c:"China",iso3:"CHN"}],variables:dataset === "IIP" ? [{c:"52"},{c:"53"}] : [{c:"cip"},{c:"cipRank"}],activities:dataset === "CIP" ? [] : [{c:"C"},{c:"B"}],periods:[]}));
  vi.mocked(api.fetchUnidoSeries).mockImplementation(async (country,dataset,variable,activity,frequency) => ({country,dataset,variable,activity,frequency,unit:"index",source:"UNIDO",source_url:"https://stat.unido.org",time:[],values:[],status:"missing"}));
  render(<ProductionDashboard/>);
  fireEvent.click(screen.getByRole("button",{name:/^工业$/}));
  fireEvent.click(screen.getByRole("button",{name:"打开 UNIDO 工业统计监测"}));
  await screen.findByLabelText("UNIDO 指标");
  await waitFor(() => expect(api.fetchUnidoSeries).toHaveBeenCalled());
  fireEvent.change(screen.getByLabelText("UNIDO 指标"),{target:{value:"52"}});
  fireEvent.change(screen.getByLabelText("UNIDO 行业"),{target:{value:"B"}});
  fireEvent.change(screen.getByLabelText("报告频率"),{target:{value:"quarterly"}});
  fireEvent.click(screen.getByLabelText("打开生产大屏分析"));
  await waitFor(() => expect((screen.getAllByLabelText("UNIDO 指标") as HTMLSelectElement[]).map(s=>s.value)).toEqual(["52"]));
  expect((screen.getAllByLabelText("UNIDO 行业") as HTMLSelectElement[]).map(s=>s.value)).toEqual(["B"]);
  expect((screen.getAllByLabelText("报告频率") as HTMLSelectElement[]).map(s=>s.value)).toEqual(["quarterly"]);
  fireEvent.change(screen.getByLabelText("数据库"),{target:{value:"CIP"}});
  await waitFor(() => expect(api.fetchUnidoSeries).toHaveBeenLastCalledWith("CHN","CIP","cip","C","annual",expect.any(AbortSignal)));
  expect((screen.getAllByLabelText("数据库") as HTMLSelectElement[]).map(s=>s.value)).toEqual(["CIP"]);
  expect(screen.queryByLabelText("UNIDO 行业")).toBeNull();
  fireEvent.change(screen.getByLabelText("UNIDO 指标"),{target:{value:"cipRank"}});
  await waitFor(() => expect((screen.getAllByLabelText("UNIDO 指标") as HTMLSelectElement[]).map(s=>s.value)).toEqual(["cipRank"]));
 });
});
