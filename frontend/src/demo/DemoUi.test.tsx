/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DemoBadge, DemoGate, DemoOr, localSnapshotTime, useDemoMeta } from "./DemoUi";
import { DEMO_TEXT } from "../i18n/catalogs/demo";
import { incompleteIds } from "../i18n/catalog";
import { useLanguageStore } from "../i18n/store";
import { isDemo } from "./index";

afterEach(() => cleanup());

describe("演示版统一卡片", () => {
  it("显示标题、针对性说明与下载链接", () => {
    useLanguageStore.setState({ language: "zh-CN" });
    render(<DemoGate feature="aiChat" />);
    const card = screen.getByTestId("demo-gate");
    expect(card.textContent).toContain("演示版不提供此功能");
    expect(card.textContent).toContain(DEMO_TEXT["feat.aiChat"]["zh-CN"]);
    expect(card.getAttribute("role")).toBe("note");
    const link = card.querySelector("a")!;
    expect(link.getAttribute("href")).toBe("https://github.com/pwu2775-dev/Global-Geospatial-Intelligence-Platform/releases");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("非演示构建下 DemoOr 原样渲染 children（isDemo 编译期为 false）", () => {
    render(<DemoOr feature="mcp"><button>原功能</button></DemoOr>);
    expect(screen.getByRole("button", { name: "原功能" })).toBeTruthy();
    expect(screen.queryByTestId("demo-gate")).toBeNull();
    expect(isDemo).toBe(false);
  });
});

describe("顶栏演示标识", () => {
  it("有快照时间时显示「在线演示 · 数据快照于 …」和下载链接", () => {
    useLanguageStore.setState({ language: "zh-CN" });
    render(<DemoBadge />);
    const badge = screen.getByTestId("demo-badge");
    expect(badge.textContent).toContain("在线演示");
    expect(badge.textContent).toContain("下载完整版");
    expect(badge.textContent).toMatch(/快照/);
    expect(badge.getAttribute("title")).toBe(DEMO_TEXT.hoverTitle["zh-CN"]);
  });

  it("localSnapshotTime：有效 ISO → 本地时间串；无效 → null", () => {
    expect(localSnapshotTime("2026-12-01T06:00:00Z", "zh-CN")).toMatch(/2026/);
    expect(localSnapshotTime(null, "zh-CN")).toBeNull();
    expect(localSnapshotTime("not-a-date", "zh-CN")).toBeNull();
  });

  it("useDemoMeta 在没有运行时时返回 null 而不抛错", () => {
    let v: { generatedAt: string | null } | undefined;
    const Probe = () => { v = useDemoMeta(); return null; };
    render(<Probe />);
    expect(v?.generatedAt).toBeNull();
  });
});

describe("演示文案", () => {
  it("DEMO_TEXT 三语齐全", () => {
    expect(incompleteIds(DEMO_TEXT)).toEqual([]);
  });

  it("指引目录新增的两条三语齐全", () => {
    for (const id of ["tourAgentButton", "tourAgentBody"]) {
      expect(DEMO_TEXT[id]?.["zh-CN"], id).toBeTruthy();
      expect(DEMO_TEXT[id]?.en, id).toBeTruthy();
      expect(DEMO_TEXT[id]?.ja, id).toBeTruthy();
    }
  });

  it("英文界面下卡片不含中文", () => {
    useLanguageStore.setState({ language: "en" });
    render(<DemoGate feature="regionExport" />);
    expect(screen.getByTestId("demo-gate").textContent).not.toMatch(/[一-鿿]/);
  });
});
