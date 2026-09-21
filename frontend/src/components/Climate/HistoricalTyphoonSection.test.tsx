/** @vitest-environment jsdom */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

vi.mock("../../api/client", () => ({ default: { get: vi.fn() } }));
import apiClient from "../../api/client";
import HistoricalTyphoonSection from "./HistoricalTyphoonSection";
import { useTyphoonHistoryStore } from "../../store/typhoonHistoryStore";

const get = apiClient.get as unknown as ReturnType<typeof vi.fn>;

const storm = (sid: string, name: string | null, w: number) => ({
  sid, name, season: 2013, basin: "WP", subbasin: null, start_time: "2013-11-03 00:00:00", end_time: "2013-11-11 00:00:00",
  max_wind_kt: w, min_pres_mb: 895, max_sshs: 5, category: "C5", catname: "5级", color: "#f00", landfall: true,
});
const P = (t: string, wind: number | null, pres: number | null) =>
  ({ t, lat: 10, lon: 130, wind_kt: wind, pres_mb: pres, sshs: null, category: "TS", color: "#fff", nature: "TS", dist2land_km: null });
const detail = { ...storm("S1", "HAIYAN", 170), points: [P("2013-11-05 00:00:00", 60, 990), P("2013-11-06 00:00:00", 170, 895), P("2013-11-07 00:00:00", null, null)], track: { type: "FeatureCollection", features: [] } };

function route(map: Record<string, any>) {
  get.mockImplementation((url: string) => {
    for (const k of Object.keys(map)) if (url.startsWith(k)) {
      const v = map[k];
      return v instanceof Error ? Promise.reject(v) : Promise.resolve({ data: v });
    }
    return Promise.reject(new Error("未 mock: " + url));
  });
}
const okStatus = { available: true, storms: 2000, points: 1, from_year: 1980, to_year: 2025, built_at: "x" };

beforeEach(() => { get.mockReset(); useTyphoonHistoryStore.getState().reset(); });
afterEach(() => cleanup());

describe("HistoricalTyphoonSection", () => {
  it("库缺失：显示引导，按钮回调，且不请求 search", async () => {
    route({ "/typhoons/history/status": { ...okStatus, available: false } });
    const go = vi.fn();
    render(<HistoricalTyphoonSection onGoLocalData={go} />);
    await screen.findByText("历史台风数据库尚未下载");
    fireEvent.click(screen.getByLabelText("前往本地数据下载"));
    expect(go).toHaveBeenCalledTimes(1);
    expect(get.mock.calls.some((c) => String(c[0]).includes("/search"))).toBe(false);
  });

  it("库存在：渲染检索结果与统计小结，含数据来源与单位说明", async () => {
    route({
      "/typhoons/history/status": okStatus,
      "/typhoons/history/seasons": { years: [2013], basins: [{ code: "WP", name_zh: "西北太平洋", count: 5 }] },
      "/typhoons/history/search": { total: 2, items: [storm("S1", "HAIYAN", 170), storm("S2", null, 50)] },
    });
    render(<HistoricalTyphoonSection onGoLocalData={() => {}} />);
    await screen.findByLabelText("选择风暴 HAIYAN 2013");
    expect(screen.getByLabelText("选择风暴 未命名 2013")).toBeTruthy();
    // (170+50)/2 = 110
    expect(within(screen.getByTestId("typhoon-summary")).getByText(/平均最大风速 110 kt/)).toBeTruthy();
    expect(screen.getByText(/IBTrACS v04r01/)).toBeTruthy();
    expect(screen.getByText(/事后分析/)).toBeTruthy();
    expect(screen.getByRole("option", { name: /西北太平洋/ })).toBeTruthy();
  });

  it("后端错误明写 detail", async () => {
    route({
      "/typhoons/history/status": okStatus,
      "/typhoons/history/seasons": { years: [], basins: [] },
      "/typhoons/history/search": Object.assign(new Error("x"), { response: { status: 500, data: { detail: "库损坏" } } }),
    });
    render(<HistoricalTyphoonSection onGoLocalData={() => {}} />);
    await screen.findByText(/检索失败：库损坏/);
  });

  it("点击行触发 selectStorm；详情显示曲线，悬停联动 hoverIndex，取消显示清空", async () => {
    route({
      "/typhoons/history/status": okStatus,
      "/typhoons/history/seasons": { years: [], basins: [] },
      "/typhoons/history/search": { total: 1, items: [storm("S1", "HAIYAN", 170)] },
      "/typhoons/history/S1": detail,
    });
    render(<HistoricalTyphoonSection onGoLocalData={() => {}} />);
    fireEvent.click(await screen.findByLabelText("选择风暴 HAIYAN 2013"));
    await screen.findByTestId("typhoon-detail");
    expect(get).toHaveBeenCalledWith("/typhoons/history/S1");
    expect(screen.getAllByTestId("peak-mark").length).toBe(2);
    const hits = screen.getAllByLabelText(/^风速 第 \d 点$/);
    expect(hits.length).toBe(3);
    fireEvent.mouseEnter(hits[1]);
    await waitFor(() => expect(useTyphoonHistoryStore.getState().hoverIndex).toBe(1));
    expect(screen.getAllByTestId("readout")[0].textContent).toContain("170 kt");
    fireEvent.click(screen.getByLabelText("取消显示"));
    expect(useTyphoonHistoryStore.getState().selected).toBeNull();
  });
});
