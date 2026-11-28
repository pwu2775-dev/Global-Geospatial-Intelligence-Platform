import { describe, expect, it } from "vitest";
import { defaultBasemapId, hillshadePaint, isLightBasemap } from "./basemapTone";
import { basemapCatalog } from "./basemapCatalog";

describe("底图深浅与兜底默认值", () => {
  it("浅色底图识别", () => {
    for (const id of ["protomaps-light", "carto-positron", "carto-voyager", "gsi-pale"]) expect(isLightBasemap(id)).toBe(true);
    for (const id of ["protomaps-dark", "carto-dark", "esri-satellite"]) expect(isLightBasemap(id)).toBe(false);
  });

  it("没有 MapTiler 密钥时默认 Protomaps Dark，有密钥时仍是 MapTiler Streets Dark（carto-dark）", () => {
    expect(defaultBasemapId(false)).toBe("protomaps-dark");
    expect(defaultBasemapId(true)).toBe("carto-dark");
  });

  it("没有密钥时 Protomaps 排在底图列表最前；有密钥时 MapTiler 仍在最前", () => {
    expect(basemapCatalog(false).slice(0, 2).map((b) => b.id)).toEqual(["protomaps-dark", "protomaps-light"]);
    expect(basemapCatalog(true)[0].id).toBe("carto-dark");
  });

  it("浅色底图的地形阴影用白色高光、较弱强度，不把浅色地面刷暗", () => {
    const light = hillshadePaint(true);
    const dark = hillshadePaint(false);
    expect(light["hillshade-highlight-color"]).toBe("#ffffff");
    expect(light["hillshade-exaggeration"]).toBeLessThan(dark["hillshade-exaggeration"]);
    expect(dark["hillshade-highlight-color"]).toBe("#516274");
  });
});
