/** @vitest-environment jsdom */

/**
 * 全球电厂清单（WRI 快照库）。
 *
 * 反复要守的一条底线：**缺失绝不渲染成 0**——`capacity_mw`/`year_of_capacity_data`
 * 为 null 时显示 `—`，不能被读成「0 MW」。无坐标的电厂点了也不能飞。
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fns = vi.hoisted(() => ({
  fetchPowerPlants: vi.fn(),
  fetchPowerPlantsFacets: vi.fn(),
}));
const flyTo = vi.hoisted(() => vi.fn());

vi.mock("../../api/marineEnergy", () => fns);
vi.mock("../../store/mapStore", () => ({ useMapStore: { getState: () => ({ flyTo }) } }));

import PowerPlantsSection from "./PowerPlantsSection";

const WITH_COORD = {
  country: "CHN", country_long: "China", name: "With Coord", capacity_mw: null,
  lat: 30.8235, lon: 111.003, primary_fuel: "Hydro", other_fuels: [],
  commissioning_year: null, owner: "", year_of_capacity_data: null, estimated_generation_gwh: null,
};
const NO_COORD = {
  country: "CHN", country_long: "China", name: "No Coord", capacity_mw: 100,
  lat: null, lon: null, primary_fuel: "Hydro", other_fuels: [],
  commissioning_year: null, owner: "", year_of_capacity_data: 2019, estimated_generation_gwh: null,
};

beforeEach(() => {
  fns.fetchPowerPlants.mockReset();
  fns.fetchPowerPlantsFacets.mockReset();
  flyTo.mockReset();
  fns.fetchPowerPlantsFacets.mockResolvedValue({
    fuels: [{ fuel: "Hydro", label: "水电", plants: 2, capacity_mw: 100 }],
    countries: [{ code: "CHN", country: "China", plants: 2, capacity_mw: 100 }],
    stats: { rows: 2, countries: 1, total_capacity_mw: 100, with_coords: 1, year_range: { min: 2000, max: 2019 } },
    attribution: "World Resources Institute Global Power Plant Database · CC BY 4.0",
  });
  fns.fetchPowerPlants.mockResolvedValue({
    items: [WITH_COORD, NO_COORD],
    total: 2,
    attribution: "World Resources Institute Global Power Plant Database · CC BY 4.0",
  });
});

afterEach(() => {
  cleanup();
});

describe("PowerPlantsSection（全球电厂清单）", () => {
  it("顶部如实标注「非实时」口径", async () => {
    render(<PowerPlantsSection />);
    await waitFor(() => expect(screen.getByText(/非实时/)).toBeTruthy());
  });

  it("capacity_mw 为 null 显示 —，绝不显示 0 MW", async () => {
    render(<PowerPlantsSection />);
    await waitFor(() => expect(screen.getByText("With Coord")).toBeTruthy());

    // 缺失容量与缺失年份都显示 —（因此会有多个）
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
    expect(screen.queryByText("0 MW")).toBeNull();
    // 有容量的那行照常显示
    expect(screen.getByText("100 MW")).toBeTruthy();
  });

  it("无坐标行标「无坐标」且点击不飞；有坐标行可定位", async () => {
    render(<PowerPlantsSection />);
    await waitFor(() => expect(screen.getByText("No Coord")).toBeTruthy());

    expect(screen.getByText("无坐标")).toBeTruthy();

    fireEvent.click(screen.getByTitle("上游未给该电厂坐标，无法定位"));
    expect(flyTo).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTitle("在地图上定位"));
    expect(flyTo).toHaveBeenCalledTimes(1);
    expect(flyTo).toHaveBeenCalledWith(30.8235, 111.003, 6);
  });

  it("请求失败显示「暂不可用」，与「没有匹配」区分", async () => {
    fns.fetchPowerPlants.mockRejectedValue({
      response: { status: 502, data: { error: "全球电厂清单不可用：上游超时" } },
    });
    render(<PowerPlantsSection />);
    await waitFor(() => expect(screen.getByText(/暂不可用/)).toBeTruthy());
    expect(screen.queryByText("没有匹配的电厂。")).toBeNull();
    expect(screen.queryByText("0 MW")).toBeNull();
  });
});
