// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import MacroOrganizations, { organizationExportRows } from "./MacroOrganizations";
import { fetchMacroOrganizations, fetchMacroOrganization, type MacroOrganization, type MacroOrganizationSnapshot } from "../../api/macroOrganizations";

vi.mock("../../api/macroOrganizations", () => ({ fetchMacroOrganizations: vi.fn(), fetchMacroOrganization: vi.fn() }));
const member = { code: "TWN", name: "中华台北", officialName: "Chinese Taipei", flag: "tw" };
const organization = { id: "apec", name: "APEC", fullName: "亚太经济合作组织", memberCount: 2, membershipAsOf: "2026-10-13", membershipSourceUrl: "https://www.apec.org/about-us/about-apec/member-economies", websiteUrl: "https://www.apec.org", members: [member] };
const metric = { value: null, coveredValue: 1200.125, unit: "美元", label: "GDP", period: "2024", status: "partial", source: "World Bank WDI", note: "一个成员缺失" };
const fixture: MacroOrganizationSnapshot = { organization, requestedPeriod: "latest", period: "2024", selectionBasis: "common_period", status: "partial", memberCount: 2, coveredCount: 1, missingMembers: [member], metrics: { gdp: metric, population: { ...metric, label: "人口", unit: "人", coveredValue: 100 }, gdp_per_capita: { ...metric, label: "人均 GDP", unit: "美元/人", coveredValue: 12.00125 } }, members: [{ ...member, gdp: { value: null, period: null, status: "missing" }, population: { value: null, period: null, status: "missing" }, gdp_per_capita: { value: null, period: null, status: "missing" } }], source: "World Bank WDI", sourceUrl: "https://data.worldbank.org", aggregationMethod: "sum_current_members", membershipAsOf: "2026-10-13", checkedAt: "2026-10-13T01:00:00Z", note: "按当前成员统计" };
afterEach(() => { cleanup(); vi.clearAllMocks(); });
describe("MacroOrganizations", () => {
  it("exposes partial coverage without labeling a subtotal as a full total and retains unsupported members", async () => {
    vi.mocked(fetchMacroOrganizations).mockResolvedValue({ organizations: [organization], minYear: 2015, maxYear: 2026 });
    vi.mocked(fetchMacroOrganization).mockResolvedValue(fixture);
    const select = vi.fn();
    render(<MacroOrganizations year="latest" refreshKey={0} onSelectCountry={select} />);
    await screen.findByText("共同统计年：2024");
    expect(screen.getByText("共同统计年：2024")).toBeTruthy();
    expect(screen.getByText("同年 GDP 与人口覆盖 1 / 2 个成员")).toBeTruthy();
    expect(screen.getAllByText("完整合计缺失")).toHaveLength(3);
    expect(screen.getAllByText(/已覆盖成员小计/)).toHaveLength(2);
    expect(screen.getByRole("table").textContent).toContain("缺失");
    expect(screen.getByAltText("中华台北旗帜").getAttribute("src")).toBe("/media/macro/flag-tw.svg");
    fireEvent.click(screen.getByRole("button", { name: "查看中华台北画像" }));
    expect(select).not.toHaveBeenCalled();
    expect(screen.getByText("世界银行国家目录未提供画像")).toBeTruthy();
    expect(fetchMacroOrganization).toHaveBeenCalledTimes(1);
  });
  it("exports unrounded values and blank missing values with source/period metadata", () => {
    const rows = organizationExportRows(fixture);
    expect(rows.some(row => row.includes(1200.125))).toBe(true);
    expect(rows.some(row => row[0] === "member" && row.includes("TWN") && row.includes(null))).toBe(true);
    expect(rows[0]).toContain("membership_as_of");
  });
  it("aborts an obsolete detail request on year changes", async () => {
    vi.mocked(fetchMacroOrganizations).mockResolvedValue({ organizations: [organization], minYear: 2015, maxYear: 2026 });
    vi.mocked(fetchMacroOrganization).mockImplementation(() => new Promise(() => {}));
    const { rerender } = render(<MacroOrganizations year="2024" refreshKey={0} />);
    await waitFor(() => expect(fetchMacroOrganization).toHaveBeenCalledTimes(1));
    const signal = vi.mocked(fetchMacroOrganization).mock.calls[0][2];
    rerender(<MacroOrganizations year="2023" refreshKey={0} />);
    expect(signal?.aborted).toBe(true);
    await waitFor(() => expect(fetchMacroOrganization).toHaveBeenCalledTimes(2));
  });
  it("keeps the membership visible without issuing an unsupported year request", async () => {
    vi.mocked(fetchMacroOrganizations).mockResolvedValue({ organizations: [organization], minYear: 2015, maxYear: 2026 });
    render(<MacroOrganizations year="2010" refreshKey={0} />);
    await screen.findByRole("table");
    expect(screen.getByText(/组织统计支持 2015–2026 年/)).toBeTruthy();
    expect(fetchMacroOrganization).not.toHaveBeenCalled();
  });
  it("opens supported country portraits through the parent's catalog", async () => {
    const china = { code: "CHN", name: "中国", officialName: "China", flag: "cn" };
    const chinaOrg = { ...organization, members: [china] };
    vi.mocked(fetchMacroOrganizations).mockResolvedValue({ organizations: [chinaOrg], minYear: 2015, maxYear: 2026 });
    vi.mocked(fetchMacroOrganization).mockResolvedValue({ ...fixture, organization: chinaOrg, members: [{ ...fixture.members[0], ...china }] });
    const select = vi.fn();
    render(<MacroOrganizations year="latest" onSelectCountry={select} supportedCountryCodes={["CHN"]} />);
    await screen.findByText("共同统计年：2024");
    fireEvent.click(screen.getByRole("button", { name: "查看中国画像" }));
    expect(select).toHaveBeenCalledWith("CHN");
  });
});

const expandedOrganizations: MacroOrganization[] = [
  { ...organization, id: "eu", name: "EU", fullName: "欧洲联盟" },
  { ...organization, id: "nato", name: "NATO", fullName: "北大西洋公约组织" },
  organization,
  { ...organization, id: "brics", name: "BRICS", fullName: "金砖国家" },
  { ...organization, id: "asean", name: "ASEAN", fullName: "东南亚国家联盟" },
  { ...organization, id: "sco", name: "SCO", fullName: "上海合作组织" },
  { ...organization, id: "g7", name: "G7", fullName: "七国集团", memberCount: 7, membershipNote: "欧盟参与 G7，统计仅覆盖七个成员国家。", participants: [{ id: "eu", name: "欧盟", fullName: "European Union", flag: "eu", websiteUrl: "https://european-union.europa.eu/" }] },
  { ...organization, id: "gcc", name: "GCC", fullName: "海湾阿拉伯国家合作委员会" },
];
describe("expanded organization directory", () => {
  it("uses real asset paths for all eight groups and dates presidency badges", async () => {
    vi.mocked(fetchMacroOrganizations).mockResolvedValue({ organizations: expandedOrganizations, minYear: 2015, maxYear: 2026 });
    vi.mocked(fetchMacroOrganization).mockResolvedValue(fixture);
    render(<MacroOrganizations year="latest" />);
    await screen.findByAltText("GCC官方标识");
    const expected = { EU: "eu.svg", NATO: "nato.svg", APEC: "apec.jpg", BRICS: "brics-2026.png", ASEAN: "asean.png", SCO: "sco.svg", G7: "g7-2026.svg", GCC: "gcc.png" };
    for (const [name, file] of Object.entries(expected)) {
      const label = name === "G7" || name === "BRICS" ? "2026 主席国/峰会标识" : "官方标识";
      expect(screen.getByAltText(`${name}${label}`).getAttribute("src")).toBe(`/media/macro/organizations/${file}`);
    }
    expect(screen.getByRole("heading", { name: "国际组织与合作机制" })).toBeTruthy();
  });
  it("shows the EU separately for G7 and retains the active statistics during filtering", async () => {
    vi.mocked(fetchMacroOrganizations).mockResolvedValue({ organizations: expandedOrganizations, minYear: 2015, maxYear: 2026 });
    vi.mocked(fetchMacroOrganization).mockImplementation(async id => ({ ...fixture, organization: expandedOrganizations.find(o => o.id === id)!, memberCount: id === "g7" ? 7 : 2 }));
    render(<MacroOrganizations year="latest" />);
    fireEvent.click(await screen.findByRole("button", { name: /G7.*七国集团/ }));
    await screen.findByText("欧盟参与 G7，统计仅覆盖七个成员国家。");
    expect(screen.getByText("参与方（不计入成员国家合计）：")).toBeTruthy();
    expect(screen.getByText("European Union")).toBeTruthy();
    expect(screen.getByAltText("欧盟旗帜").getAttribute("src")).toBe("/media/macro/organizations/eu.svg");
    const requests = vi.mocked(fetchMacroOrganization).mock.calls.length;
    fireEvent.change(screen.getByRole("searchbox", { name: "查找组织" }), { target: { value: "东南亚" } });
    expect(screen.getByRole("button", { name: /ASEAN.*东南亚国家联盟/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /G7.*七国集团/ })).toBeNull();
    expect(screen.getByText("1 / 8 · 当前：G7")).toBeTruthy();
    expect(screen.getByText("European Union")).toBeTruthy();
    expect(fetchMacroOrganization).toHaveBeenCalledTimes(requests);
    fireEvent.change(screen.getByRole("searchbox", { name: "查找组织" }), { target: { value: "no-such-group" } });
    expect(screen.getByText("没有匹配的组织，当前统计仍保留。")).toBeTruthy();
    expect(screen.getByRole("table")).toBeTruthy();
    fireEvent.change(screen.getByRole("searchbox", { name: "查找组织" }), { target: { value: "" } });
    expect(screen.getByRole("button", { name: /G7.*七国集团/ }).getAttribute("aria-pressed")).toBe("true");
  });
});
