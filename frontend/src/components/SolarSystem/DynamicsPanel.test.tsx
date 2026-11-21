/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const get = vi.hoisted(() => vi.fn());
vi.mock("../../api/client", () => ({ default: { get } }));

import DynamicsPanel, { energyWindow } from "./DynamicsPanel";

const D = 86_400_000;
const n = 20;
const dep = Array.from({ length: n }, (_, i) => Date.UTC(2020, 5, 1) + i * 5 * D);
const arr = Array.from({ length: n }, (_, j) => Date.UTC(2020, 11, 1) + j * 10 * D);
const grid = dep.map((_, i) => arr.map((_, j) => 10 + Math.abs(i - 8) + Math.abs(j - 6)));
const best = { dep_ms: dep[8], arr_ms: arr[6], tof_days: 200, c3: 10, vinf_arr: 2.6, dv_total: 6.4 };
const PORK = { origin: 399, target: 499, n, dep_ms: dep, arr_ms: arr, c3: grid, vinf_arr: grid, dv_total: grid,
  best_c3: best, best_dv: best, synodic_days: 779.7, note: "N", tof_min: 100, tof_max: 500 };
const TRANSFER = { points_au: [[1, 0, 0], [0, 1.2, 0], [-1.5, 0, 0]], c3: 10.1, vinf_arr: 2.6, dv_total: 6.4, tof_days: 200, dep_ms: dep[8], arr_ms: arr[6] };

function route(url: string) {
  if (url.endsWith("/missions")) return Promise.resolve({ data: { missions: [] } });
  if (url.endsWith("/porkchop")) return Promise.resolve({ data: PORK });
  if (url.endsWith("/transfer")) return Promise.resolve({ data: TRANSFER });
  return Promise.reject(new Error(url));
}

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("DynamicsPanel", () => {
  it("显示猪排图统计；点「C3 最小」取转移轨道、画进场景并拨时间轴", async () => {
    get.mockImplementation(route);
    const onTransfer = vi.fn(), seek = vi.fn();
    render(<DynamicsPanel epochMs={Date.UTC(2020, 6, 1)} seek={seek} onTransfer={onTransfer} onClose={() => {}} />);
    await waitFor(() => expect(screen.getByText("780 天")).toBeTruthy());
    fireEvent.click(screen.getAllByText("2020-07-11")[0]);
    await waitFor(() => expect(seek).toHaveBeenCalledWith(dep[8]));
    expect(onTransfer).toHaveBeenLastCalledWith(expect.objectContaining({ points_au: TRANSFER.points_au }));
    expect(screen.getByText(/C3 10.10 km²\/s²/)).toBeTruthy();
    const call = get.mock.calls.find((c) => String(c[0]).endsWith("/porkchop"))!;
    expect(call[1].params).toMatchObject({ origin: 399, target: 499 });
  });

  it("猪排图失败时显示后端原因", async () => {
    get.mockImplementation((url: string) => url.endsWith("/porkchop")
      ? Promise.reject({ response: { data: { error: "出发日期须在 1950–2050 之间" } } }) : route(url));
    render(<DynamicsPanel epochMs={Date.UTC(2020, 6, 1)} seek={() => {}} onTransfer={() => {}} onClose={() => {}} />);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("1950–2050"));
  });

  it("能量曲线默认时间窗：发射到最后一次交会后 3 年", () => {
    const t = Array.from({ length: 100 }, (_, k) => Date.UTC(1977, 0, 1) + k * 365.25 * D);
    const fb = { series: { t_ms: t }, events: [{ t_ms: Date.UTC(1989, 7, 25) }] } as never;
    const [a, b] = energyWindow(fb, false);
    expect(a).toBe(t[0]);
    expect(new Date(b).getUTCFullYear()).toBe(1992);
    expect(energyWindow(fb, true)[1]).toBe(t[99]);
  });
});
