/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildProtomapsStyle, ensureProtomapsSourceUrl, protomapsSourceUrl, protomapsUrlStale } from "./protomaps";

const DAY = 24 * 3600 * 1000;
const OLD = "https://build.protomaps.com/20261105.pmtiles";

afterEach(() => { localStorage.clear(); vi.unstubAllGlobals(); });

// 复现：浏览器很早以前缓存过一次 build 地址，Protomaps 只保留约一周的 daily build，
// 旧文件早已 404。原逻辑只要缓存里有地址就直接用、从不再探测，底图永远空白。
describe("Protomaps build 地址过期后要重新探测", () => {
  it("缓存超过 24h 视为过期；刚写入的不过期；手动覆盖地址永不过期", () => {
    localStorage.setItem("ggip-protomaps-build-v2", OLD);
    localStorage.setItem("ggip-protomaps-build-v2-ts", String(Date.now() - 23 * DAY));
    expect(protomapsSourceUrl()).toBe(OLD);        // 同步取值仍给出旧地址（先画出来，再后台刷新）
    expect(protomapsUrlStale()).toBe(true);

    localStorage.setItem("ggip-protomaps-build-v2-ts", String(Date.now()));
    expect(protomapsUrlStale()).toBe(false);

    localStorage.setItem("ggip-protomaps-build-v2-ts", String(Date.now() - 23 * DAY));
    localStorage.setItem("ggip-protomaps-url", "https://example.org/self-hosted.pmtiles");
    expect(protomapsUrlStale()).toBe(false);
  });

  it("过期缓存：探测到最新可用的 build 并更新缓存", async () => {
    localStorage.setItem("ggip-protomaps-build-v2", OLD);
    localStorage.setItem("ggip-protomaps-build-v2-ts", String(Date.now() - 23 * DAY));
    // 当天的 build 还没生成（404），前一天的可用（206）
    let calls = 0;
    vi.stubGlobal("fetch", vi.fn(async () => ({ status: calls++ === 0 ? 404 : 206 })));
    const url = await ensureProtomapsSourceUrl();
    expect(url).not.toBe(OLD);
    expect(url).toMatch(/^https:\/\/build\.protomaps\.com\/\d{8}\.pmtiles$/);
    expect(localStorage.getItem("ggip-protomaps-build-v2")).toBe(url);
    expect(protomapsUrlStale()).toBe(false);
  });
});

// 复现：build.protomaps.com 的 CORS 只放行 localhost:3000/5173 等开发端口。桌面版（127.0.0.1:47615）
// 直连探测必然失败 → 样式回落默认深色 CARTO，表现为「选了 Protomaps Light 仍是深色」。daily build 一律经后端同源代理读。
describe("Protomaps daily build 经后端代理读取（上游 CORS 白名单）", () => {
  it("探测请求发往后端代理，而不是直连 build.protomaps.com", async () => {
    const fetchMock = vi.fn(async (_u: string) => ({ status: 206 }));
    vi.stubGlobal("fetch", fetchMock);
    await ensureProtomapsSourceUrl();
    const probed = String(fetchMock.mock.calls[0][0]);
    expect(probed).toMatch(/\/api\/v1\/map\/protomaps\/\d{8}\.pmtiles$/);
    expect(probed).not.toContain("build.protomaps.com");
  });

  it("样式里的瓦片源走代理；手动自托管地址保持直连", () => {
    localStorage.setItem("ggip-protomaps-build-v2", "https://build.protomaps.com/20261127.pmtiles");
    localStorage.setItem("ggip-protomaps-build-v2-ts", String(Date.now()));
    const src = (buildProtomapsStyle("protomaps-light")!.sources as any).protomaps.url as string;
    expect(src).toMatch(/^pmtiles:\/\/https?:\/\/[^/]+\/api\/v1\/map\/protomaps\/20261127\.pmtiles$/);

    localStorage.setItem("ggip-protomaps-url", "https://example.org/self-hosted.pmtiles");
    expect((buildProtomapsStyle("protomaps-light")!.sources as any).protomaps.url).toBe("pmtiles://https://example.org/self-hosted.pmtiles");
  });
});
