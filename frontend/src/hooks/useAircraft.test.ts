/** @vitest-environment jsdom */

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  fetchLiveAircraft: vi.fn(),
  fetchAircraftStats: vi.fn(),
  pollingCallback: null as null | (() => Promise<void>),
  setAircraft: vi.fn(),
  setAircraftStats: vi.fn(),
  setWsConnected: vi.fn(),
  setError: vi.fn(),
}));

vi.mock("../api/aircraft", () => ({
  fetchLiveAircraft: mocks.fetchLiveAircraft,
  fetchAircraftStats: mocks.fetchAircraftStats,
}));
vi.mock("../components/MapView/MapView", () => ({ useMap: () => null }));
vi.mock("./usePolling", () => ({
  usePolling: (callback: () => Promise<void>) => { mocks.pollingCallback = callback; },
}));
vi.mock("../store/dataStore", () => ({
  useDataStore: () => ({
    aircraft: [{ icao24: "old" }],
    setAircraft: mocks.setAircraft,
    setAircraftStats: mocks.setAircraftStats,
    setWsConnected: mocks.setWsConnected,
    setError: mocks.setError,
  }),
}));

class FakeWebSocket {
  static OPEN = 1;
  readyState = 1;
  onopen: (() => void) | null = null;
  onmessage: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  close() {}
}
vi.stubGlobal("WebSocket", FakeWebSocket);

import { useAircraft } from "./useAircraft";

describe("useAircraft authoritative snapshots", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.pollingCallback = null;
    mocks.fetchAircraftStats.mockResolvedValue(null);
  });

  it("成功的空快照会权威清除旧飞机", async () => {
    mocks.fetchLiveAircraft.mockResolvedValue({ aircraft: [], matched: null, truncated: false });
    renderHook(() => useAircraft());

    await act(async () => { await mocks.pollingCallback?.(); });

    expect(mocks.setAircraft).toHaveBeenCalledWith([], { truncated: false, matched: null });
    expect(mocks.setError).toHaveBeenCalledWith(null);
  });

  it("密集空域截断时把 truncated/matched 一并透传给 store", async () => {
    mocks.fetchLiveAircraft.mockResolvedValue({
      aircraft: [{ icao24: "a1" }, { icao24: "a2" }],
      matched: 500,
      truncated: true,
    });
    renderHook(() => useAircraft());

    await act(async () => { await mocks.pollingCallback?.(); });

    expect(mocks.setAircraft).toHaveBeenCalledWith(
      [{ icao24: "a1" }, { icao24: "a2" }],
      { truncated: true, matched: 500 },
    );
  });

  it("请求失败时保留旧飞机，不把失败伪装为空快照", async () => {
    mocks.fetchLiveAircraft.mockRejectedValue(new Error("offline"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    renderHook(() => useAircraft());

    await act(async () => { await mocks.pollingCallback?.(); });

    expect(mocks.setAircraft).not.toHaveBeenCalled();
  });
});
