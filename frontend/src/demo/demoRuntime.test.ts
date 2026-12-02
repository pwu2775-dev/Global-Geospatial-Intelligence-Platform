/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import axios from "axios";
import { installAxiosAdapter, installDemoRuntime, installFetchWrapper, loadDemoMeta, readSnapshot } from "./runtime";
import { isDemoBlockedPath, DEMO_HIDDEN_LAYERS, DEMO_HIDDEN_PRESETS, DEMO_HIDDEN_TABS, withoutHiddenLayers } from "./policy";

const SNAP = { results: [1, 2, 3] };

/** 用 fetch mock 模拟静态站点上的 demo-data 文件。 */
function mockStatic(files: Record<string, unknown>) {
  const impl = vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url in files) return new Response(JSON.stringify(files[url]), { status: 200, headers: { "Content-Type": "application/json" } });
    return new Response("not found", { status: 404 });
  });
  vi.stubGlobal("fetch", impl);
  return impl;
}

const lastPath = (impl: ReturnType<typeof mockStatic>) => {
  const calls = impl.mock.calls.map((c) => String(c[0]));
  return calls[calls.length - 1];
};

beforeEach(() => { vi.restoreAllMocks(); });
afterEach(() => { vi.unstubAllGlobals(); });

describe("演示 axios 适配器", () => {
  it("GET 读到快照当 200 返回，文件名符合 demoKey 规则", async () => {
    const impl = mockStatic({ "/demo-data/news/headlines/1047994b17a9e6e7.json": SNAP });
    const client = axios.create({ baseURL: "/api/v1" });
    installAxiosAdapter(client);
    const r = await client.get("/news/headlines", { params: { hours: 24, limit: 30 } });
    expect(r.status).toBe(200);
    expect(r.data).toEqual(SNAP);
    expect(lastPath(impl)).toBe("/demo-data/news/headlines/1047994b17a9e6e7.json");
  });

  it("无参数时读 _.json", async () => {
    const impl = mockStatic({ "/demo-data/news/headlines/_.json": SNAP });
    const client = axios.create({ baseURL: "/api/v1" });
    installAxiosAdapter(client);
    await client.get("/news/headlines");
    expect(lastPath(impl)).toBe("/demo-data/news/headlines/_.json");
  });

  it("读不到快照 → 503 + demo_unavailable 响应体", async () => {
    mockStatic({});
    const client = axios.create({ baseURL: "/api/v1" });
    installAxiosAdapter(client);
    await expect(client.get("/nope/thing")).rejects.toMatchObject({
      response: { status: 503, data: { error: "demo_unavailable", note_id: "demoUnavailable" } },
    });
  });

  it("非 GET 一律 503，且不去读快照", async () => {
    const impl = mockStatic({ "/demo-data/agent/chat/_.json": { should: "not be read" } });
    const client = axios.create({ baseURL: "/api/v1" });
    installAxiosAdapter(client);
    await expect(client.post("/agent/chat", { q: 1 })).rejects.toMatchObject({ response: { status: 503 } });
    expect(impl).not.toHaveBeenCalled();
  });

  it("屏蔽路径（/agent /keys /mcp /desktop/settings）即使有快照也 503", async () => {
    const impl = mockStatic({
      "/demo-data/keys/status/_.json": { leak: true },
      "/demo-data/mcp/tokens/_.json": { leak: true },
    });
    const client = axios.create({ baseURL: "/api/v1" });
    installAxiosAdapter(client);
    for (const p of ["/keys/status", "/mcp/tokens", "/desktop/settings", "/agent/briefs/world"]) {
      await expect(client.get(p)).rejects.toMatchObject({ response: { status: 503 } });
    }
    expect(impl).not.toHaveBeenCalled();
  });

  it("readSnapshot 直接可用：返回快照与键", async () => {
    mockStatic({ "/demo-data/geo/search/2c33880cafc32ed1.json": SNAP });
    const r = await readSnapshot("/api/v1/geo/search?q=北京 天安门&lang=zh-CN");
    expect(r?.status).toBe(200);
    expect(r?.key).toEqual({
      path: "/geo/search",
      canonicalQuery: "lang=zh-CN&q=%E5%8C%97%E4%BA%AC%20%E5%A4%A9%E5%AE%89%E9%97%A8",
      file: "demo-data/geo/search/2c33880cafc32ed1.json",
    });
  });
});

describe("演示 fetch 包装", () => {
  it("指向 API 前缀的 GET 读快照", async () => {
    mockStatic({ "/demo-data/news/headlines/_.json": SNAP });
    const undo = installFetchWrapper();
    const r = await window.fetch("/api/v1/news/headlines");
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual(SNAP);
    undo();
  });

  it("读不到 → 503 + JSON 错误体", async () => {
    mockStatic({});
    const undo = installFetchWrapper();
    const r = await window.fetch("/api/v1/whatever");
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: "demo_unavailable", note_id: "demoUnavailable" });
    undo();
  });

  it("非 GET 的 API 请求 → 503", async () => {
    const impl = mockStatic({});
    const undo = installFetchWrapper();
    const r = await window.fetch("/api/v1/agent/chat", { method: "POST", body: "{}" });
    expect(r.status).toBe(503);
    expect(impl).not.toHaveBeenCalled();
    undo();
  });

  it("其他域名原样放行（不被包装层拦下）", async () => {
    const impl = mockStatic({});
    const undo = installFetchWrapper();
    await window.fetch("https://en.wikipedia.org/api/rest_v1/page/summary/X");
    await window.fetch("/media/macro/world.json");
    await window.fetch("/demo-data/_meta.json");
    expect(impl).toHaveBeenCalledTimes(3);
    undo();
  });
});

describe("_meta.json", () => {
  it("读取 generated_at", async () => {
    mockStatic({ "/demo-data/_meta.json": { generated_at: "2026-12-01T06:00:00Z", ok: 10, failed: [] } });
    const meta = await loadDemoMeta();
    expect(meta?.generated_at).toBe("2026-12-01T06:00:00Z");
  });
});

describe("演示策略", () => {
  it("屏蔽的路径前缀", () => {
    expect(isDemoBlockedPath("/keys/status")).toBe(true);
    expect(isDemoBlockedPath("/keys")).toBe(true);
    expect(isDemoBlockedPath("/mcp/focus")).toBe(true);
    expect(isDemoBlockedPath("/agent/briefs/world")).toBe(true);
    expect(isDemoBlockedPath("/desktop/settings")).toBe(true);
    expect(isDemoBlockedPath("/news/headlines")).toBe(false);
    expect(isDemoBlockedPath("/keysville/x")).toBe(false);
  });

  it("隐藏图层：冲突/军事/闪电/OpenSky 相关 id 都在名单里", () => {
    for (const id of ["conflict-events", "conflict-frontlines", "conflict-zones", "osint-taiwan-adiz", "mil-aircraft", "mil-bases", "mil-nuclear", "weather-lightning", "aviation-lightning"]) {
      expect(DEMO_HIDDEN_LAYERS.has(id), id).toBe(true);
    }
  });

  it("withoutHiddenLayers 过滤并保持顺序", () => {
    const layers = [{ id: "a" }, { id: "mil-bases" }, { id: "b" }, { id: "conflict-events" }];
    expect(withoutHiddenLayers(layers).map((l) => l.id)).toEqual(["a", "b"]);
  });

  it("隐藏的页签与预设", () => {
    expect([...DEMO_HIDDEN_TABS].sort()).toEqual(["agent", "localdata"]);
    expect([...DEMO_HIDDEN_PRESETS]).toEqual(["military"]);
  });
});

describe("installDemoRuntime", () => {
  it("幂等：重复调用返回同一个卸载函数，卸载后 fetch 恢复", async () => {
    mockStatic({ "/demo-data/_meta.json": { generated_at: "x" }, "/demo-data/a/_.json": { ok: 1 } });
    const before = window.fetch;
    const undo1 = installDemoRuntime([axios.create({ baseURL: "/api/v1" })]);
    const undo2 = installDemoRuntime([axios.create({ baseURL: "/api/v1" })]);
    expect(undo1).toBe(undo2);
    expect(window.fetch).not.toBe(before);
    undo1();
    // 卸载后恢复的是包装前的 fetch（window.fetch.bind 的结果），行为与原 fetch 一致
    const r = await window.fetch("/demo-data/_meta.json");
    expect(r.status).toBe(200);
  });
});
