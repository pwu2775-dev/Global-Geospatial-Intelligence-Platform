import { describe, expect, it } from "vitest";
import { basemapRequirementNotices } from "./layerRequirements";
import { basemapCatalog } from "./basemapCatalog";

describe("底图的密钥依赖提示（与图层面板同一套文案）", () => {
  it("天地图 / Bing 依赖服务端密钥，沿用图层面板的「需服务端配置」写法", () => {
    expect(basemapRequirementNotices("tianditu-satellite", true, "zh-CN")).toEqual([
      { level: "degraded", text: "需服务端配置 TIANDITU_API_KEY，未配置时为空" },
    ]);
    expect(basemapRequirementNotices("bing-satellite", false, "zh-CN")[0].text).toBe("需服务端配置 BING_MAPS_API_KEY，未配置时为空");
  });

  it("服务端已确认配置的密钥不再提示「未配置时为空」", () => {
    expect(basemapRequirementNotices("tianditu-satellite", true, "zh-CN", { tianditu: true })).toEqual([]);
    expect(basemapRequirementNotices("bing-satellite", true, "zh-CN", { bing_maps: false })).toHaveLength(1);
  });

  it("MapTiler 系列（有密钥时 carto-* 即 MapTiler Streets）标明使用客户端密钥", () => {
    for (const id of ["carto-dark", "carto-positron", "carto-voyager", "maptiler-satellite", "maptiler-terrain"]) {
      const n = basemapRequirementNotices(id, true, "zh-CN");
      expect(n).toHaveLength(1);
      expect(n[0].text).toContain("MapTiler");
    }
  });

  it("没有 MapTiler 密钥时 carto-* 是免密钥的 CARTO 兜底，不标注；免密钥底图都不标注", () => {
    for (const id of ["carto-dark", "carto-positron", "carto-voyager"]) expect(basemapRequirementNotices(id, false, "zh-CN")).toEqual([]);
    const keyless = ["protomaps-dark", "protomaps-light", "esri-satellite", "esri-terrain", "eox-s2cloudless", "gibs-truecolor", "esri-wayback", "gsi-pale", "satellite-global-hd"];
    for (const id of keyless) expect(basemapRequirementNotices(id, false, "zh-CN")).toEqual([]);
  });

  it("目录里每张底图都有确定答案（新增底图时提醒补登记）", () => {
    const ids = basemapCatalog(true).map((b) => b.id);
    for (const id of ids) expect(Array.isArray(basemapRequirementNotices(id, true, "en"))).toBe(true);
    expect(basemapRequirementNotices("tianditu-satellite", true, "en")[0].text).toContain("TIANDITU_API_KEY");
  });
});
