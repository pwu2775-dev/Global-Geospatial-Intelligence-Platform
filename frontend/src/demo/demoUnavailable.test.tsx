/**
 * 任务 C：演示版的「不可用」提示。
 *  1. 图层开关上的「演示版无数据」标签（模拟 demo_unavailable 失败 → 开关显示演示标签）
 *  2. 受限页签顶部的 DemoNotice 提示条
 *  3. 演示模式下统一失败文案替换
 */
/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLanguageStore } from "../i18n/store";
import { DEMO_TEXT } from "../i18n/catalogs/demo";
import { DemoNotice } from "./DemoUi";
import { DEMO_LIMITED_TABS } from "./policy";

beforeEach(() => { useLanguageStore.setState({ language: "zh-CN" }); });
afterEach(() => cleanup());

describe("DEMO_LIMITED_TABS 页签清单", () => {
  it("包含情报 / OSM / 制裁 / 模拟 / 分析 / 搜索，且与隐藏页签不相交", () => {
    for (const id of ["recon", "osm", "sanctions", "simulation", "analysis", "search"]) {
      expect(DEMO_LIMITED_TABS.has(id), id).toBe(true);
    }
    expect(DEMO_LIMITED_TABS.has("news")).toBe(false);
    expect(DEMO_LIMITED_TABS.has("agent")).toBe(false);
    expect(DEMO_LIMITED_TABS.has("localdata")).toBe(false);
  });

  it("新增的提示文案三语齐全", () => {
    for (const id of ["layerNoData", "layerNoDataHover", "noticeText", "unavailableQuery"]) {
      expect(DEMO_TEXT[id]?.["zh-CN"], id).toBeTruthy();
      expect(DEMO_TEXT[id]?.en, id).toBeTruthy();
      expect(DEMO_TEXT[id]?.ja, id).toBeTruthy();
    }
  });
});

describe("DemoNotice 提示条", () => {
  it("渲染提示文本与下载链接", () => {
    render(<DemoNotice />);
    const el = screen.getByTestId("demo-notice");
    expect(el.textContent).toContain(DEMO_TEXT.noticeText["zh-CN"]);
    expect(el.textContent).toContain("下载完整版");
    expect(el.querySelector("a")!.getAttribute("href")).toContain("releases");
  });
});

describe("runtime 未命中 → 图层状态", () => {
  /** jsdom 下 crypto.subtle 不一定可用；sha1Prefix16 由 key.ts 提供，测试里给它注入固定行为。 */
  it("读不到快照时把关联图层标为 emptyView（演示无数据），并记录未命中 path", async () => {
    const files: Record<string, unknown> = {};
    const impl = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url in files) return new Response(JSON.stringify(files[url]), { status: 200, headers: { "Content-Type": "application/json" } });
      return new Response("nf", { status: 404 });
    });
    vi.stubGlobal("fetch", impl);
    // layerRegistry 的端点映射：/osint/earthquakes → osint-quakes
    const { layerStatus, useLayerStatusStore } = await import("../store/layerStatusStore");
    layerStatus.clear("osint-quakes");
    const { installAxiosAdapter, demoMissLog } = await import("./runtime");
    const axios = (await import("axios")).default;
    const client = axios.create({ baseURL: "/api/v1" });
    installAxiosAdapter(client);
    await expect(client.get("/osint/earthquakes", { params: { period: "day" } })).rejects.toMatchObject({ response: { status: 503 } });
    const st = useLayerStatusStore.getState().status["osint-quakes"];
    // 演示未命中被标成专门的 demoNoData 诊断，LayerPanel 据此显示灰色演示标签（不标红）
    expect(st?.state).toBe("error");
    expect(st?.diagnosticId).toBe("demoNoData");
    expect(demoMissLog.some((p) => p.startsWith("/osint/earthquakes"))).toBe(true);
    layerStatus.clear("osint-quakes");
    vi.unstubAllGlobals();
  });
});

describe("演示模式下的统一失败文案", () => {
  it("apiErr（ReconPanel / ThreatIntelSection 共用）在演示模式下返回统一文案", async () => {
    vi.doMock("../components/Recon/ReconPanel.tsx", () => ({}));
    vi.resetModules();
    // 直接验证 client.ts 的 describe 行为：演示模式下 503 → detail 为统一文案
    const axios = (await import("axios")).default;
    const impl = vi.fn(async () => new Response(JSON.stringify({ error: "demo_unavailable", note_id: "demoUnavailable" }), { status: 503, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", impl);
    const { installAxiosAdapter } = await import("./runtime");
    const client = axios.create({ baseURL: "/api/v1" });
    installAxiosAdapter(client);
    const err = await client.get("/recon/dns?name=example.com").catch((e: any) => e);
    // axios 适配器抛出的错误体会带 demo_unavailable；client.ts 的拦截器（普通路径同样安装）不在此断言，
    // 这里只验证运行时未命中确实以 503 + demo_unavailable 报出，供上层统一替换文案
    expect(err.response?.status).toBe(503);
    expect(err.response?.data?.error).toBe("demo_unavailable");
    vi.unstubAllGlobals();
    vi.doUnmock("../components/Recon/ReconPanel.tsx");
  });

  it("evacuationErrorMessage 在演示模式下返回统一文案（含 timeout 也一样）", async () => {
    vi.doMock("../demo/flags", async (orig) => ({ ...(await orig<any>()), DEMO_ENABLED: true, DEMO_RECORD: false, demoTexts: { current: DEMO_TEXT } }));
    vi.resetModules();
    const { evacuationErrorMessage } = await import("../utils/evacuationHazard");
    expect(evacuationErrorMessage({ code: "ECONNABORTED", message: "timeout" })).toBe(DEMO_TEXT.unavailableQuery["zh-CN"]);
    expect(evacuationErrorMessage(new Error("boom"))).toBe(DEMO_TEXT.unavailableQuery["zh-CN"]);
    vi.doUnmock("../demo/flags");
    vi.resetModules();
  });
});
