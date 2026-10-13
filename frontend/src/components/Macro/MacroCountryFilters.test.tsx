// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MacroCountry } from "../../api/macro";
import MacroCountryFilters, { EMPTY_COUNTRY_FILTERS, filterMacroCountries } from "./MacroCountryFilters";
vi.mock("../../api/macroOrganizations", () => ({ fetchMacroOrganizations: vi.fn(async () => ({ organizations: [], minYear: 2015, maxYear: 2026 })) }));
const countries: MacroCountry[] = [
  { code: "WLD", name: "全球", flag: null, lon: 0, lat: 20 },
  { code: "CHN", name: "中国", official_name: "China", flag: "cn", lon: 104, lat: 35, continents: ["Asia"], income_level: { id: "UMC", value: "Upper middle income" }, political_regime: { id: 0, label: "封闭型威权体制", year: 2025, source: "V-Dem (2026)", url: "https://ourworldindata.org/grapher/political-regime", dataset_version: "2026", license: "CC BY-SA" } },
  { code: "RUS", name: "俄罗斯", flag: "ru", lon: 30, lat: 60, continents: ["Asia", "Europe"], income_level: { id: "HIC", value: "High income" } },
];
afterEach(cleanup);
describe("country filters", () => {
  it("filters organization membership without adding missing or aggregate countries", () => {
    const group = { id: "brics", members: [{ code: "CHN" }, { code: "RUS" }, { code: "TWN" }] } as any;
    expect(filterMacroCountries(countries, { ...EMPTY_COUNTRY_FILTERS, organization: "brics", income: "UMC" }, [group]).map(c => c.code)).toEqual(["CHN"]);
  });
  it("intersects source classifications, searches official names and retains missing as unknown", () => {
    expect(filterMacroCountries(countries, { ...EMPTY_COUNTRY_FILTERS, continent: "Asia", income: "UMC", regime: "0" }).map(row => row.code)).toEqual(["CHN"]);
    expect(filterMacroCountries(countries, { ...EMPTY_COUNTRY_FILTERS, continent: "Europe" }).map(row => row.code)).toEqual(["RUS"]);
    expect(filterMacroCountries(countries, { ...EMPTY_COUNTRY_FILTERS, search: "china" }).map(row => row.code)).toEqual(["CHN"]);
    expect(filterMacroCountries(countries, { ...EMPTY_COUNTRY_FILTERS, regime: "unknown" }).map(row => row.code)).toEqual(["RUS"]);
  });
  it("reports exclusion without changing current country and resets candidates", () => {
    const changed = vi.fn();
    render(<MacroCountryFilters countries={countries} onChange={changed} activeCountry="CHN" />);
    fireEvent.change(screen.getByLabelText("按洲筛选"), { target: { value: "Europe" } });
    expect(changed).toHaveBeenLastCalledWith(["RUS"]);
    expect(screen.getByText(/当前国家 中国 不在筛选结果中/)).toBeTruthy();
    fireEvent.click(screen.getByText("重置筛选"));
    expect(changed).toHaveBeenLastCalledWith(["WLD", "CHN", "RUS"]);
    expect(screen.queryByText(/当前国家 中国 不在筛选结果中/)).toBeNull();
  });
  it("exposes method link and observation year when research classification is selected", () => {
    render(<MacroCountryFilters countries={countries} onChange={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("按政治体制筛选"), { target: { value: "0" } });
    expect(screen.getByText(/当前候选数据年份：2025/)).toBeTruthy();
    expect(screen.getByText(/V-Dem \/ Regimes of the World/).getAttribute("href")).toBe("https://ourworldindata.org/grapher/political-regime");
  });
});
