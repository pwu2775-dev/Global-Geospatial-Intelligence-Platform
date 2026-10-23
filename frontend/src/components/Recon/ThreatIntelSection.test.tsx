/** @vitest-environment jsdom */

/**
 * 网络威胁态势区块。最关键的两条：
 * - 上游失败 / 字段缺失时显示 — 或错误，绝不能落成 0 / 「无漏洞」冒充。
 * - KEV 条目上的勒索关联、已过截止徽章要如实出现；NVD 限流要提示而不是当故障。
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  const toggleLayer = vi.fn();
  return {
    fetchThreatKev: vi.fn(),
    fetchThreatRecent: vi.fn(),
    toggleLayer,
    mapState: { availableLayers: [{ id: "osint-cyber" }], toggleLayer },
  };
});

vi.mock("../../api/recon", () => ({
  fetchThreatKev: h.fetchThreatKev,
  fetchThreatRecent: h.fetchThreatRecent,
}));
vi.mock("../../store/mapStore", () => ({
  useMapStore: { getState: () => h.mapState },
}));

import ThreatIntelSection from "./ThreatIntelSection";

const KEV = {
  summary: {
    total: 1754, ransomware_linked: 361, forensic_triage: 89, recent_count: 33,
    catalog_version: "2026.10.21", released: "2026-10-21",
  },
  items: [
    {
      cve: "CVE-2026-106931", vendor: "Acme", product: "Widget", name: "Widget RCE",
      date_added: "2026-10-20", due_date: "2026-11-10", due_overdue: false,
      ransomware: true, forensic_triage: false, cwes: ["CWE-78"],
      description: "desc one", action: "apply patch", notes: null,
    },
    {
      cve: "CVE-2026-000002", vendor: "Beta", product: "Gadget", name: "Gadget XSS",
      date_added: "2026-10-19", due_date: "2026-10-10", due_overdue: true,
      ransomware: false, forensic_triage: true, cwes: ["CWE-79"],
      description: "desc two", action: "apply patch", notes: null,
    },
  ],
  days: 14,
  source: "CISA Known Exploited Vulnerabilities (KEV)",
  note: "KEV 是 CISA 认定「已在实际攻击中被利用」的漏洞，不代表全部漏洞。",
};

const RECENT = {
  days: 7,
  start: "2026-10-13T00:00:00.000Z",
  end: "2026-10-20T00:00:00.000Z",
  total: 2925,
  items: [
    {
      id: "CVE-2026-9999", published: "2026-10-20", status: "Analyzed",
      description: "A very bad bug",
      cvss: { base: 9.8, severity: "HIGH", vector: "CVSS:3.1/AV:N" },
      references: ["https://example.test/cve"],
    },
  ],
  rate_limited: true,
  source: "NVD API 2.0",
  note: "最近 N 天新发布的 CVE。",
};

describe("ThreatIntelSection", () => {
  beforeEach(() => {
    h.mapState.availableLayers = [{ id: "osint-cyber" }];
  });

  afterEach(() => {
    cleanup();
    h.fetchThreatKev.mockReset();
    h.fetchThreatRecent.mockReset();
    h.toggleLayer.mockReset();
  });

  it("渲染 KEV 概览数字、勒索关联与已过截止徽章", async () => {
    h.fetchThreatKev.mockResolvedValue(KEV);
    render(<ThreatIntelSection />);

    await waitFor(() => expect(screen.getByText("1754")).toBeTruthy());
    expect(screen.getByText("361")).toBeTruthy();
    expect(screen.getByText("89")).toBeTruthy();
    expect(screen.getByText("33")).toBeTruthy();

    expect(screen.getByText("CVE-2026-106931")).toBeTruthy();
    expect(screen.getByText("勒索关联")).toBeTruthy();
    expect(screen.getByText("CVE-2026-000002")).toBeTruthy();
    expect(screen.getByText("已过截止")).toBeTruthy();

    // 折叠时不展示描述，点击后展开
    expect(screen.queryByText("desc one")).toBeNull();
    fireEvent.click(screen.getByText("CVE-2026-106931"));
    expect(screen.getByText("desc one")).toBeTruthy();
    expect(screen.getByText("CWE-78")).toBeTruthy();
  });

  it("summary 字段为 null 时显示 —，不写 0", async () => {
    h.fetchThreatKev.mockResolvedValue({
      ...KEV,
      summary: {
        total: null, ransomware_linked: null, forensic_triage: null, recent_count: null,
        catalog_version: null, released: null,
      },
      items: [],
    });
    render(<ThreatIntelSection />);

    await waitFor(() => expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(4));
    expect(screen.queryByText("0")).toBeNull();
  });

  it("KEV 取数失败时显示错误，不显示「0 条」冒充没有数据", async () => {
    h.fetchThreatKev.mockRejectedValue(new Error("boom"));
    render(<ThreatIntelSection />);

    await waitFor(() => expect(screen.getByText(/CISA KEV 取数失败/)).toBeTruthy());
    expect(screen.queryByText(/0 条/)).toBeNull();
    expect(screen.queryByText(/没有新增 KEV 条目/)).toBeNull();
  });

  it("加载 NVD 最近 CVE 后渲染列表与严重度，并如实提示限流", async () => {
    h.fetchThreatKev.mockResolvedValue(KEV);
    h.fetchThreatRecent.mockResolvedValue(RECENT);
    render(<ThreatIntelSection />);

    await waitFor(() => expect(screen.getByText("1754")).toBeTruthy());
    fireEvent.click(screen.getByText("加载"));

    await waitFor(() => expect(screen.getByText("CVE-2026-9999")).toBeTruthy());
    expect(screen.getByText(/CVSS 9\.8/)).toBeTruthy();
    expect(screen.getAllByText("HIGH").length).toBeGreaterThan(0);
    expect(screen.getByText(/NVD 免密钥限流中/)).toBeTruthy();
  });

  it("C2 入口切换已注册的 osint-cyber 图层", async () => {
    h.fetchThreatKev.mockResolvedValue(KEV);
    render(<ThreatIntelSection />);

    await waitFor(() => expect(screen.getByText("1754")).toBeTruthy());
    fireEvent.click(screen.getByText("在地图查看"));
    expect(h.toggleLayer).toHaveBeenCalledWith("osint-cyber");
  });
});
