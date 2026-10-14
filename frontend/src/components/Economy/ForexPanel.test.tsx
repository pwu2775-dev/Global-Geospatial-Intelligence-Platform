// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFxCatalog, getFxHistory, getFxLatest, type FxHistory, type FxLatest } from "../../api/forex";
import ForexPanel, { loadFxHistory } from "./ForexPanel";
import { fxAnalysis, fxExportRows, fxNumber } from "./ForexDashboard";

vi.mock("../../api/forex", () => ({ getFxCatalog: vi.fn(), getFxLatest: vi.fn(), getFxHistory: vi.fn() }));
const latest: FxLatest = { base: "USD", provider: "blended", served_at: "2026-10-14T12:00:00Z", rates: [
  { quote: "CNY", date: "2026-10-13", rate: 7, providers: [{ key: "ECB", date: "2026-10-13", rate: 7 }] },
  { quote: "EUR", date: "2026-10-12", rate: .9, providers: [{ key: "ECB", date: "2026-10-12", rate: .9 }] },
] };
const history: FxHistory = { base: "USD", quote: "CNY", provider: "blended", rates: [
  { date: "2026-10-09", rate: 7 }, { date: "2026-10-10", rate: null }, { date: "2026-10-12", rate: 7.1 },
] };
beforeEach(() => {
  vi.mocked(getFxCatalog).mockResolvedValue({ currencies: [{ code: "USD", name: "US Dollar" }, { code: "CNY", name: "Chinese Yuan" }, { code: "EUR", name: "Euro" }], providers: [{ id: "ECB", name: "European Central Bank" }], currency_count: 165 });
  vi.mocked(getFxLatest).mockImplementation(async (base, provider) => ({ ...latest, base, provider }));
  vi.mocked(getFxHistory).mockImplementation(async (base, quote, provider) => ({ ...history, base, quote, provider }));
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });
describe("ForexPanel", () => {
  it("keeps each quote's reference date, source coverage and valid zero conversion", async () => {
    render(<ForexPanel />);
    await screen.findByText("覆盖 2 / 165 个目录币种 · 显示 2 项");
    const basket = within(screen.getByLabelText("最新参考汇率列表"));
    expect(basket.getByText("2026-10-13").closest("tr")?.textContent).toContain("CNY");
    expect(basket.getByText("2026-10-12").closest("tr")?.textContent).toContain("EUR");
    expect(getFxLatest).toHaveBeenLastCalledWith("USD", "blended", expect.any(AbortSignal), "CNY,EUR");
  });
  it("shares sidebar and expanded controls without fetching on amount changes", async () => {
    render(<ForexPanel />); await screen.findByText("覆盖 2 / 165 个目录币种 · 显示 2 项");
    const latestCalls = vi.mocked(getFxLatest).mock.calls.length, historyCalls = vi.mocked(getFxHistory).mock.calls.length;
    fireEvent.change(screen.getByLabelText("换算金额"), { target: { value: "0" } });
    expect(screen.getByLabelText("换算结果").textContent).toBe("0 CNY");
    expect(getFxLatest).toHaveBeenCalledTimes(latestCalls); expect(getFxHistory).toHaveBeenCalledTimes(historyCalls);
    fireEvent.click(screen.getByText("完整分析 ↗"));
    const amounts = screen.getAllByLabelText("换算金额");
    expect((amounts[1] as HTMLInputElement).value).toBe("0");
    fireEvent.change(amounts[1], { target: { value: "2" } });
    expect((amounts[0] as HTMLInputElement).value).toBe("2");
    expect(getFxLatest).toHaveBeenCalledTimes(latestCalls);
  });
  it("swaps both pair currencies and updates matching requests", async () => {
    render(<ForexPanel />); await screen.findByText("覆盖 2 / 165 个目录币种 · 显示 2 项");
    fireEvent.click(screen.getByLabelText("交换基准与报价货币"));
    expect((screen.getByLabelText("基准货币") as HTMLSelectElement).value).toBe("CNY");
    expect((screen.getByLabelText("报价货币") as HTMLSelectElement).value).toBe("USD");
    await waitFor(() => expect(getFxHistory).toHaveBeenLastCalledWith("CNY", "USD", "blended", expect.any(String), expect.any(String), expect.any(AbortSignal)));
  });
  it("does not relabel stale histories or let canceled pairs overwrite the selected pair", async () => {
    let resolveOld: (value: FxHistory) => void = () => {};
    vi.mocked(getFxHistory).mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }));
    render(<ForexPanel />); await screen.findByText("覆盖 2 / 165 个目录币种 · 显示 2 项");
    fireEvent.change(screen.getByLabelText("报价货币"), { target: { value: "EUR" } });
    await screen.findByRole("img", { name: "USD / EUR历史趋势，单位 EUR / 1 USD" });
    resolveOld(history);
    await waitFor(() => expect(screen.queryByRole("img", { name: "USD / CNY历史趋势，单位 CNY / 1 USD" })).toBeNull());
  });
  it("shows upstream errors and preserves null gaps in the chart", async () => {
    vi.mocked(getFxLatest).mockRejectedValueOnce(new Error("source unavailable"));
    render(<ForexPanel />); await screen.findByText("最新汇率：source unavailable");
    await screen.findByRole("img", { name: "USD / CNY历史趋势，单位 CNY / 1 USD" });
    expect(screen.getByTestId("macro-trend-path").getAttribute("d")?.match(/M/g)).toHaveLength(2);
    expect(screen.getAllByTestId("macro-trend-point")).toHaveLength(2);
  });
});
describe("forex data integrity", () => {
  it("exports untrimmed source observations and uses available positive snapshots only for analysis", () => {
    const data = { ...history, rates: [...history.rates, { date: "2026-10-13", rate: 0 }] };
    expect(fxNumber(0)).toBe("0"); expect(fxAnalysis(data)?.count).toBe(2);
    expect(fxExportRows(latest, data)).toHaveLength(1 + 2 + 4 + 1);
    expect(fxExportRows(latest, data).find(row => row[3] === "2026-10-13" && row[0] === "history")?.[4]).toBe(0);
  });
  it("loads long ranges in consecutive bounded windows without weekend filling", async () => {
    vi.mocked(getFxHistory).mockImplementation(async (base, quote, provider, start) => ({ base, quote, provider, rates: [{ date: start, rate: 7 }] }));
    const result = await loadFxHistory("USD", "CNY", "ECB", "2024-01-01", "2025-01-05", new AbortController().signal);
    expect(getFxHistory).toHaveBeenCalledTimes(2);
    expect(result.rates.map(r => r.date)).toEqual(["2024-01-01", "2025-01-01"]);
  });
});
