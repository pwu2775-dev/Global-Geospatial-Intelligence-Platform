// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api/client", () => ({ default: { get: vi.fn() } }));
vi.mock("../MapView/LayerPanel", () => ({
  LAYER_ZH: { "weather-wind": { name: "风场", desc: "10m 风" }, "weather-cyclones": { name: "台风/飓风", desc: "路径" } },
}));
vi.mock("./HistoricalTyphoonSection", () => ({ default: ({ onGoLocalData }: any) => <button onClick={onGoLocalData}>历史台风占位</button> }));

import apiClient from "../../api/client";
import { resetClimateStore, useClimateStore } from "../../store/climateStore";
import { useMapStore } from "../../store/mapStore";
import type { ClimateOverview, Indicator } from "../../utils/globalClimate/types";
import ClimatePanel from "./ClimatePanel";
import Overview from "./Overview";

const get = apiClient.get as unknown as ReturnType<typeof vi.fn>;

const ind = (o: Partial<Indicator>): Indicator => ({
  id: "co2", name_zh: "大气 CO₂", unit: "ppm", group: "ghg", available: true, latest_value: 425.1234, latest_label: "2026-07",
  change_label: "较 10 年前 +25.6 ppm", spark: [400, 410, 420, 425], source_name: "NOAA GML", source_url: "https://gml.noaa.gov", fetched_at: "2026-09-20T00:00:00Z", note: null, ...o,
});
const OVERVIEW: ClimateOverview = {
  generated_at: "2026-09-21T00:00:00Z",
  indicators: [
    ind({}),
    ind({ id: "seaice", name_zh: "北极海冰范围", group: "cryosphere", available: false, latest_value: null, spark: [], note: "上游 502：连接失败" }),
  ],
  gaps: [{ id: "sea_level", name: "全球平均海平面上升", reason: "尚未找到可直接读取的可靠公开数据文件，暂不提供" }],
};

beforeEach(() => { get.mockReset(); resetClimateStore(); useMapStore.setState({ activeLayerIds: new Set<string>() }); });
afterEach(cleanup);

describe("Overview", () => {
  it("指标卡显示名称/数值/单位/时间/变化/来源；不可用显示灰色「暂无」+原因；海平面卡无曲线", async () => {
    get.mockResolvedValue({ data: OVERVIEW });
    render(<Overview />);
    await waitFor(() => expect(screen.getByTestId("ind-co2")).toBeTruthy());
    const co2 = screen.getByTestId("ind-co2");
    expect(co2.textContent).toContain("大气 CO₂");
    expect(co2.textContent).toContain("425.1");
    expect(co2.textContent).toContain("ppm");
    expect(co2.textContent).toContain("2026-07");
    expect(co2.textContent).toContain("较 10 年前 +25.6 ppm");
    expect(co2.textContent).toContain("NOAA GML");
    expect(co2.querySelector("svg")).toBeTruthy(); // 迷你趋势线

    const ice = screen.getByTestId("ind-seaice");
    expect(ice.getAttribute("data-state")).toBe("unavailable");
    expect(ice.textContent).toContain("暂无");
    expect(ice.textContent).toContain("上游 502：连接失败");
    expect(ice.querySelector("svg")).toBeNull();

    const gap = screen.getByTestId("gap-sea_level");
    expect(gap.textContent).toContain("暂无");
    expect(gap.textContent).toContain("尚未找到可直接读取的可靠公开数据文件");
    expect(gap.querySelector("svg")).toBeNull();
    expect(gap.querySelector("path")).toBeNull();
  });

  it("点击可用指标卡进入趋势页并选中该指标", async () => {
    get.mockResolvedValue({ data: OVERVIEW });
    render(<Overview />);
    await waitFor(() => screen.getByTestId("ind-co2"));
    fireEvent.click(screen.getByTestId("ind-co2"));
    expect(useClimateStore.getState().page).toBe("trends");
    expect(useClimateStore.getState().selectedIndicator).toBe("co2");
  });

  it("加载失败明写后端 detail 且可重试", async () => {
    get.mockRejectedValueOnce({ response: { status: 502, data: { detail: "无缓存且上游失败" } } });
    render(<Overview />);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("无缓存且上游失败"));
    get.mockResolvedValueOnce({ data: OVERVIEW });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "重试" })); });
    await waitFor(() => screen.getByTestId("ind-co2"));
  });
});

describe("ClimatePanel", () => {
  it("四个子页切换；趋势页 CO₂ 显示近 10 年年均增速与 R²", async () => {
    // 月序列 2014-01..2026-12：v = 400 + 0.2*月序号 -> 每年 +2.4
    const pts = Array.from({ length: 156 }, (_, i) => ({
      t: `${2014 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`, v: 400 + 0.2 * i,
    }));
    get.mockImplementation((url: string) => {
      if (url === "/climate/overview") return Promise.resolve({ data: OVERVIEW });
      if (url === "/climate/series/co2") return Promise.resolve({ data: { id: "co2", name_zh: "大气 CO₂", unit: "ppm", source_name: "NOAA", source_url: "https://x.org", fetched_at: "2026-09-20T00:00:00Z", kind: "monthly", points: pts, note: null } });
      return Promise.reject({ response: { status: 502, data: { detail: "无" } } });
    });
    const goLocal = vi.fn();
    render(<ClimatePanel onGoLocalData={goLocal} />);
    fireEvent.click(screen.getByRole("tab", { name: "趋势" }));
    await waitFor(() => expect(screen.getByTestId("trend-summary")).toBeTruthy());
    const t = screen.getByTestId("trend-summary").textContent!;
    expect(t).toContain("近 10 年年均增速");
    expect(t).toContain("+2.40 ppm/年");
    expect(t).toContain("R² = 1.000");

    fireEvent.click(screen.getByRole("tab", { name: "台风" }));
    const btn = await screen.findByText("历史台风占位");
    fireEvent.click(btn);
    expect(goLocal).toHaveBeenCalled();
    expect(screen.getByText(/当前没有现役热带气旋/)).toBeTruthy();
  });

  it("大气页：空气质量排名可切换指标，开关图层与图层面板状态同步", async () => {
    get.mockResolvedValue({ data: { generated_at: "2026-09-21T00:00:00Z", source: "Open-Meteo", cities: [
      { name: "A", name_zh: "甲城", country: "X", lat: 1, lon: 2, pm2_5: 80, us_aqi: 100, level: "中等", color: "#ffff00", time: "t" },
      { name: "B", name_zh: "乙城", country: "X", lat: 3, lon: 4, pm2_5: 10, us_aqi: 200, level: "非常不健康", color: "#8f3f97", time: "t" },
    ] } });
    render(<ClimatePanel onGoLocalData={() => {}} />);
    fireEvent.click(screen.getByRole("tab", { name: "大气" }));
    await waitFor(() => expect(screen.getAllByTestId("bar-row").length).toBe(2));
    expect(screen.getAllByTestId("bar-row")[0].textContent).toContain("甲城"); // PM2.5 最高
    fireEvent.click(screen.getByRole("button", { name: "US AQI" }));
    expect(screen.getAllByTestId("bar-row")[0].textContent).toContain("乙城");

    fireEvent.click(screen.getByLabelText("在地图上显示城市空气质量"));
    expect(useMapStore.getState().activeLayerIds.has("climate-air-quality")).toBe(true);
    fireEvent.click(screen.getByLabelText("风场"));
    expect(useMapStore.getState().activeLayerIds.has("weather-wind")).toBe(true);
    // 未在 LAYER_ZH 里的图层回退显示 id
    expect(screen.getByLabelText("weather-ocean-current")).toBeTruthy();

    const fly = vi.fn();
    act(() => { useMapStore.setState({ flyTo: fly }); });
    fireEvent.click(screen.getAllByTestId("bar-row")[0]);
    expect(fly).toHaveBeenCalledWith(3, 4, 9);
  });

  it("大气页失败态显示原因", async () => {
    get.mockRejectedValue({ response: { status: 502, data: { detail: "Open-Meteo 不可达" } } });
    render(<ClimatePanel onGoLocalData={() => {}} />);
    fireEvent.click(screen.getByRole("tab", { name: "大气" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Open-Meteo 不可达"));
  });
});
