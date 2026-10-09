import { describe, expect, it } from "vitest";
import { globalSatelliteStyle } from "./globalSatellite";
import { basemapCatalog } from "./basemapCatalog";

describe("全球高清卫星底图", () => {
  it("远景与近景使用不同真实信源，并限制原始瓦片层级", () => {
    const style = globalSatelliteStyle();
    const overview = style.sources.overview as any, detail = style.sources.detail as any;
    expect(overview.tiles[0]).toContain("s2cloudless-2024_3857");
    expect(overview.maxzoom).toBe(14);
    expect(overview.attribution).toContain("Copernicus");
    expect(detail.tiles[0]).toContain("World_Imagery/MapServer/tile/{z}/{y}/{x}");
    expect(detail.maxzoom).toBe(19);
    expect(detail.tiles[0]).toContain("?blankTile=false");
    expect(style.layers[1].minzoom).toBe(6);
    expect((style.layers[1] as any).paint["raster-opacity"]).toEqual(["interpolate", ["linear"], ["zoom"], 6, 0, 9, 1]);
  });
  it("有无 MapTiler 密钥都展示全球组合与 Esri，名称匹配实际提供方", () => {
    for (const key of [false, true]) {
      const options = basemapCatalog(key);
      expect(options.find(b => b.id === "satellite-global-hd")?.source).toContain("EOX");
      expect(options.find(b => b.id === "esri-satellite")?.name).toContain("World Imagery");
      expect(options.find(b => b.id === "carto-dark")?.name).toContain(key ? "MapTiler" : "CARTO");
      for (const b of options) expect(b.sourceUrl).toMatch(/^https:\/\//);
    }
  });
});
