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

vi.mock("../../api/aviation", () => ({ fetchAviationSummary: fetchSummary }));
vi.mock("../../store/mapStore", () => ({
  useMapStore: (sel: (s: { flyTo: typeof flyTo }) => unknown) => sel({ flyTo }),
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
