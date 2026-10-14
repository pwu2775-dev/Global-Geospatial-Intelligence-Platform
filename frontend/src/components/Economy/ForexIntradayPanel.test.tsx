// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ForexIntradayPanel from "./ForexIntradayPanel";
import { getIntradayStatus, getIntradayQuote, getIntradaySeries } from "../../api/forexIntraday";
vi.mock("../../api/forexIntraday", () => ({ getIntradayStatus: vi.fn(), getIntradayQuote: vi.fn(), getIntradaySeries: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });
it("does not call minute quotes without explicit loading and configured credentials", async () => {
  vi.mocked(getIntradayStatus).mockResolvedValue({ configured: false, status: "unconfigured" });
  const keys = vi.fn();
  render(<ForexIntradayPanel base="USD" quote="CNY" onOpenKeys={keys} />);
  expect(getIntradayStatus).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /分钟行情/ }));
  await screen.findByRole("button", { name: "打开密钥管理" });
  fireEvent.click(screen.getByRole("button", { name: "打开密钥管理" }));
  expect(keys).toHaveBeenCalledOnce();
  expect(getIntradayQuote).not.toHaveBeenCalled(); expect(getIntradaySeries).not.toHaveBeenCalled();
});
it("clears a minute quote after a currency pair change", async () => {
  vi.mocked(getIntradayStatus).mockResolvedValue({ configured: true, status: "configured" });
  vi.mocked(getIntradayQuote).mockResolvedValue({ rate: 7.12345, as_of: "2026-10-14T06:00:00Z" });
  vi.mocked(getIntradaySeries).mockResolvedValue({ bars: [{ time: "2026-10-14T06:00:00Z", close: 7.12345 }] });
  const { rerender } = render(<ForexIntradayPanel base="USD" quote="CNY" />);
  fireEvent.click(screen.getByRole("button", { name: /分钟行情/ }));
  fireEvent.click(await screen.findByRole("button", { name: "手动加载报价与5分钟图" }));
  await screen.findByText(/报价：7.12345 CNY/);
  const oldSignal = vi.mocked(getIntradayQuote).mock.calls[0][2]!;
  rerender(<ForexIntradayPanel base="USD" quote="EUR" />);
  await waitFor(() => expect(screen.queryByText(/报价：7.12345 CNY/)).toBeNull());
  expect(oldSignal.aborted).toBe(true);
});
