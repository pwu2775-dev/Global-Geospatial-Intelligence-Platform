/** @vitest-environment jsdom */

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ searchPlaces: vi.fn(), flyTo: vi.fn() }));
vi.mock("../../api/map", () => ({ searchPlaces: mocks.searchPlaces }));
vi.mock("../../store/mapStore", () => ({
  useMapStore: (selector?: any) => selector ? selector({ flyTo: mocks.flyTo }) : { flyTo: mocks.flyTo },
}));

import SearchBox from "./SearchBox";

const place = (name: string) => ({ display_name: name, lat: 1, lon: 2, category: "city", importance: 1 });

describe("SearchBox request lifecycle", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it("输入后等待 300ms 才搜索", async () => {
    mocks.searchPlaces.mockResolvedValue([place("Shanghai")]);
    render(<SearchBox />);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "sh" } });

    await vi.advanceTimersByTimeAsync(299);
    expect(mocks.searchPlaces).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(mocks.searchPlaces).toHaveBeenCalledTimes(1);
  });

  it("旧请求晚返回不能覆盖新查询", async () => {
    let resolveOld!: (value: any[]) => void;
    let resolveNew!: (value: any[]) => void;
    mocks.searchPlaces
      .mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveNew = resolve; }));
    render(<SearchBox />);
    const input = screen.getByRole("combobox");

    fireEvent.change(input, { target: { value: "sh" } });
    await vi.advanceTimersByTimeAsync(300);
    fireEvent.change(input, { target: { value: "sha" } });
    await vi.advanceTimersByTimeAsync(300);

    await act(async () => { resolveNew([place("Shanghai")]); });
    expect(screen.getByText("Shanghai")).toBeTruthy();
    await act(async () => { resolveOld([place("Old result")]); });
    expect(screen.queryByText("Old result")).toBeNull();
  });
});
