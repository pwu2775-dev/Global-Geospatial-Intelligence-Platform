import { describe, expect, it } from "vitest";
import { cesiumImageryFor } from "./imagery";

describe("cesiumImageryFor", () => {
  it("carto 系列不再用 CARTO 栅格（只返回 API KEY REQUIRED 占位图），改用免密钥的 Esri 近似底图", () => {
    for (const id of ["carto-dark", "carto-positron", "carto-voyager"]) {
      expect(cesiumImageryFor(id).url).not.toContain("cartocdn");
      expect(cesiumImageryFor(id).url).toContain("{z}/{y}/{x}");   // Esri 是 z/y/x 顺序
    }
    expect(cesiumImageryFor("carto-dark").url).toContain("World_Dark_Gray_Base");
    expect(cesiumImageryFor("carto-positron").url).toContain("World_Light_Gray_Base");
    // Canvas 底图只到 z16，再深是占位图
    expect(cesiumImageryFor("carto-dark").maximumLevel).toBe(16);
  });

  it("卫星底图指向 Esri World_Imagery，最大级别 19", () => {
    for (const id of ["esri-satellite", "maptiler-satellite"]) {
      const s = cesiumImageryFor(id);
      expect(s.url).toBe("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}");
      expect(s.maximumLevel).toBe(19);
      expect(s.subdomains).toBeUndefined();
    }
  });

  it("OSM 标准底图", () => {
    expect(cesiumImageryFor("osm-standard").url).toBe("https://tile.openstreetmap.org/{z}/{x}/{y}.png");
  });

  it("未知 id 回退 carto-dark 并给出署名", () => {
    const s = cesiumImageryFor("no-such-basemap");
    expect(s.id).toBe("carto-dark");
    expect(s.url).toContain("World_Dark_Gray_Base");
    expect(s.attribution.length).toBeGreaterThan(0);
  });
});
