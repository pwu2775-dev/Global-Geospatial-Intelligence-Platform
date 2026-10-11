/** @vitest-environment jsdom */

/**
 * 分析面板——武装冲突事件（UCDP）区块。
 *
 * 最关键的一条：**缺失即缺失、失败即失败**。
 *   · summary.note 必须原样出现，best 死亡合计旁必须点明「非确切死亡总数」。
 *   · best 为 null 的事件显示 `—`，**绝不写 0**；无经纬度标「无坐标」。
 *   · 检索失败显示错误，**绝不显示「命中 0 条」**（那会被读成「没有冲突数据」）。
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchUcdpSummary = vi.hoisted(() => vi.fn());
const fetchUcdpFacets = vi.hoisted(() => vi.fn());
const fetchUcdpSearch = vi.hoisted(() => vi.fn());
const flyTo = vi.hoisted(() => vi.fn());

vi.mock("../../api/ucdp", () => ({ fetchUcdpSummary, fetchUcdpFacets, fetchUcdpSearch }));
vi.mock("../../store/mapStore", () => ({
  useMapStore: { getState: () => ({ flyTo }) },
}));

import UcdpSection from "./UcdpSection";

const ATTRIBUTION = "UCDP GED v24.1（乌普萨拉冲突数据计划）· 免费开放，引用 UCDP/UPPDP";

const SUMMARY = {
  total_events: 349733,
  total_best_deaths: 3791599,
  year_range: { start: 1989, end: 2023 },
  countries: 124,
  by_type: [
    { type: "1", label: "国家间/国内武装冲突", events: 246119, deaths: 2234755 },
    { type: "2", label: "非国家武装冲突", events: 80000, deaths: 700000 },
    { type: "3", label: "针对平民的单方面暴力", events: 23614, deaths: 856844 },
  ],
  note: "UCDP GED v24.1 只收录达到死亡阈值的暴力事件：每年至少 25 例死亡，低于阈值的事件不收录；死亡数为 UCDP 估计，可能随版本修订；坐标为近似位置，where_prec 数字越大精度越低。覆盖 1989–2023 年。",
  attribution: ATTRIBUTION,
};

const FACETS = {
  countries: [
    { country: "Syria", country_id: "652", events: 86755 },
    { country: "Ukraine", country_id: "369", events: 50000 },
  ],
  types: SUMMARY.by_type,
  year_range: { start: 1989, end: 2023 },
  attribution: ATTRIBUTION,
};

const ITEMS = [
  {
    id: "1", year: "2023", type: "1", type_label: "国家间/国内武装冲突",
    conflict_name: "Government of Syria", dyad_name: "Gov vs IS", side_a: "Government of Syria", side_b: "Islamic State",
    country: "Syria", country_id: "652", region: "Middle East",
    lat: 35.0, lon: 38.0, where_prec: 3,
    date_start: "2023-10-05 00:00:00.000", date_end: "2023-10-05 00:00:00.000",
    deaths_a: 1, deaths_b: 2, deaths_civilians: 0, deaths_unknown: 0,
    best: 135, high: 200, low: 50, event_clarity: 1,
  },
  {
    id: "2", year: "2019", type: "2", type_label: "非国家武装冲突",
    conflict_name: "", dyad_name: "", side_a: "", side_b: "",
    country: "Nowhere", country_id: "0", region: "",
    lat: null, lon: null, where_prec: null,
    date_start: "", date_end: "",
    deaths_a: null, deaths_b: null, deaths_civilians: null, deaths_unknown: null,
    best: null, high: null, low: null, event_clarity: null,
  },
];

beforeEach(() => {
  fetchUcdpSummary.mockReset();
  fetchUcdpFacets.mockReset();
  fetchUcdpSearch.mockReset();
  flyTo.mockReset();
  fetchUcdpSummary.mockResolvedValue(SUMMARY);
  fetchUcdpFacets.mockResolvedValue(FACETS);
  fetchUcdpSearch.mockResolvedValue({ items: ITEMS, total: 2, attribution: ATTRIBUTION });
});

afterEach(cleanup);

describe("UcdpSection — 总览", () => {
  it("原样显示 note，并给出总事件数与 best 死亡合计（注明非确切死亡总数）", async () => {
    render(<UcdpSection />);
    await waitFor(() => expect(screen.getByText(/只收录达到死亡阈值/)).toBeTruthy());
    expect(screen.getByText(/每年至少 25 例死亡/)).toBeTruthy();
    expect(screen.getByText("349,733")).toBeTruthy();
    expect(screen.getByText("3,791,599")).toBeTruthy();
    expect(screen.getByText(/非确切死亡总数/)).toBeTruthy();
    expect(screen.getAllByText(/覆盖 1989–2023 年/).length).toBeGreaterThan(0);
  });

  it("国家下拉来自 facets，label 用英文国家名", async () => {
    render(<UcdpSection />);
    await waitFor(() => expect(screen.getByText("Syria")).toBeTruthy());
    expect(screen.getByText("Ukraine")).toBeTruthy();
  });

  it("summary 取数失败时显示错误，不渲染总览", async () => {
    fetchUcdpSummary.mockRejectedValue({ response: { status: 502 } });
    render(<UcdpSection />);
    await waitFor(() => expect(screen.getByText(/UCDP 数据不可用/)).toBeTruthy());
    expect(screen.queryByText("总事件数（仅收录达标冲突）")).toBeNull();
  });
});

describe("UcdpSection — 检索", () => {
  it("best 为 null 的行显示 — 且不出现 0；无坐标标「无坐标」", async () => {
    render(<UcdpSection />);
    await waitFor(() => expect(screen.getByText("Syria")).toBeTruthy());

    fireEvent.click(screen.getByText("查询"));
    await waitFor(() => expect(screen.getByText(/Nowhere/)).toBeTruthy());

    // best null → — 死亡，而不是 0
    expect(screen.getByText(/— 死亡/)).toBeTruthy();
    expect(screen.queryByText(/^0$/)).toBeNull();
    // 无经纬度 → 无坐标
    expect(screen.getByText("无坐标")).toBeTruthy();
  });

  it("展开显示 side_a↔side_b、conflict_name、best/high/low 与坐标精度，有坐标可 flyTo", async () => {
    render(<UcdpSection />);
    await waitFor(() => expect(screen.getByText("Syria")).toBeTruthy());
    fireEvent.click(screen.getByText("查询"));
    await waitFor(() => expect(screen.getByText(/2023-10-05/)).toBeTruthy());

    fireEvent.click(screen.getByText(/2023-10-05/));
    expect(screen.getByText(/Government of Syria ↔ Islamic State/)).toBeTruthy();
    expect(screen.getByText(/best 135 · high 200 · low 50/)).toBeTruthy();
    expect(screen.getByText(/坐标精度 3/)).toBeTruthy();
    expect(flyTo).toHaveBeenCalledWith(35.0, 38.0, 6);
  });

  it("检索失败显示错误，不显示「命中 0 条」", async () => {
    fetchUcdpSearch.mockRejectedValue({ response: { status: 502 } });
    render(<UcdpSection />);
    await waitFor(() => expect(screen.getByText("Syria")).toBeTruthy());

    fireEvent.click(screen.getByText("查询"));
    await waitFor(() => expect(screen.getByText(/UCDP 数据不可用/)).toBeTruthy());
    expect(screen.queryByText(/命中 0/)).toBeNull();
  });

  it("后端以 error 短路返回空列表时同样显示错误而非零结果", async () => {
    fetchUcdpSearch.mockResolvedValue({ items: [], total: 0, error: "UCDP 数据不可用：需先下载数据集" });
    render(<UcdpSection />);
    await waitFor(() => expect(screen.getByText("Syria")).toBeTruthy());

    fireEvent.click(screen.getByText("查询"));
    await waitFor(() => expect(screen.getByText(/需先下载数据集/)).toBeTruthy());
    expect(screen.queryByText(/命中 0/)).toBeNull();
  });

  it("切换冲突类型打到不同 type 参数", async () => {
    render(<UcdpSection />);
    await waitFor(() => expect(screen.getByText("Syria")).toBeTruthy());

    fireEvent.change(screen.getByLabelText("UCDP 冲突类型"), { target: { value: "2" } });
    fireEvent.click(screen.getByText("查询"));
    await waitFor(() => expect(fetchUcdpSearch).toHaveBeenCalledWith(
      expect.objectContaining({ type: "2", limit: 50, offset: 0 }),
    ));

    fireEvent.change(screen.getByLabelText("UCDP 冲突类型"), { target: { value: "1" } });
    fireEvent.click(screen.getByText("查询"));
    await waitFor(() => expect(fetchUcdpSearch).toHaveBeenCalledWith(
      expect.objectContaining({ type: "1" }),
    ));
  });
});
