/** @vitest-environment jsdom */
/**
 * 录制模式（src/demo/recorder.ts）的单测：去重、导出格式与快照清单一致、只记后端 GET。
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import axios from "axios";
import { exportRequests, installRecorder, recordRequest, resetRecorder, toRecorded } from "./recorder";

beforeEach(resetRecorder);
afterEach(() => { vi.unstubAllGlobals(); });

describe("录制模式", () => {
  it("toRecorded：去掉 /api/v1 前缀，保留原始参数顺序", () => {
    expect(toRecorded("/api/v1/news/headlines?limit=30&hours=24")).toEqual({
      path: "/news/headlines", params: [["limit", "30"], ["hours", "24"]],
    });
    expect(toRecorded("/api/v1/news/headlines")).toEqual({ path: "/news/headlines", params: [] });
  });

  it("toRecorded：非后端地址返回 null", () => {
    expect(toRecorded("/demo-data/x/_.json")).toBeNull();
    expect(toRecorded("https://tiles.example.com/1/2.png")).toBeNull();
    expect(toRecorded("/media/macro/world.json")).toBeNull();
  });

  it("recordRequest：同 path + 同参数只记一次；参数不同分别记", () => {
    expect(recordRequest("/a", [["k", "x"]])).toBe(true);
    expect(recordRequest("/a", [["k", "x"]])).toBe(false);
    expect(recordRequest("/a", [["k", "y"]])).toBe(true);
    expect(exportRequests()).toEqual([
      { path: "/a", params: [["k", "x"]] },
      { path: "/a", params: [["k", "y"]] },
    ]);
  });

  it("installRecorder：包装 fetch，只记后端 GET，不改行为", async () => {
    const real = vi.fn(async () => new Response("ok"));
    vi.stubGlobal("fetch", real);
    const undo = installRecorder();
    const f = window.fetch as typeof fetch;
    await f("/api/v1/x?p=1");
    await f("/api/v1/y", { method: "POST" });
    await f("https://other.example/z");
    expect(exportRequests()).toEqual([{ path: "/x", params: [["p", "1"]] }]);
    expect(real).toHaveBeenCalledTimes(3);
    expect(typeof window.__ggipDemoExport).toBe("function");
    expect(window.__GGIP_DEMO_REQUESTS__).toHaveLength(1);
    undo();
  });
});

describe("录制模式：axios 通道", () => {
  /** 测试可控的「原始 adapter」：证明 recording adapter 记录后把请求原样交给它。 */
  const fakeAdapter = vi.fn(async (config: any) => ({
    data: { ok: 1, url: config.url }, status: 200, statusText: "OK", headers: {}, config,
  }));

  beforeEach(() => { fakeAdapter.mockClear(); });

  it("axios GET 不经过 window.fetch——由 recording adapter 记录后透传给原 adapter", async () => {
    const impl = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", impl);
    const client = axios.create({ baseURL: "/api/v1", adapter: fakeAdapter });
    installRecorder(client);
    const r = await client.get("/news/headlines", { params: { hours: 24, limit: 30 } });
    expect(r.status).toBe(200);
    expect(r.data).toEqual({ ok: 1, url: "/news/headlines" });
    expect(fakeAdapter).toHaveBeenCalledTimes(1);
    expect(impl).not.toHaveBeenCalled();
    expect(exportRequests()).toEqual([{ path: "/news/headlines", params: [["hours", "24"], ["limit", "30"]] }]);
  });

  it("axios 非 GET 透传但不记录", async () => {
    const client = axios.create({ baseURL: "/api/v1", adapter: fakeAdapter });
    installRecorder(client);
    await client.post("/agent/chat", { q: 1 });
    expect(fakeAdapter).toHaveBeenCalledTimes(1);
    expect(exportRequests()).toEqual([]);
  });

  it("undo 恢复原 adapter", () => {
    const client = axios.create({ baseURL: "/api/v1", adapter: fakeAdapter });
    const undo = installRecorder(client);
    expect(client.defaults.adapter).not.toBe(fakeAdapter);
    undo();
    expect(client.defaults.adapter).toBe(fakeAdapter);
  });

  it("fetch 与 axios 记到同一条只算一次", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}")));
    const client = axios.create({ baseURL: "/api/v1", adapter: fakeAdapter });
    installRecorder(client);
    await client.get("/a", { params: { k: "x" } });
    await window.fetch("/api/v1/a?k=x");
    expect(exportRequests()).toEqual([{ path: "/a", params: [["k", "x"]] }]);
  });
});
