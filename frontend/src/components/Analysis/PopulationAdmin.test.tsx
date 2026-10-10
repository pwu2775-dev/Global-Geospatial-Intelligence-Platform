/** @vitest-environment jsdom */

/**
 * 分析面板——人口（US Census / WorldPop）与行政区划（GADM）区块。
 *
 * 最关键的一条：**缺失即缺失**。
 *   · US Census 未配置密钥（enabled:false）时只显示 note，**绝不显示「0 人」**；
 *     取数失败也不渲染任何假数字。
 *   · WorldPop 的 note 必须原样出现（模型估算、不提供按点人口值）。
 *   · GADM 的 note 必须原样出现（第三方边界、不构成官方领土主张）。
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchGadmCountries = vi.hoisted(() => vi.fn());
const fetchGadmRegion = vi.hoisted(() => vi.fn());
const fetchWorldpopSubtypes = vi.hoisted(() => vi.fn());
const fetchWorldpopCatalog = vi.hoisted(() => vi.fn());
const fetchCensusStates = vi.hoisted(() => vi.fn());
const fetchCensusCounties = vi.hoisted(() => vi.fn());
const flyTo = vi.hoisted(() => vi.fn());

vi.mock("../../api/populationAdmin", () => ({
  fetchGadmCountries, fetchGadmRegion,
  fetchWorldpopSubtypes, fetchWorldpopCatalog,
  fetchCensusStates, fetchCensusCounties,
}));
vi.mock("../../store/mapStore", () => ({
  useMapStore: { getState: () => ({ flyTo }) },
}));

import PopulationSection from "./PopulationSection";
import GadmSection from "./GadmSection";

const CENSUS_DISABLED = {
  enabled: false as const,
  note: "未配置 CENSUS_API_KEY。免费申请：https://api.census.gov/data/key_signup.html ，在「密钥」面板填写后启用。",
};

const CENSUS_STATES = {
  enabled: true as const,
  dataset: "2020 dec/pl",
  states: [
    { fips: "06", name: "California", population: 39512223 },
    { fips: "48", name: "Texas", population: 29145505 },
    { fips: "99", name: "Missing Land", population: null },
  ],
  count: 3,
  attribution: "US Census Bureau · 2020 十年普查 · 权威官方人口统计",
  note: "仅美国州级（50 州 + DC + 属地），2020 十年普查 P1_001N 总人口；官方登记数，非估算。",
};

const COUNTIES = {
  enabled: true as const,
  dataset: "2020 dec/pl",
  state: "06",
  counties: [{ fips: "06037", name: "Los Angeles County", population: 10014009 }],
  count: 1,
  attribution: "US Census Bureau · 2020 十年普查 · 权威官方人口统计",
  note: "仅该州下辖县（county），2020 十年普查 P1_001N 总人口；官方登记数，非估算。",
};

const WORLDPOP_SUBTYPES = {
  subtypes: [{ name: "人口数", alias: "wpgp" }],
  attribution: "WorldPop（南安普顿大学）",
};

const WORLDPOP_CATALOG = {
  iso3: "CHN",
  subtype: "wpgp",
  datasets: [{
    title: "China 2020 UN Adjusted", desc: "模型估算", popyear: 2020,
    doi: "10.5258/SOTON/WP00647", citation: "WorldPop (2020).",
    file_url: "https://data.worldpop.org/CHN_ppp_2020.tif", license: "CC BY 4.0",
    data_format: "GeoTIFF", country: "China", iso3: "CHN",
  }],
  count: 1,
  attribution: "WorldPop（南安普顿大学）· 全球高分辨率人口栅格 · CC BY 4.0（以各数据集 license 为准）",
  note: "这是人口栅格数据集的目录，提供下载链接与 DOI；本平台不提供按经纬度取人口值（下载 GeoTIFF 需专用栅格软件/GIS）。数据集通常是模型估算（随机森林 dasymetric），不是普查登记数。",
};

const GADM_REGION = {
  iso3: "CHN", level: 0, type: "FeatureCollection",
  features: [{
    type: "Feature",
    properties: { GID_0: "CHN", COUNTRY: "China" },
    geometry: { type: "MultiPolygon", coordinates: [[[[116.4, 39.9], [117, 40], [116, 41], [116.4, 39.9]]]] },
  }],
  count: 1,
  attribution: "GADM（全球行政区划数据库）· v4.1",
  note: "GADM 行政区划边界系第三方整理，不构成官方领土主张；本平台仅作参考图层",
};

beforeEach(() => {
  for (const fn of [fetchGadmCountries, fetchGadmRegion, fetchWorldpopSubtypes, fetchWorldpopCatalog, fetchCensusStates, fetchCensusCounties]) fn.mockReset();
  flyTo.mockReset();
  // 每个用例都渲染整个 PopulationSection，默认给出成功响应；用例内再按需覆盖。
  fetchGadmCountries.mockResolvedValue({ countries: [], attribution: "" });
  fetchWorldpopSubtypes.mockResolvedValue(WORLDPOP_SUBTYPES);
  fetchCensusStates.mockResolvedValue(CENSUS_DISABLED);
});

afterEach(cleanup);

describe("PopulationSection — US Census", () => {
  it("未配置密钥时原样显示 note，且绝不出现「0 人」", async () => {
    render(<PopulationSection />);
    await waitFor(() => expect(screen.getByText(/未配置 CENSUS_API_KEY/)).toBeTruthy());
    expect(screen.queryByText(/^0/)).toBeNull();
  });

  it("配置密钥后按州列人口，点州展开县人口", async () => {
    fetchCensusStates.mockResolvedValue(CENSUS_STATES);
    fetchCensusCounties.mockResolvedValue(COUNTIES);
    render(<PopulationSection />);

    await waitFor(() => expect(screen.getByText("California")).toBeTruthy());
    expect(screen.getByText("39,512,223")).toBeTruthy();
    // 人口缺失显示 —，不写 0
    expect(screen.getByText("Missing Land")).toBeTruthy();
    expect(screen.queryByText("0")).toBeNull();

    fireEvent.click(screen.getByText("California"));
    await waitFor(() => expect(screen.getByText("Los Angeles County")).toBeTruthy());
    expect(fetchCensusCounties).toHaveBeenCalledWith("06");
    expect(screen.getByText("10,014,009")).toBeTruthy();
  });

  it("取数失败时给出失败说明，不渲染任何假数字", async () => {
    fetchCensusStates.mockRejectedValue({ response: { status: 502 } });
    render(<PopulationSection />);
    await waitFor(() => expect(screen.getByText(/US Census 数据暂不可用/)).toBeTruthy());
    expect(screen.queryByText(/^0/)).toBeNull();
    expect(screen.queryByText("California")).toBeNull();
  });
});

describe("PopulationSection — WorldPop", () => {
  it("页脚 note 原样出现，目录列出数据集，展开后给出下载外链", async () => {
    fetchWorldpopCatalog.mockResolvedValue(WORLDPOP_CATALOG);
    render(<PopulationSection />);

    fireEvent.change(screen.getByLabelText("WorldPop ISO3 国家码"), { target: { value: "CHN" } });
    fireEvent.click(screen.getByText("查询目录"));

    await waitFor(() => expect(screen.getByText(/不提供按经纬度取人口值/)).toBeTruthy());
    expect(screen.getByText("China 2020 UN Adjusted")).toBeTruthy();
    expect(fetchWorldpopCatalog).toHaveBeenCalledWith({ iso3: "CHN", subtype: undefined });

    fireEvent.click(screen.getByText("China 2020 UN Adjusted"));
    const link = await screen.findByText("下载 GeoTIFF");
    expect(link.closest("a")?.getAttribute("href")).toBe("https://data.worldpop.org/CHN_ppp_2020.tif");
    expect(screen.getByText(/许可：CC BY 4.0/)).toBeTruthy();
  });

  it("目录取数失败时给出失败说明，不显示「命中 0」", async () => {
    fetchWorldpopCatalog.mockRejectedValue({ response: { status: 502 } });
    render(<PopulationSection />);

    fireEvent.change(screen.getByLabelText("WorldPop ISO3 国家码"), { target: { value: "CHN" } });
    fireEvent.click(screen.getByText("查询目录"));

    await waitFor(() => expect(screen.getByText(/WorldPop 目录暂不可用/)).toBeTruthy());
    expect(screen.queryByText(/命中 0 个数据集/)).toBeNull();
  });
});

describe("GadmSection", () => {
  it("note 原样出现，展示 count 与边界名，点击可在地图定位", async () => {
    fetchGadmCountries.mockResolvedValue({ countries: [{ iso3: "CHN", name_zh: "中国" }, { iso3: "USA", name_zh: "美国" }], attribution: "GADM" });
    fetchGadmRegion.mockResolvedValue(GADM_REGION);
    render(<GadmSection />);

    await waitFor(() => expect(screen.getByText("中国（CHN）")).toBeTruthy());
    fireEvent.change(screen.getByLabelText("GADM 国家"), { target: { value: "CHN" } });

    await waitFor(() => expect(screen.getByText(/不构成官方领土主张/)).toBeTruthy());
    expect(screen.getByText(/共 1 个边界/)).toBeTruthy();
    expect(screen.getByText("China")).toBeTruthy();
    expect(fetchGadmRegion).toHaveBeenCalledWith({ iso3: "CHN", level: 0 });

    fireEvent.click(screen.getByText("China"));
    expect(flyTo).toHaveBeenCalledWith(39.9, 116.4, 6);
  });

  it("边界取数失败时给出失败说明，不渲染任何假 count", async () => {
    fetchGadmCountries.mockResolvedValue({ countries: [{ iso3: "CHN", name_zh: "中国" }], attribution: "GADM" });
    fetchGadmRegion.mockRejectedValue({ response: { status: 502 } });
    render(<GadmSection />);

    await waitFor(() => expect(screen.getByText("中国（CHN）")).toBeTruthy());
    fireEvent.change(screen.getByLabelText("GADM 国家"), { target: { value: "CHN" } });

    await waitFor(() => expect(screen.getByText(/GADM 边界数据暂不可用/)).toBeTruthy());
    expect(screen.queryByText(/共 \d+ 个边界/)).toBeNull();
  });
});
