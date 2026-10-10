/** @vitest-environment jsdom */

/**
 * 海事页两个免密钥实测区块：芬兰 AIS（Digitraffic）与 NDBC 浮标实测。
 *
 * 底线：
 *   · 上游失败 / available:false 时显示错误文案，**绝不渲染成「0 艘」**。
 *   · 观测字段 null 显示 `—`，页面上不出现 `0`。
 *   · 页面必须出现「现场实测」口径。
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fns = vi.hoisted(() => ({
  fetchFinlandAis: vi.fn(),
  fetchBuoys: vi.fn(),
}));
const flyTo = vi.hoisted(() => vi.fn());

vi.mock("../../api/marineEnergy", () => fns);
vi.mock("../../store/mapStore", () => ({ useMapStore: { getState: () => ({ flyTo }) } }));

import FinnishAisView from "./FinnishAisView";
import BuoysView from "./BuoysView";

beforeEach(() => {
  fns.fetchFinlandAis.mockReset();
  fns.fetchBuoys.mockReset();
  flyTo.mockReset();
});

afterEach(() => {
  cleanup();
});

const FINLAND_OK = {
  type: "FeatureCollection",
  dataUpdatedTime: "2026-10-10T05:45:00Z",
  features: [
    { mmsi: 230093090, sog: 0, cog: 326.9, navStat: 15, navStatName: "其他", heading: null, coordinates: [26.4457, 60.2753] },
    { mmsi: 230093091, sog: 6.2, cog: 12.0, navStat: 0, navStatName: "动力航行", heading: 10, coordinates: [25.0, 60.0] },
  ],
  meta: { count: 2, source: "Digitraffic/Fintraffic 芬兰海事 AIS", note: "仅芬兰经济区实测船位，约每分钟更新", available: true },
};

const BUOYS_OK = {
  count: 1,
  updated: "2026-10-10T03:00",
  points: [
    { id: "15009", name: "NE Extension", owner: "NDBC", pgm: "NDBC", type: "buoy", type_zh: "浮标", lat: 12.0, lon: -23.0, elev: 0.0 },
  ],
  observations: {
    "15009": {
      lat: 0.0, lon: -3.051, obs_time: "2026-10-10T03:00",
      fields: { WDIR: 189.0, WSPD: 6.7, GST: null, WVHT: null, DPD: null, APD: null, MWD: null, PRES: 1012.6, PTDY: null, ATMP: 25.5, WTMP: 26.5, DEWP: null, VIS: null, TIDE: null },
    },
  },
  meta: { source: "NOAA NDBC", note: "海上现场实测，约 10 分钟更新" },
};

describe("FinnishAisView（芬兰 AIS）", () => {
  it("请求失败时显示错误文案，且不渲染「0 艘」", async () => {
    fns.fetchFinlandAis.mockRejectedValue({
      response: { data: { meta: { error: "Digitraffic 芬兰 AIS 暂不可达: timeout" }, available: false } },
    });
    render(<FinnishAisView />);
    await waitFor(() => expect(screen.getByText(/暂不可达/)).toBeTruthy());
    expect(screen.queryByText(/0 艘/)).toBeNull();
  });

  it("available:false 时显示 meta.error，且不渲染「0 艘」", async () => {
    fns.fetchFinlandAis.mockResolvedValue({
      type: "FeatureCollection", dataUpdatedTime: null, features: [], available: false,
      meta: { count: 0, source: "Digitraffic/Fintraffic 芬兰海事 AIS", error: "Digitraffic 芬兰 AIS 暂不可达: 502" },
    });
    render(<FinnishAisView />);
    await waitFor(() => expect(screen.getByText(/暂不可达/)).toBeTruthy());
    expect(screen.queryByText(/0 艘/)).toBeNull();
  });

  it("成功时显示在航数、数据时间，点击行按 [lon,lat] 反序 flyTo", async () => {
    fns.fetchFinlandAis.mockResolvedValue(FINLAND_OK);
    render(<FinnishAisView />);
    await waitFor(() => expect(screen.getByText(/在航/)).toBeTruthy());
    expect(screen.getByText(/2026-10-10T05:45:00Z/)).toBeTruthy();

    fireEvent.click(screen.getAllByTitle("在地图上定位")[0]);
    expect(flyTo).toHaveBeenCalledWith(60.2753, 26.4457, 8);
  });
});

describe("BuoysView（浮标实测）", () => {
  it("观测字段 null 显示 —，不出现 0，且页面有「现场实测」口径", async () => {
    fns.fetchBuoys.mockResolvedValue(BUOYS_OK);
    render(<BuoysView />);
    await waitFor(() => expect(screen.getByText("NE Extension")).toBeTruthy());

    expect(screen.getByText(/现场实测/)).toBeTruthy();
    expect(screen.queryByText("0")).toBeNull();

    fireEvent.click(screen.getByText("NE Extension"));
    await waitFor(() => expect(screen.getByText("观测时刻：2026-10-10T03:00")).toBeTruthy());
    // 有值的字段照常显示，缺失的显示 —
    expect(screen.getByText("189 degT")).toBeTruthy();
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
    expect(screen.queryByText("0")).toBeNull();
  });

  it("点击有坐标的站点按 flyTo(lat, lon, 6)", async () => {
    fns.fetchBuoys.mockResolvedValue(BUOYS_OK);
    render(<BuoysView />);
    await waitFor(() => expect(screen.getByText("NE Extension")).toBeTruthy());

    fireEvent.click(screen.getByText("NE Extension"));
    expect(flyTo).toHaveBeenCalledWith(12.0, -23.0, 6);
  });

  it("勾选站型后以逗号拼接的 types 重新请求", async () => {
    fns.fetchBuoys.mockResolvedValue(BUOYS_OK);
    render(<BuoysView />);
    await waitFor(() => expect(fns.fetchBuoys).toHaveBeenCalled());

    fireEvent.click(screen.getByLabelText("站型筛选"));
    fireEvent.click(screen.getByRole("checkbox", { name: "无人船" }));
    await waitFor(() => {
      const calls = fns.fetchBuoys.mock.calls;
      const last = calls[calls.length - 1][0] as { types?: string };
      expect(last.types).toBe("usv");
    });
  });
});
