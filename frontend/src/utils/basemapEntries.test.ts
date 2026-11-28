import { describe, expect, it } from "vitest";
import { basemapEntries } from "./basemapEntries";

const ids = (hasKey: boolean, server: Record<string, boolean> = {}) =>
  basemapEntries(hasKey, server).map((e) => `${e.locked ? "!" : ""}${e.key}`);

describe("底图列表：需要密钥但未配置的底图也列出来，标为锁定", () => {
  it("有 MapTiler 密钥：与原目录一致，没有锁定项", () => {
    const list = basemapEntries(true, { bing_maps: true, tianditu: true });
    expect(list.every((e) => !e.locked)).toBe(true);
    expect(list[0].option.name).toContain("MapTiler");
  });

  it("没有 MapTiler 密钥：5 个 MapTiler 底图锁定，放回原来的位置", () => {
    const l = ids(false, { bing_maps: true, tianditu: true });
    expect(l.slice(0, 2)).toEqual(["protomaps-dark", "protomaps-light"]);
    const voyager = l.indexOf("carto-voyager");
    expect(l.slice(voyager + 1, voyager + 4)).toEqual(["!maptiler:carto-dark", "!maptiler:carto-positron", "!maptiler:carto-voyager"]);
    const hd = l.indexOf("satellite-global-hd");
    expect(l.slice(hd + 1, hd + 3)).toEqual(["!maptiler-satellite", "!maptiler-terrain"]);
    // 锁定项的 key 与可选的 CARTO 底图不重名（MapTiler Streets 沿用 carto-* 作 id）
    expect(new Set(l.map((x) => x.replace("!", ""))).size).toBe(l.length);
  });

  it("服务端密钥：明确未配置才锁；状态未知时不锁", () => {
    expect(ids(true, { bing_maps: false, tianditu: true })).toContain("!bing-satellite");
    expect(ids(true, { bing_maps: false, tianditu: true })).toContain("tianditu-satellite");
    expect(ids(true, {})).toContain("bing-satellite");
  });

  it("锁定项带上要填的密钥名称（用于提示）", () => {
    const e = basemapEntries(false, { tianditu: false }).find((x) => x.key === "tianditu-satellite")!;
    expect(e.locked?.keyName).toBe("TIANDITU_API_KEY");
    const m = basemapEntries(false, {}).find((x) => x.key === "maptiler-satellite")!;
    expect(m.locked?.keyName).toContain("MapTiler");
    expect(m.option.id).toBe("maptiler-satellite");
  });
});
