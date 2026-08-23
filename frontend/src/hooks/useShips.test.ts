/** @vitest-environment jsdom */

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  fetchLiveShips: vi.fn(), fetchShipStats: vi.fn(), setShips: vi.fn(), setShipStats: vi.fn(),
  callback: null as null | (() => Promise<void>),
}));
vi.mock("../api/ships", () => ({ fetchLiveShips: mocks.fetchLiveShips, fetchShipStats: mocks.fetchShipStats }));
vi.mock("../store/dataStore", () => ({ useDataStore: () => ({ setShips: mocks.setShips, setShipStats: mocks.setShipStats }) }));
vi.mock("../store/mapStore", () => ({ useMapStore: () => true }));
vi.mock("../components/MapView/MapView", () => ({ useMap: () => ({
  getBounds: () => ({ getWest: () => 0, getSouth: () => 0, getEast: () => 1, getNorth: () => 1 }),
  on: vi.fn(), off: vi.fn(),
}) }));
vi.mock("./usePolling", () => ({ usePolling: (callback: () => Promise<void>) => { mocks.callback = callback; } }));

import { useShips } from "./useShips";

describe("useShips independent data paths", () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.callback = null; });

  it("统计失败时仍提交成功的实时船位", async () => {
    const ships = [{ mmsi: "123" }];
    mocks.fetchLiveShips.mockResolvedValue({ ships, matched: 1, truncated: false });
    mocks.fetchShipStats.mockRejectedValue(new Error("stats offline"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    renderHook(() => useShips());

    await act(async () => { await mocks.callback?.(); });

    expect(mocks.setShips).toHaveBeenCalledWith(ships, { truncated: false, matched: 1 });
    expect(mocks.setShipStats).not.toHaveBeenCalled();
  });

  it("密集海域截断时把 truncated/matched 一并透传给 store", async () => {
    const ships = [{ mmsi: "1" }, { mmsi: "2" }];
    mocks.fetchLiveShips.mockResolvedValue({ ships, matched: 4000, truncated: true });
    mocks.fetchShipStats.mockResolvedValue({});
    renderHook(() => useShips());

    await act(async () => { await mocks.callback?.(); });

    expect(mocks.setShips).toHaveBeenCalledWith(ships, { truncated: true, matched: 4000 });
  });
});
