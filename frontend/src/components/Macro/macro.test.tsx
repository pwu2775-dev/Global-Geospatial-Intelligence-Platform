// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
const api = vi.hoisted(() => ({ fetchMacroCatalog: vi.fn(), fetchMacroSnapshot: vi.fn(), fetchMacroCompare: vi.fn(), fetchMacroSeries: vi.fn(), fetchMacroPorts: vi.fn(), fetchMacroQuakes: vi.fn() }));
const hdiApi = vi.hoisted(() => ({ fetchHdiSnapshot: vi.fn(), fetchHdiCatalog: vi.fn(), fetchHdiSeries: vi.fn(), fetchHdiCompare: vi.fn() }));
vi.mock("../../api/macro", async importOriginal => ({ ...(await importOriginal<typeof import("../../api/macro")>()), ...api }));
vi.mock("../../api/hdi", () => ({ ...hdiApi }));
vi.mock("../../api/macroOrganizations", () => ({ fetchMacroOrganizations: vi.fn(async () => ({ organizations: [], minYear: 2015, maxYear: 2026 })), fetchMacroOrganization: vi.fn() }));
vi.mock("../Layout/FloatingPanel", () => ({ default: ({ children, onClose }: any) => <div role="dialog" aria-label="宏观工作台"><button aria-label="关闭浮窗" onClick={onClose}>关闭</button>{children({ w: 1400, h: 900 })}</div> }));
import MacroWorkspace from "./MacroWorkspace";
import { CompareView, SeriesView } from "./MacroDataViews";
import { useMacroStore } from "../../store/macroStore";
import { useMapStore } from "../../store/mapStore";
import { formatMetric, macroCsvCell, TrendLine } from "./macroUi";
import { FALLBACK_COUNTRIES, macroPorts } from "../../api/macro";
import apiClient from "../../api/client";

beforeEach(() => {
  Object.values(api).forEach(mock => mock.mockReset());
  Object.values(hdiApi).forEach(mock => mock.mockReset());
  useMacroStore.setState({ open: true, country: "WLD", page: "overview", watch: [], compare: ["CHN", "USA", "DEU", "JPN"], pinned: ["gdp", "air_passengers", "container_teu", "renewables"] });
  api.fetchMacroCatalog.mockResolvedValue({ countries: [], indicators: [] });
  api.fetchMacroSnapshot.mockResolvedValue({ country: "WLD", label: "全球", metrics: { gdp: { value: 0, period: "2024", unit: "USD", label: "GDP", source: "World Bank WDI", status: "ok", note: "年度统计" } } });
  api.fetchMacroCompare.mockResolvedValue({ label: "GDP", rows: [], unit: "USD", period: "2024", source: "World Bank WDI", note: "同期" });
  api.fetchMacroSeries.mockResolvedValue({ time: ["2023", "2024"], values: [1, null], unit: "USD", source: "World Bank WDI", label: "GDP" });
  api.fetchMacroPorts.mockResolvedValue([]); api.fetchMacroQuakes.mockResolvedValue([]);
  hdiApi.fetchHdiCatalog.mockResolvedValue({ indicators: [{ id: "hdi", label: "HDI", unit: "指数(0–1)", minYear: 1990, maxYear: 2023 }], dataset: { version: "2025 HDR", minYear: 1990, maxYear: 2023 } });
  hdiApi.fetchHdiSnapshot.mockResolvedValue({ iso3: "WLD", country: "全球", indicator: "hdi", label: "人类发展指数 HDI", unit: "指数(0–1)", period: "2022", value: null, status: "missing", note: "HDI 不是民权/自由评分。" });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => [] }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("宏观真实数据与工作区", () => {
  it("wires country classification filters to candidates without switching the selected country", async () => {
    useMacroStore.setState({ country: "CHN" });
    api.fetchMacroCatalog.mockResolvedValue({ countries: [FALLBACK_COUNTRIES[0], { ...FALLBACK_COUNTRIES[1], income_level: { id: "UMC", value: "Upper middle income" } }, { ...FALLBACK_COUNTRIES[2], income_level: { id: "HIC", value: "High income" } }], indicators: [] });
    render(<MacroWorkspace onNavigate={vi.fn()} />);
    await waitFor(() => expect(screen.getByLabelText("宏观地区").querySelectorAll("option")).toHaveLength(3));
    fireEvent.change(screen.getByLabelText("按收入组筛选"), { target: { value: "HIC" } });
    await waitFor(() => expect(screen.getByLabelText("宏观地区").querySelectorAll("option")).toHaveLength(2));
    expect(useMacroStore.getState().country).toBe("CHN");
    expect(screen.getByLabelText("宏观地区").querySelector('option[value="USA"]')).toBeTruthy();
    expect(screen.getByText(/当前国家 中国 不在筛选结果中/)).toBeTruthy();
  });
  it("exports external text as literal cells and preserves negative numeric observations", () => {
    expect(macroCsvCell('=HYPERLINK("https://example.org")')).toContain("'=HYPERLINK");
    expect(macroCsvCell("\t+SUM(1,2)")).toContain("'\t+SUM");
    expect(macroCsvCell(-2.5)).toBe('"-2.5"');
  });
  it("keeps persisted comparison regions removable when the catalog falls back", async () => {
    useMacroStore.setState({ compare: ["CAN", "KOR", "CHE", "ITA", "ESP"] });
    render(<CompareView countries={FALLBACK_COUNTRIES} indicators={[{ id: "gdp", label: "GDP", unit: "USD", description: "" }]} year="latest" refresh={0} />);
    expect(screen.getByLabelText("加入比较地区").hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "移除比较CAN" }));
    expect(useMacroStore.getState().compare).not.toContain("CAN");
    expect(screen.getByLabelText("加入比较地区").hasAttribute("disabled")).toBe(false);
  });
  it("uses one common positive year for all indexed country series", async () => {
    api.fetchMacroSeries.mockImplementation(async (code: string) => ({ country: code, indicator: "gdp", label: "GDP", unit: "USD", source: "WB", note: "年度统计", status: "ok", time: ["2020", "2021"], values: code === "USA" ? [9, 18] : [0, 2] }));
    render(<SeriesView allowCompare country="CHN" indicators={[{ id: "gdp", label: "GDP", unit: "USD", description: "" }]} refresh={0} />);
    fireEvent.change(screen.getByLabelText("加入对比地区"), { target: { value: "USA" } });
    await screen.findByTestId("macro-trend-path-USA");
    await waitFor(() => expect(screen.getByRole("button", { name: "共同基期 = 100" }).hasAttribute("disabled")).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "共同基期 = 100" }));
    fireEvent.focus(screen.getByTestId("macro-trend-hit"));
    expect(screen.getByRole("tooltip").textContent).toContain("美国：50 指数");
    fireEvent.keyDown(screen.getByTestId("macro-trend-hit"), { key: "ArrowRight" });
    expect(screen.getByRole("tooltip").textContent).toContain("中国：100 指数");
    expect(screen.getByRole("tooltip").textContent).toContain("美国：100 指数");
  });
  it("waits for the primary region before exporting or choosing a shared index base", async () => {
    let complete!: (value: unknown) => void;
    const pending = new Promise(resolve => { complete = resolve; });
    const record = (code: string) => ({ country: code, indicator: "gdp", label: "GDP", unit: "USD", source: "WB", note: "年度统计", status: "ok", time: ["2020", "2021"], values: [1, 2] });
    api.fetchMacroSeries.mockImplementation((code: string) => code === "CHN" ? pending : Promise.resolve(record(code)));
    render(<SeriesView allowCompare country="CHN" indicators={[{ id: "gdp", label: "GDP", unit: "USD", description: "" }]} refresh={0} />);
    fireEvent.change(screen.getByLabelText("加入对比地区"), { target: { value: "USA" } });
    await screen.findByTestId("macro-trend-path-USA");
    expect(screen.getByRole("button", { name: "导出全部地区" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "共同基期 = 100" }).hasAttribute("disabled")).toBe(true);
    await act(async () => complete(record("CHN")));
    await waitFor(() => expect(screen.getByRole("button", { name: "导出全部地区" }).hasAttribute("disabled")).toBe(false));
  });
  it("adds another country to trends and aligns values by year rather than row index", async () => {
    api.fetchMacroSeries.mockImplementation(async (code: string) => ({ country: code, indicator: "gdp", label: "GDP", unit: "USD", source: "WB", note: "年度统计", status: "ok", time: code === "USA" ? ["2021"] : ["2020", "2021"], values: code === "USA" ? [9] : [1, 2] }));
    render(<SeriesView allowCompare country="CHN" indicators={[{ id: "gdp", label: "GDP", unit: "USD", description: "" }]} refresh={0} />);
    await screen.findByTestId("macro-trend-path");
    fireEvent.change(screen.getByLabelText("加入对比地区"), { target: { value: "USA" } });
    await screen.findByTestId("macro-trend-path-USA");
    fireEvent.focus(screen.getByTestId("macro-trend-hit"));
    expect(screen.getByRole("tooltip").textContent).toContain("美国：缺失数据");
    fireEvent.keyDown(screen.getByTestId("macro-trend-hit"), { key: "ArrowRight" });
    expect(screen.getByRole("tooltip").textContent).toContain("美国：9 USD");
    fireEvent.click(screen.getByRole("button", { name: "移除美国" }));
    await waitFor(() => expect(screen.queryByTestId("macro-trend-path-USA")).toBeNull());
  });
  it("preserves zero vs missing and does not draw across gaps", () => {
    expect(formatMetric(0, "USD")).toBe("0"); expect(formatMetric(null, "USD")).toBe("—");
    expect(formatMetric(12.345, "‰")).toBe("12.35‰");
    const { container } = render(<TrendLine values={[1, 2, null, 4, 5]} times={["2020", "2021", "2022", "2023", "2024"]} label="趋势" />);
    expect(container.querySelectorAll("polyline")).toHaveLength(2);
  });
  it("keeps PortWatch missing counts null and accepts coordinates at0", () => {
    const rows = macroPorts({ type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "Point", coordinates: [0, 0] }, properties: { portname: "Port" } }] });
    expect(rows[0].vessels).toBeNull(); expect(rows[0].lon).toBe(0);
  });
  it("filters USGS feed bins to the actually displayed M4+ threshold", async () => {
    const actual = await vi.importActual<typeof import("../../api/macro")>("../../api/macro");
    vi.spyOn(apiClient, "get").mockResolvedValue({ data: { features: [2.5, 4, 5].map(mag => ({ id: String(mag), geometry: { type: "Point", coordinates: [114, 22] }, properties: { mag, title: `M${mag}` } })) } });
    expect((await actual.fetchMacroQuakes()).map(q => q.mag)).toEqual([4, 5]);
  });
  it("limits comparison objects and persists preferences without restoring open windows", () => {
    const s = useMacroStore.getState(); s.toggleCompare("DEU"); s.toggleCompare("JPN"); s.toggleCompare("USA");
    expect(useMacroStore.getState().compare).toHaveLength(2);
    s.toggleCompare("SGP"); s.toggleCompare("NLD"); s.toggleCompare("GBR"); s.toggleCompare("FRA");
    expect(useMacroStore.getState().compare).toHaveLength(5);
    s.toggleWatch("CHN");
    const persisted = JSON.parse(localStorage.getItem("ggip-macro-settings")!).state;
    expect(persisted.watch).toContain("CHN"); expect(persisted.open).toBeUndefined();
  });
  it("opens with real source values and viewport fullscreen fallback, leaving layers unchanged", async () => {
    const before = useMapStore.getState().activeLayerIds;
    render(<MacroWorkspace onNavigate={() => {}} />);
    await waitFor(() => expect(within(screen.getByRole("button", { name: "查看经济规模 · GDP趋势" })).getByText("0")).toBeTruthy());
    fireEvent.click(screen.getByLabelText("全屏宏观工作台"));
    await waitFor(() => expect(document.querySelector(".macro-workspace")?.getAttribute("data-window-mode")).toBe("fullscreen"));
    fireEvent.click(screen.getByLabelText("退出宏观全屏"));
    expect(document.querySelector(".macro-workspace")?.getAttribute("data-window-mode")).toBe("window");
    expect(useMapStore.getState().activeLayerIds).toBe(before);
  });
  it("changing country discards old snapshot rather than relabeling it", async () => {
    render(<MacroWorkspace onNavigate={() => {}} />);
    await waitFor(() => expect(within(screen.getByRole("button", { name: "查看经济规模 · GDP趋势" })).getByText("0")).toBeTruthy());
    api.fetchMacroSnapshot.mockReturnValue(new Promise(() => {}));
    fireEvent.change(screen.getByLabelText("宏观地区"), { target: { value: "CHN" } });
    await waitFor(() => expect(within(screen.getByRole("button", { name: "查看经济规模 · GDP趋势" })).queryByText("0")).toBeNull());
    expect(api.fetchMacroSnapshot.mock.calls[api.fetchMacroSnapshot.mock.calls.length - 1][0]).toBe("CHN");
  });
  it("clears country selection via the visible global overview control", async () => {
    useMacroStore.setState({ country: "CHN", page: "region" });
    render(<MacroWorkspace onNavigate={() => {}} />);
    expect(screen.getByRole("button", { name: "全球概况" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "全球概况" }));
    await waitFor(() => expect(useMacroStore.getState().country).toBe("WLD"));
    expect(useMacroStore.getState().page).toBe("overview");
    expect(screen.getByLabelText("宏观地区").querySelector('option[value="WLD"]')?.textContent).toBe("不选国家（全球）");
  });
  it("shows the livelihood & governance groups with placeholders instead of zeros", async () => {
    render(<MacroWorkspace onNavigate={() => {}} />);
    expect(screen.getByText("民生与治理")).toBeTruthy();
    expect(screen.getByText("生活条件")).toBeTruthy();
    expect(screen.getByText("发展与不平等")).toBeTruthy();
    expect(screen.getByText("权利与司法")).toBeTruthy();
    const section = screen.getByLabelText("民生与治理");
    expect(within(section).getByText(/待后续接入/)).toBeTruthy();
    expect(within(section).getByText(/每天 3.00 美元/)).toBeTruthy();
    expect(within(section).getByRole("button", { name: "出生时预期寿命" })).toBeTruthy();
    expect(within(section).queryByText("0")).toBeNull();
  });
});
