// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import MacroRisks, { riskExportRows, riskReport } from "./MacroRisks";
import { fetchMacroRisks, type MacroRiskSnapshot } from "../../api/macroRisks";
import { MACRO_RISKS_TEXT } from "../../i18n/catalogs/macroRisksUi";
import { useLanguageStore } from "../../i18n";
vi.mock("../../api/macroRisks", () => ({ fetchMacroRisks: vi.fn() }));
const fixture: MacroRiskSnapshot = { country: "CHN", days: 7, generatedAt: "2026-10-13T00:00:00Z", window: { start: "2026-10-06", end: "2026-10-13" }, events: [], sources: [{ id: "acled", name: "ACLED", category: "war", sourceKind: "research", status: "unconfigured", count: null, updatedAt: null, period: "7 days", scope: "country", limitations: ["凭据未配置"] }], categories: [{ id: "war", label: "战争与地区冲突", count: null, officialCount: null, newsCount: null, severities: {}, updatedAt: null, coverage: "unavailable" }, { id: "natural", label: "自然灾害", count: 0, officialCount: 0, newsCount: 0, severities: {}, updatedAt: null, coverage: "complete" }], analysis: { timeBins: [], limitations: ["数据不代表完整风险"], note: "新闻是线索" } };
afterEach(() => { cleanup(); vi.clearAllMocks(); useLanguageStore.setState({ language: "zh-CN", manual: false }); });
describe("MacroRisks", () => {
  it.each([["en", "War and regional conflicts", "The source is unavailable"], ["ja", "戦争と地域紛争", "情報源が利用できない"]] as const)("renders structured risk text in %s", async (language, category, limitation) => {
    useLanguageStore.setState({ language, manual: true });
    vi.mocked(fetchMacroRisks).mockResolvedValue({ ...fixture, categories: [{ ...fixture.categories[0], label_id: "risk.category.war" }], sources: [{ ...fixture.sources[0], limitations_ids: ["risk.sourceUnavailable"] }] });
    render(<MacroRisks country="CHN" />);
    expect((await screen.findAllByText(category)).length).toBeGreaterThan(0);
    expect(screen.getByText(new RegExp(limitation))).toBeTruthy();
  });
  it("distinguishes unavailable from verified empty feeds", async () => {
    vi.mocked(fetchMacroRisks).mockResolvedValue(fixture);
    render(<MacroRisks country="CHN" refreshKey={0} />);
    await screen.findByText("凭据未配置");
    expect(screen.getByText("未配置")).toBeTruthy();
    expect(screen.getByText("数量未知")).toBeTruthy();
    expect(screen.getByText("0 条记录")).toBeTruthy();
    expect(screen.queryByText("低风险")).toBeNull();
  });
  it("separates news context and only locates after explicit action", async () => {
    const data: MacroRiskSnapshot = { ...fixture, events: [{ id: "news", title: "新闻标题", category: "war", type: "news", source: "GDELT", sourceKind: "news", eventDate: null, severityLabel: null, severityRaw: null, countryCode: null, lon: 10, lat: 20, confidence: "unknown", url: "https://example.org/news", scope: "global-context" }] };
    vi.mocked(fetchMacroRisks).mockResolvedValue(data);
    const locate = vi.fn();
    render(<MacroRisks country="CHN" refreshKey={0} onLocate={locate} />);
    await screen.findByText("新闻标题");
    expect(screen.getByText(/全球背景 · 不计入所选国家/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /新闻标题/ }).getAttribute("href")).toBe("https://example.org/news");
    expect(screen.getAllByText(/新闻线索/).length).toBeGreaterThan(0);
    expect(locate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "地图定位 新闻标题" }));
    expect(locate).toHaveBeenCalledWith(10, 20);
  });
  it("aborts old country requests", async () => {
    vi.mocked(fetchMacroRisks).mockImplementation(() => new Promise(() => {}));
    const { rerender } = render(<MacroRisks country="CHN" refreshKey={0} />);
    await waitFor(() => expect(fetchMacroRisks).toHaveBeenCalledTimes(1));
    const signal = vi.mocked(fetchMacroRisks).mock.calls[0][2];
    rerender(<MacroRisks country="USA" refreshKey={0} />);
    expect(signal?.aborted).toBe(true);
  });
  it("exports original scope, missing counts, evidence and limitations", () => {
    const withContext: MacroRiskSnapshot = { ...fixture, events: [{ id: "background", title: "未知国家背景", category: "natural", type: "earthquake", source: "USGS", sourceKind: "official", eventDate: "2026-10-12", severityLabel: "M5.1", severityRaw: 5.1, countryCode: null, lon: 10, lat: 20, confidence: "unknown", url: "https://earthquake.usgs.gov", scope: "global-context" }] };
    const rows = riskExportRows(withContext);
    expect(rows[0]).toContain("scope");
    expect(rows.some(row => row.includes("unconfigured") && row.includes(null))).toBe(true);
    expect(rows.some(row => row.includes("global-context") && row.includes("official") && row.includes("5.1"))).toBe(true);
    const zh = (id: string, values?: Record<string, string | number>) => { let out = (MACRO_RISKS_TEXT[id]?.["zh-CN"] ?? id); if (values) for (const [k, v] of Object.entries(values)) out = out.split(`{{${k}}}`).join(String(v)); return out; };
    expect(riskReport(fixture, zh)).toContain("CHN");
    expect(riskReport(fixture, zh)).toContain(zh("countUnknown"));
    expect(riskReport(fixture, zh)).toContain("数据不代表完整风险");
    const report = riskReport(withContext, zh);
    expect(report.indexOf("未知国家背景")).toBeGreaterThan(report.indexOf(zh("reportGlobalContext")));
  });
});
