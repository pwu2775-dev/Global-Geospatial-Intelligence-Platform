/** @vitest-environment jsdom */

/**
 * EUROCONTROL 区块：年份下拉要标出本地已下载；KPI 与日度迷你图要出来；
 * 空 IFR 口径显示「—」而不是 0；两段口径说明必须原样出现；失败要写「暂不可用」。
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const fetchYears = vi.hoisted(() => vi.fn());
const fetchTraffic = vi.hoisted(() => vi.fn());

vi.mock("../../api/eurocontrol", () => ({
  fetchEurocontrolYears: fetchYears,
  fetchEurocontrolTraffic: fetchTraffic,
}));

import EurocontrolSection from "./EurocontrolSection";

const IFR_NOTE = "IFR 口径仅 2 / 3 座机场提供，其余机场上游只有总量";
const IFR_BASIS = "IFR 字段与总量不是同一计量口径，不构成子集关系；不要把 IFR 当作总量的占比、分子或差额。";

const YEARS = {
  years: [2026, 2025, 2024], local_years: [2026], min_year: 2016, max_year: 2026,
  attribution: "EUROCONTROL（欧洲航空安全组织）Aviation Intelligence Portal 公开 CSV",
};

function traffic(over: Record<string, unknown> = {}) {
  return {
    rows: 100,
    range: { start: "2026-01-01", end: "2026-01-03" },
    days: 3,
    airports_total: 3,
    airports_with_ifr: 2,
    ifr_note: IFR_NOTE,
    ifr_basis_note: IFR_BASIS,
    totals: { dep: 50, arr: 60, total: 123456 },
    daily: [
      { date: "2026-01-01", dep: 10, arr: 12, total: 22 },
      { date: "2026-01-02", dep: 12, arr: 14, total: 26 },
      { date: "2026-01-03", dep: 11, arr: 13, total: 24 },
    ],
    airports: [
      { icao: "EGLL", airport: "Heathrow", state: "United Kingdom", dep: 10, arr: 12, total: 22, ifr_total: 20, days: 3 },
      { icao: "LFPG", airport: "Charles de Gaulle", state: "France", dep: 8, arr: 9, total: 17, ifr_total: null, days: 3 },
      { icao: "EHAM", airport: "Schiphol", state: "Netherlands", dep: 5, arr: 6, total: 11, ifr_total: 10, days: 3 },
    ],
    requested: { year: 2026, start: null, end: null, top: 20 },
    meta: {},
    attribution: "EUROCONTROL（欧洲航空安全组织）Aviation Intelligence Portal 公开 CSV",
    ...over,
  };
}

describe("EurocontrolSection", () => {
  afterEach(() => {
    cleanup();
    fetchYears.mockReset();
    fetchTraffic.mockReset();
  });

  it("取年份后渲染下拉，标出本地已下载的年份并默认选最新一年", async () => {
    fetchYears.mockResolvedValue(YEARS);
    fetchTraffic.mockResolvedValue(traffic());
    render(<EurocontrolSection />);

    const sel = await screen.findByLabelText("年份") as HTMLSelectElement;
    await waitFor(() => expect(sel.options.length).toBe(3));
    expect(sel.options[0].textContent).toContain("2026（本地已下载）");
    expect(sel.options[1].textContent).toBe("2025");
    expect(sel.value).toBe("2026");
  });

  it("渲染 KPI 数字与日度迷你图", async () => {
    fetchYears.mockResolvedValue(YEARS);
    fetchTraffic.mockResolvedValue(traffic());
    render(<EurocontrolSection />);

    await waitFor(() => expect(screen.getByText("123,456")).toBeTruthy());
    expect(screen.getByText("覆盖天数")).toBeTruthy();
    expect(screen.getByText("有 IFR 口径")).toBeTruthy();
    expect(screen.getByRole("img", { name: "每日航班量趋势" })).toBeTruthy();
  });

  it("样本不足两条时不绘图", async () => {
    fetchYears.mockResolvedValue(YEARS);
    fetchTraffic.mockResolvedValue(traffic({ daily: [{ date: "2026-01-01", dep: 1, arr: 1, total: 2 }] }));
    render(<EurocontrolSection />);
    await waitFor(() => expect(screen.getByText("123,456")).toBeTruthy());
    expect(screen.queryByRole("img", { name: "每日航班量趋势" })).toBeNull();
  });

  it("ifr_total 为 null 的机场显示「—」并带说明", async () => {
    fetchYears.mockResolvedValue(YEARS);
    fetchTraffic.mockResolvedValue(traffic());
    render(<EurocontrolSection />);

    await waitFor(() => expect(screen.getByText("Charles de Gaulle")).toBeTruthy());
    const dash = screen.getByTitle("上游未提供该机场的 IFR 口径");
    expect(dash.textContent).toBe("—");
  });

  it("原样展示 ifr_note 与 ifr_basis_note", async () => {
    fetchYears.mockResolvedValue(YEARS);
    fetchTraffic.mockResolvedValue(traffic());
    render(<EurocontrolSection />);

    await waitFor(() => expect(screen.getByText(IFR_NOTE)).toBeTruthy());
    expect(screen.getByText(IFR_BASIS)).toBeTruthy();
  });

  it("切换年份会带新年份重新取数", async () => {
    fetchYears.mockResolvedValue(YEARS);
    fetchTraffic.mockResolvedValue(traffic());
    render(<EurocontrolSection />);

    const sel = await screen.findByLabelText("年份") as HTMLSelectElement;
    fireEvent.change(sel, { target: { value: "2025" } });
    await waitFor(() => {
      const calls = fetchTraffic.mock.calls;
      expect(calls[calls.length - 1]?.[0]).toMatchObject({ year: 2025 });
    });
  });

  it("取数失败显示「暂不可用」，而不是空表", async () => {
    fetchYears.mockResolvedValue(YEARS);
    fetchTraffic.mockRejectedValue(new Error("502"));
    render(<EurocontrolSection />);

    await waitFor(() => expect(screen.getByText(/EUROCONTROL 暂不可用/)).toBeTruthy());
    expect(screen.queryByText("Charles de Gaulle")).toBeNull();
  });
});
