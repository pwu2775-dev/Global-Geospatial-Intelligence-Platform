/** @vitest-environment jsdom */

/**
 * 「能源」面板扩展三块（油气与燃料 / 全球能源结构 / 点位可再生资源）。
 *
 * 反复要守住的一条底线：**失败与缺失绝不渲染成 0 或空值**——那会被读成
 * 「库存为零」「该地资源为 0」「该年数据是 0」。
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fns = vi.hoisted(() => ({
  fetchUsFuels: vi.fn(),
  fetchFuelImports: vi.fn(),
  fetchEnergyPrices: vi.fn(),
  fetchWorldCountries: vi.fn(),
  fetchWorldEnergy: vi.fn(),
  fetchOwidCountries: vi.fn(),
  fetchOwidSeries: vi.fn(),
  fetchOwidCompare: vi.fn(),
  fetchWorldBankEnergy: vi.fn(),
  fetchRenewableResource: vi.fn(),
}));

vi.mock("../../api/powerEnergy", () => fns);
vi.mock("../../api/client", () => ({ default: { get: vi.fn() } }));
vi.mock("../../store/mapStore", () => ({
  useMapStore: (sel: (s: Record<string, unknown>) => unknown) =>
    sel({ flyTo: vi.fn(), toggleLayer: vi.fn(), activeLayerIds: new Set<string>(), longitude: 0, latitude: 0 }),
}));

import FuelsSection from "./FuelsSection";
import WorldEnergySection from "./WorldEnergySection";
import RenewableResourceSection from "./RenewableResourceSection";

const EIA_NOTE = "一次能源构成的五类合计单位为 quadrillion Btu；总量单位为 MTOE，两者口径不同，不要互相换算。";

beforeEach(() => {
  for (const fn of Object.values(fns)) fn.mockReset();
  fns.fetchEnergyPrices.mockResolvedValue({ enabled: false, prices: [], note: "价格：未配置 EIA_API_KEY。" });
  fns.fetchUsFuels.mockResolvedValue({ enabled: false, note: "快照：未配置 EIA_API_KEY。" });
  fns.fetchFuelImports.mockResolvedValue({ enabled: false, note: "进口：未配置 EIA_API_KEY。" });
  fns.fetchWorldCountries.mockResolvedValue({ enabled: true, countries: [{ id: "CHN", name: "中国" }] });
  fns.fetchWorldEnergy.mockResolvedValue({
    enabled: true, country: "CHN", activity: "1", activity_name: "生产", year: 2023,
    mix: [
      { fuel: "coal", label: "煤炭", value: 10.1, unit: "quadrillion Btu", share_pct: 40.1 },
      { fuel: "gas", label: "天然气", value: 5.2, unit: "quadrillion Btu", share_pct: 20.6 },
      { fuel: "oil", label: "石油及其他液体", value: 4.3, unit: "quadrillion Btu", share_pct: 17.1 },
      { fuel: "nuclear", label: "核能", value: 1.1, unit: "quadrillion Btu", share_pct: 4.4 },
      { fuel: "renewables", label: "可再生及其他", value: 4.5, unit: "quadrillion Btu", share_pct: 17.8 },
    ],
    primary_energy: { unit: "MTOE", series: [{ year: 2021, value: 100.5 }, { year: 2022, value: 102.2 }, { year: 2023, value: 104.8 }] },
    note: EIA_NOTE,
    attribution: "EIA International Energy Statistics",
  });
  fns.fetchOwidCountries.mockResolvedValue({
    countries: [
      { iso: "CHN", country: "China", latest_year: 2022, primary_energy: 100, population: 1 },
      { iso: "USA", country: "United States", latest_year: 2022, primary_energy: 90, population: 2 },
    ],
  });
  fns.fetchOwidSeries.mockResolvedValue({ found: false, iso: "CHN" });
  fns.fetchOwidCompare.mockResolvedValue({ found: false, metric: "primary_energy", year: 2022, values: [] });
  fns.fetchWorldBankEnergy.mockResolvedValue({
    indicator: { id: "EG.ELC.RNEW.ZS", name: "可再生发电占比", unit: "%" }, values: [],
  });
  fns.fetchRenewableResource.mockResolvedValue({
    lat: 0, lon: 0, power: null, solar_atlas: null, errors: {}, available: false,
    error: "NASA POWER 与 Global Solar Atlas 均不可用",
  });
});

afterEach(() => {
  cleanup();
});

describe("FuelsSection（油气与燃料）", () => {
  it("未配置 EIA 密钥时显示后端原因，不显示零库存/零产量", async () => {
    fns.fetchUsFuels.mockResolvedValue({ enabled: false, note: "未配置 EIA_API_KEY：美国化石能源快照不可用。" });
    render(<FuelsSection />);

    await waitFor(() => expect(screen.getByText(/美国化石能源快照不可用/)).toBeTruthy());
    expect(screen.queryByText("天然气库存")).toBeNull();
    expect(screen.queryByText("原油产量")).toBeNull();
    expect(screen.queryByText("0")).toBeNull();
  });

  it("天然气项带 error 时其余两项仍显示", async () => {
    fns.fetchUsFuels.mockResolvedValue({
      enabled: true,
      natural_gas_storage: { error: "天然气库存上游失败" },
      crude_production: {
        latest: { period: "2024-01", value: 1234, units: "MBBL/D" },
        series: [{ period: "2023-12", value: 1200 }, { period: "2024-01", value: 1234 }],
      },
      coal_production: {
        latest: { period: "2023", value: 555, units: "short tons" },
        series: [{ period: "2022", value: 540 }, { period: "2023", value: 555 }],
      },
    });
    render(<FuelsSection />);

    await waitFor(() => expect(screen.getByText(/天然气库存上游失败/)).toBeTruthy());
    expect(screen.getAllByText("原油产量", { exact: false }).length).toBeGreaterThan(0);
    expect(screen.getAllByText("煤炭产量", { exact: false }).length).toBeGreaterThan(0);
    expect(screen.getByText("1,234")).toBeTruthy();
    expect(screen.getByText("555", { selector: 'strong' })).toBeTruthy();
  });
});

describe("WorldEnergySection（全球能源结构）", () => {
  it("原样显示 EIA 的口径说明（五类构成与总量口径不同）", async () => {
    render(<WorldEnergySection />);
    await waitFor(() => expect(screen.getByText(/两者口径不同，不要互相换算/)).toBeTruthy());
  });

  it("OWID 对比里该年无值的行显示 —，页面上不出现 0", async () => {
    fns.fetchOwidCompare.mockResolvedValue({
      found: true, metric: "primary_energy", year: 2022,
      values: [
        { iso: "CHN", country: "China", year: 2022, metric: "primary_energy", value: 900.5, mix: null },
        { iso: "USA", country: "United States", year: 2022, metric: "primary_energy", value: null, mix: null },
      ],
    });
    render(<WorldEnergySection />);

    await waitFor(() => expect(screen.getByText("900.5")).toBeTruthy());
    expect(screen.getByText("—")).toBeTruthy();
    expect(screen.queryByText("0")).toBeNull();
  });
});

describe("RenewableResourceSection（点位可再生资源）", () => {
  async function query() {
    fireEvent.change(screen.getByLabelText("纬度"), { target: { value: "40" } });
    fireEvent.change(screen.getByLabelText("经度"), { target: { value: "116" } });
    fireEvent.click(screen.getByText("查询"));
  }

  it("只有 NASA POWER 成功时，Solar Atlas 块显示失败原因，且都不显示 0", async () => {
    fns.fetchRenewableResource.mockResolvedValue({
      lat: 40, lon: 116,
      power: {
        elevation_m: 50,
        annual: { ALLSKY_SFC_SW_DWN: 5.5, WS10M: 3.2 },
        units: { ALLSKY_SFC_SW_DWN: "kWh/m²/day", WS10M: "m/s" },
        labels: { ALLSKY_SFC_SW_DWN: "水平面总辐照", WS10M: "10 米风速" },
        sources: ["MERRA-2"],
        period: "2001-2020",
        note: "20 年气候态（2001–2020），非当前实测；来自再分析/模型",
      },
      solar_atlas: null,
      errors: { solar_atlas: "Solar Atlas 请求超时" },
      available: true,
    });
    render(<RenewableResourceSection />);
    await query();

    await waitFor(() => expect(screen.getByText(/Solar Atlas 请求超时/)).toBeTruthy());
    expect(screen.getByText("5.5")).toBeTruthy();
    expect(screen.getByText(/非当前实测/)).toBeTruthy();
    expect(screen.queryByText("0")).toBeNull();
  });

  it("两个信源都失败时显示不可用说明", async () => {
    fns.fetchRenewableResource.mockRejectedValue({
      response: {
        status: 502,
        data: {
          error: "NASA POWER 与 Global Solar Atlas 均不可用",
          available: false,
          errors: { power: "功率服务超时", solar_atlas: "太阳图服务超时" },
        },
      },
    });
    render(<RenewableResourceSection />);
    await query();

    await waitFor(() => expect(screen.getByText(/均不可用/)).toBeTruthy());
    expect(screen.getByText(/功率服务超时/)).toBeTruthy();
    expect(screen.getByText(/太阳图服务超时/)).toBeTruthy();
  });
});
