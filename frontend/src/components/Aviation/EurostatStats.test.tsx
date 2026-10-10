/** @vitest-environment jsdom */

/**
 * Eurostat + UNCTAD 统计区块。
 *
 * 底线：
 *   · 顶部要出现后端 `note`（滞后口径）。
 *   · `values` 里的 null 显示 `—`，页面上**不出现孤立数字 0**（0 是合法统计值/指数值）。
 *   · 加载失败显示「暂不可用」，**绝不渲染成「0 旅客」**。
 *   · UNCTAD 必须标出「2023 Q1 = 100」基准。
 *   · LSCI / PLSCI 切换要打到不同端点。
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fns = vi.hoisted(() => ({
  fetchEurostatMaritime: vi.fn(),
  fetchEurostatAviation: vi.fn(),
  fetchUnctadLsci: vi.fn(),
  fetchUnctadPlsci: vi.fn(),
}));

vi.mock("../../api/eurostatUnctad", () => fns);

import EurostatAviationSection from "./EurostatAviationSection";
import MaritimeStatsSection from "../Maritime/MaritimeStatsSection";

const AVIATION_NOTE = "Eurostat 官方航空运输统计，按年平均口径；存在发布滞后，非实时";

const AVIATION_OK = {
  dataset: "avia_paoc", kind: "passengers", country: "DE", unit: "PAS", unit_label: "Passenger",
  labels: { geo: "Germany" },
  time: ["2023", "2024", "2025"],
  values: [123456, null, 207239776],
  attribution: "Eurostat（欧盟统计局）· 官方统计",
  note: AVIATION_NOTE,
};

const MARITIME_OK = {
  dataset: "mar_go_aa", series: "TOTAL", country: "DE", unit: "THS_T", unit_label: "千吨",
  labels: { rep_mar: "Germany" },
  time: ["2023", "2024", "2025"],
  values: [213318, null, 284404],
  attribution: "Eurostat（欧盟统计局）· 官方统计",
  note: "海运货物吞吐（千吨）；海运季度数据滞后约 10 个月、年度数据滞后约 16 个月，非实时",
};

const LSCI_OK = {
  dataset: "US.LSCI", entity: "Economy", code: "008",
  unit_label: "连通性指数（2023Q1 均值 = 100）",
  series: [{
    code: "008", label: "Albania",
    time: ["2025Q04", "2026Q01", "2026Q02", "2026Q03"],
    values: [10.1, null, 11.2, 12.8],
  }],
  attribution: "UNCTAD（联合国贸易和发展会议）· UNCTADstat 官方统计",
  note: "经济体班轮航运连通性指数（季度）；官方统计，非实时船位；季度发布存在滞后",
};

const PLSCI_OK = {
  dataset: "US.PLSCI", entity: "Port", code: "AEAJM",
  unit_label: "连通性指数（2023Q1 均值 = 100）",
  series: [{
    code: "AEAJM", label: "United Arab Emirates, Ajman",
    time: ["2026Q02", "2026Q03"],
    values: [null, 12.8],
  }],
  attribution: "UNCTAD（联合国贸易和发展会议）· UNCTADstat 官方统计",
  note: "港口班轮航运连通性指数（季度）；官方统计，非实时船位；季度发布存在滞后",
};

beforeEach(() => {
  for (const fn of Object.values(fns)) fn.mockReset();
});

afterEach(cleanup);

describe("EurostatAviationSection", () => {
  it("展示后端 note，且 null 值不显示成 0", async () => {
    fns.fetchEurostatAviation.mockResolvedValue(AVIATION_OK);
    render(<EurostatAviationSection />);

    await waitFor(() => expect(screen.getByText(AVIATION_NOTE)).toBeTruthy());
    expect(screen.getByText("207,239,776")).toBeTruthy();
    expect(screen.queryByText(/^0$/)).toBeNull();
    expect(screen.queryByText("0")).toBeNull();
  });

  it("加载失败显示「暂不可用」，而不是「0 旅客」", async () => {
    fns.fetchEurostatAviation.mockRejectedValue(new Error("502"));
    render(<EurostatAviationSection />);

    await waitFor(() => expect(screen.getByText(/暂不可用/)).toBeTruthy());
    expect(screen.queryByText(/0 旅客/)).toBeNull();
    expect(screen.queryByText(/^0$/)).toBeNull();
  });
});

describe("MaritimeStatsSection", () => {
  beforeEach(() => {
    fns.fetchEurostatMaritime.mockResolvedValue(MARITIME_OK);
    fns.fetchUnctadLsci.mockResolvedValue(LSCI_OK);
    fns.fetchUnctadPlsci.mockResolvedValue(PLSCI_OK);
  });

  it("UNCTAD 缺失季度显示 —，并标出「2023 Q1 = 100」基准", async () => {
    render(<MaritimeStatsSection />);

    await waitFor(() => expect(screen.getByText(/2023 Q1 = 100/)).toBeTruthy());
    await waitFor(() => expect(screen.getByText("Albania（008）")).toBeTruthy());
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
    expect(screen.queryByText("0")).toBeNull();
  });

  it("LSCI / PLSCI 切换打到不同端点", async () => {
    render(<MaritimeStatsSection />);

    await waitFor(() => expect(fns.fetchUnctadLsci).toHaveBeenCalledWith({ country: "008" }, expect.anything()));
    expect(fns.fetchUnctadPlsci).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "港口 PLSCI" }));
    await waitFor(() => expect(fns.fetchUnctadPlsci).toHaveBeenCalledWith({ port: "AEAJM" }, expect.anything()));
  });
});
