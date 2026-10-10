/** @vitest-environment jsdom */

/**
 * 航空页「气象」子页。
 *
 * 这里只验接线：子标签是否在、切换后是否渲染航空气象读数、以及面板内不再重复区块标题
 * （读数本身的口径由 Analysis/AviationWeatherSection.test.tsx 覆盖，两处共用同一个组件）。
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const fetchSummary = vi.hoisted(() => vi.fn());
const flyTo = vi.hoisted(() => vi.fn());
const toggleLayer = vi.hoisted(() => vi.fn());

vi.mock("../../api/aviation", () => ({ fetchAviationSummary: fetchSummary }));
vi.mock("../../store/mapStore", () => ({
  useMapStore: (sel: (s: {
    flyTo: typeof flyTo;
    toggleLayer: typeof toggleLayer;
    activeLayerIds: Set<string>;
  }) => unknown) => sel({ flyTo, toggleLayer, activeLayerIds: new Set<string>() }),
}));
vi.mock("../Receivers/LocalReceiversPanel", () => ({ default: () => <div>LOCAL-RECEIVERS</div> }));

import AviationPanel from "./AviationPanel";

const SUMMARY = {
  total_stations: 5236,
  by_category: { VFR: 4039, MVFR: 573, IFR: 207, LIFR: 56 },
  uncategorized: 361,
  hazards: [{ hazard: "TS", hazard_zh: "雷暴", count: 94 }],
  low_visibility_airports: [
    { station: "BIGR", flight_category: "LIFR", lat: 1, lon: 2, visibility: "1/2", observed_at: null, raw: "x" },
  ],
  sigmets: { count: 157, expired: 0, dropped: 2 },
  meta: { fetched_at: 1, stale: false },
  attribution: "NOAA/NWS Aviation Weather Center（美国联邦政府作品，公有领域）",
};

describe("AviationPanel 的气象子页", () => {
  afterEach(() => {
    cleanup();
    fetchSummary.mockReset();
    toggleLayer.mockReset();
  });

  it("六个子标签都在，含「气象」", () => {
    fetchSummary.mockResolvedValue(SUMMARY);
    render(<AviationPanel live={<div>LIVE-LIST</div>} />);
    for (const label of ["实时", "本地 SDR", "通行量", "机场", "气象", "事故"]) {
      expect(screen.getByRole("tab", { name: label })).toBeTruthy();
    }
  });

  it("默认仍是「实时」，点了「气象」才去取航空气象", async () => {
    fetchSummary.mockResolvedValue(SUMMARY);
    render(<AviationPanel live={<div>LIVE-LIST</div>} />);
    expect(screen.getByText("LIVE-LIST")).toBeTruthy();
    // 没点之前不该发请求
    expect(fetchSummary).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("tab", { name: "气象" }));
    await waitFor(() => expect(screen.getByText("5,236")).toBeTruthy());
    expect(fetchSummary).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("LIVE-LIST")).toBeNull();
  });

  it("面板内不重复区块标题，并给出两个落图开关", async () => {
    fetchSummary.mockResolvedValue(SUMMARY);
    render(<AviationPanel live={<div>LIVE-LIST</div>} />);
    fireEvent.click(screen.getByRole("tab", { name: "气象" }));
    await waitFor(() => expect(screen.getByText("5,236")).toBeTruthy());

    // 标题由「气象」子标签承担
    expect(screen.queryByText(/全球航空气象（实测）/)).toBeNull();
    expect(screen.getByRole("checkbox", { name: "在地图上显示机场实测飞行类别" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "在地图上显示 SIGMET 危险区" })).toBeTruthy();
    // 读数内容完整
    expect(screen.getByText("VFR 目视飞行")).toBeTruthy();
    expect(screen.getByText(/共 1 座/)).toBeTruthy();
  });

  it("切走再切回来仍能取到读数", async () => {
    fetchSummary.mockResolvedValue(SUMMARY);
    render(<AviationPanel live={<div>LIVE-LIST</div>} />);

    fireEvent.click(screen.getByRole("tab", { name: "气象" }));
    await waitFor(() => expect(screen.getByText("5,236")).toBeTruthy());

    fireEvent.click(screen.getByRole("tab", { name: "实时" }));
    expect(screen.getByText("LIVE-LIST")).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: "气象" }));
    await waitFor(() => expect(screen.getByText("5,236")).toBeTruthy());
  });
});
