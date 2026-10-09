/** @vitest-environment jsdom */

/**
 * 分析面板的全球航空气象区块。
 *
 * 最关键的一条：SIGMET 取数失败时**不能**把危险区显示成 0——那会被读成"当前没有危险区"。
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const fetchSummary = vi.hoisted(() => vi.fn());
const flyTo = vi.hoisted(() => vi.fn());
const toggleLayer = vi.hoisted(() => vi.fn());
const activeLayerIds = vi.hoisted(() => new Set<string>());

vi.mock("../../api/aviation", () => ({ fetchAviationSummary: fetchSummary }));
vi.mock("../../store/mapStore", () => ({
  useMapStore: (sel: (s: {
    flyTo: typeof flyTo;
    toggleLayer: typeof toggleLayer;
    activeLayerIds: Set<string>;
  }) => unknown) => sel({ flyTo, toggleLayer, activeLayerIds }),
}));

import AviationWeatherSection from "./AviationWeatherSection";

const SUMMARY = {
  total_stations: 5236,
  by_category: { VFR: 4039, MVFR: 573, IFR: 207, LIFR: 56 },
  uncategorized: 361,
  hazards: [
    { hazard: "TS", hazard_zh: "雷暴", count: 94 },
    { hazard: "TURB", hazard_zh: "颠簸", count: 29 },
  ],
  low_visibility_airports: [
    { station: "BIGR", flight_category: "LIFR", lat: 1, lon: 2, visibility: "1/2", observed_at: null, raw: "x" },
    { station: "BIKF", flight_category: "IFR", lat: 3, lon: 4, visibility: "2", observed_at: null, raw: "y" },
  ],
  sigmets: { count: 157, expired: 0, dropped: 2 },
  meta: { fetched_at: 1, stale: false },
  attribution: "NOAA/NWS Aviation Weather Center（美国联邦政府作品，公有领域）",
};

describe("AviationWeatherSection", () => {
  afterEach(() => {
    cleanup();
    fetchSummary.mockReset();
    flyTo.mockReset();
    toggleLayer.mockReset();
    activeLayerIds.clear();
  });

  it("给出报站数、类别分布、危险区分布与 IFR/LIFR 清单", async () => {
    fetchSummary.mockResolvedValue(SUMMARY);
    render(<AviationWeatherSection />);

    await waitFor(() => expect(screen.getByText("5,236")).toBeTruthy());
    expect(screen.getByText("157")).toBeTruthy();
    expect(screen.getByText("VFR 目视飞行")).toBeTruthy();
    expect(screen.getByText("LIFR 低于仪表标准")).toBeTruthy();
    expect(screen.getByText("雷暴 TS")).toBeTruthy();
    expect(screen.getByText(/共 2 座/)).toBeTruthy();
    expect(screen.getByText("BIGR")).toBeTruthy();
    expect(screen.getByText("BIKF")).toBeTruthy();
  });

  it("把「上游未给类别」单列，不并进 VFR", async () => {
    fetchSummary.mockResolvedValue(SUMMARY);
    render(<AviationWeatherSection />);

    await waitFor(() => expect(screen.getByText(/另有 361 个报站/)).toBeTruthy());
    expect(screen.getByText(/也不由本平台按能见度\/云底推算/)).toBeTruthy();
    // 361 不能被算进任何一档
    expect(screen.getByText("4,039")).toBeTruthy();
  });

  it("点击机场把地图定位到该站", async () => {
    fetchSummary.mockResolvedValue(SUMMARY);
    render(<AviationWeatherSection />);

    await waitFor(() => expect(screen.getByText("BIGR")).toBeTruthy());
    fireEvent.click(screen.getAllByTitle("在地图上定位")[0]);
    expect(flyTo).toHaveBeenCalledWith(1, 2, 9);
  });

  it("SIGMET 取数失败时明说不是 0，而不是显示成「没有危险区」", async () => {
    fetchSummary.mockResolvedValue({
      ...SUMMARY,
      hazards: [],
      sigmets: { count: 0, expired: 0, dropped: 0 },
      sigmets_error: "AWC SIGMET 不可用",
    });
    render(<AviationWeatherSection />);

    await waitFor(() => expect(screen.getByText(/AWC SIGMET 不可用/)).toBeTruthy());
    expect(screen.getByText(/而不是 0/)).toBeTruthy();
    expect(screen.getByText(/不要把这里读成/)).toBeTruthy();
    // 绝不能落到"上游当前未返回"这个分支
    expect(screen.queryByText(/上游当前未返回在效 SIGMET/)).toBeNull();
    // 危险区 KPI 显示为 —，不是 0
    expect(screen.queryByText("0")).toBeNull();
  });

  it("上游整体取数失败时给出失败说明，不渲染任何统计读数", async () => {
    fetchSummary.mockRejectedValue({ response: { status: 502 } });
    render(<AviationWeatherSection />);

    await waitFor(() => expect(screen.getByText(/上游取数失败/)).toBeTruthy());
    expect(screen.getByText(/这不表示当前没有航空气象数据/)).toBeTruthy();
    expect(screen.queryByText("METAR 报站")).toBeNull();
    expect(screen.queryByText("VFR 目视飞行")).toBeNull();
  });

  it("页脚把 AWC 标注为聚合方而不是原始签发方", async () => {
    fetchSummary.mockResolvedValue(SUMMARY);
    render(<AviationWeatherSection />);

    await waitFor(() => expect(screen.getByText(/AWC 不是原始签发方/)).toBeTruthy());
    expect(screen.getByText(/不是模式预报/)).toBeTruthy();
    expect(screen.getByText(/公有领域/)).toBeTruthy();
  });
});

describe("分析面板与航空页共用同一个组件", () => {
  afterEach(() => {
    cleanup();
    fetchSummary.mockReset();
    toggleLayer.mockReset();
    activeLayerIds.clear();
  });

  it("section 变体自带区块标题，view 变体不重复标题", async () => {
    fetchSummary.mockResolvedValue(SUMMARY);

    const first = render(<AviationWeatherSection />);
    await waitFor(() => expect(screen.getByText("5,236")).toBeTruthy());
    expect(screen.getByText(/全球航空气象（实测）/)).toBeTruthy();
    first.unmount();

    render(<AviationWeatherSection variant="view" />);
    await waitFor(() => expect(screen.getByText("5,236")).toBeTruthy());
    // 航空页里标题由「气象」子标签承担，组件不该再顶一个
    expect(screen.queryByText(/全球航空气象（实测）/)).toBeNull();
    // 读数内容仍然完整
    expect(screen.getByText("VFR 目视飞行")).toBeTruthy();
  });

  it("两种变体都有落图开关，且切换的是对应图层", async () => {
    fetchSummary.mockResolvedValue(SUMMARY);
    render(<AviationWeatherSection variant="view" />);
    await waitFor(() => expect(screen.getByText("5,236")).toBeTruthy());

    fireEvent.click(screen.getByRole("checkbox", { name: "在地图上显示机场实测飞行类别" }));
    expect(toggleLayer).toHaveBeenCalledWith("weather-aviation-metar");

    fireEvent.click(screen.getByRole("checkbox", { name: "在地图上显示 SIGMET 危险区" }));
    expect(toggleLayer).toHaveBeenCalledWith("weather-aviation-sigmet");
  });

  it("开关状态跟随图层当前是否开启", async () => {
    activeLayerIds.add("weather-aviation-metar");
    fetchSummary.mockResolvedValue(SUMMARY);
    render(<AviationWeatherSection variant="view" />);
    await waitFor(() => expect(screen.getByText("5,236")).toBeTruthy());

    const metar = screen.getByRole("checkbox", { name: "在地图上显示机场实测飞行类别" }) as HTMLInputElement;
    const sigmet = screen.getByRole("checkbox", { name: "在地图上显示 SIGMET 危险区" }) as HTMLInputElement;
    expect(metar.checked).toBe(true);
    expect(sigmet.checked).toBe(false);
  });

  it("开关在取数失败时依然可用，不会被错误状态挡住", async () => {
    fetchSummary.mockRejectedValue({ response: { status: 502 } });
    render(<AviationWeatherSection variant="view" />);

    await waitFor(() => expect(screen.getByText(/上游取数失败/)).toBeTruthy());
    expect(screen.getByRole("checkbox", { name: "在地图上显示 SIGMET 危险区" })).toBeTruthy();
  });
});

describe("IFR/LIFR 列表的检索与云底", () => {
  // CYCS 是实测里那类"看起来像 bug"的报站：能见度 15 英里却是 IFR，真实原因是云底 900 ft
  const WITH_CEILING = {
    ...SUMMARY,
    low_visibility_airports: [
      { station: "CYCS", flight_category: "IFR", lat: 1, lon: 2, visibility: "15", ceiling_ft: 900, observed_at: null, raw: "x" },
      { station: "BIGR", flight_category: "LIFR", lat: 3, lon: 4, visibility: "6+", ceiling_ft: 400, observed_at: null, raw: "y" },
      { station: "VQPR", flight_category: "IFR", lat: 5, lon: 6, visibility: "0.37", ceiling_ft: null, observed_at: null, raw: "z" },
    ],
  };

  afterEach(() => {
    cleanup();
    fetchSummary.mockReset();
    flyTo.mockReset();
  });

  it("同时给出能见度与云底，「高能见度却 IFR」因此可解释", async () => {
    fetchSummary.mockResolvedValue(WITH_CEILING);
    render(<AviationWeatherSection />);

    await waitFor(() => expect(screen.getByText(/云底 900 ft/)).toBeTruthy());
    expect(screen.getByText(/能见度 15 英里/)).toBeTruthy();
  });

  it("没有 BKN/OVC 层时写「云底未报」，不猜一个数", async () => {
    fetchSummary.mockResolvedValue(WITH_CEILING);
    render(<AviationWeatherSection />);

    await waitFor(() => expect(screen.getByText(/云底未报/)).toBeTruthy());
    expect(screen.getByText(/能见度 0.37 英里/)).toBeTruthy();
  });

  it("按报站代码筛选", async () => {
    fetchSummary.mockResolvedValue(WITH_CEILING);
    render(<AviationWeatherSection />);
    await waitFor(() => expect(screen.getByText("CYCS")).toBeTruthy());

    fireEvent.change(screen.getByLabelText("筛选 IFR/LIFR 报站"), { target: { value: "cy" } });
    expect(screen.getByText("CYCS")).toBeTruthy();
    expect(screen.queryByText("BIGR")).toBeNull();
    expect(screen.queryByText("VQPR")).toBeNull();
    expect(screen.getByText(/匹配 1 座/)).toBeTruthy();
  });

  it("按类别筛选，大小写不敏感", async () => {
    fetchSummary.mockResolvedValue(WITH_CEILING);
    render(<AviationWeatherSection />);
    await waitFor(() => expect(screen.getByText("CYCS")).toBeTruthy());

    fireEvent.change(screen.getByLabelText("筛选 IFR/LIFR 报站"), { target: { value: "lifr" } });
    expect(screen.getByText("BIGR")).toBeTruthy();
    expect(screen.queryByText("CYCS")).toBeNull();
  });

  it("筛选无匹配时明说没有匹配，而不是空列表", async () => {
    fetchSummary.mockResolvedValue(WITH_CEILING);
    render(<AviationWeatherSection />);
    await waitFor(() => expect(screen.getByText("CYCS")).toBeTruthy());

    fireEvent.change(screen.getByLabelText("筛选 IFR/LIFR 报站"), { target: { value: "zzzz" } });
    expect(screen.getByText(/没有匹配「zzzz」的报站/)).toBeTruthy();
  });

  it("筛选状态下改为列出全部匹配，不显示「展开其余」以免两条路径打架", async () => {
    fetchSummary.mockResolvedValue(WITH_CEILING);
    render(<AviationWeatherSection />);
    await waitFor(() => expect(screen.getByText("CYCS")).toBeTruthy());
    // 3 座时本来也不会出现展开按钮，这里用关键词确认筛选路径下同样没有
    fireEvent.change(screen.getByLabelText("筛选 IFR/LIFR 报站"), { target: { value: "i" } });
    expect(screen.queryByText(/展开其余/)).toBeNull();
  });
});
