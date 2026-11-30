import { describe, expect, it } from "vitest";
import { DEFAULT_CESIUM_BASEMAP, cesiumImageryFor, nearImageryAlpha } from "./imagery";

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

  it("卫星底图：主底图 Sentinel-2 无云镶嵌（带 EOX 署名），近景渐入 Esri World_Imagery 到 19 级", () => {
    for (const id of ["esri-satellite", "maptiler-satellite"]) {
      const s = cesiumImageryFor(id);
      expect(s.url).toContain("tiles.maps.eox.at/wmts/1.0.0/s2cloudless-");
      expect(s.url).toContain("{z}/{y}/{x}");
      expect(s.attribution).toContain("EOX");
      expect(s.attribution).toContain("Copernicus");
      expect(s.subdomains).toBeUndefined();
      expect(s.overlays).toHaveLength(1);
      expect(s.overlays![0].url).toBe("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?blankTile=false");
      expect(s.overlays![0].maximumLevel).toBe(19);
      expect(s.overlays![0].fade).toEqual({fullHeight:150_000,hiddenHeight:400_000});
    }
  });
  it("三种卫星入口都将缺失瓦片作为 404，保留可用地区的 19 级细节", () => {
    for (const id of ["esri-satellite", "maptiler-satellite", "satellite-global-hd"]) {
      const overlay = cesiumImageryFor(id).overlays![0];
      expect(new URL(overlay.url).searchParams.get("blankTile")).toBe("false");
      expect(overlay.maximumLevel).toBe(19);
    }
  });
  it("非卫星底图没有叠加层", () => {
    expect(cesiumImageryFor("carto-dark").overlays).toBeUndefined();
  });

  it("每个底图都有两极分开的极冠颜色（北极海、南极冰盖），深色底图北极比南极暗", () => {
    for (const id of ["carto-dark", "carto-positron", "carto-voyager", "esri-satellite", "maptiler-satellite", "osm-standard", "unknown"]) {
      const p = cesiumImageryFor(id).poles;
      expect(p.north).toMatch(/^#[0-9a-f]{6}$/);
      expect(p.south).toMatch(/^#[0-9a-f]{6}$/);
      expect(p.north).not.toBe(p.south);
    }
    const d = cesiumImageryFor("carto-dark").poles;
    expect(parseInt(d.north.slice(1, 3), 16)).toBeLessThan(parseInt(d.south.slice(1, 3), 16));
  });

  it("深色与卫星底图在两极垫真实影像；深色底图去色并压暗（数值为浏览器实测调定）", () => {
    expect(cesiumImageryFor("esri-satellite").underlay).toEqual({ brightness: 1, contrast: 1, saturation: 1 });
    const u = cesiumImageryFor("carto-dark").underlay!;
    expect(u.saturation).toBe(0);
    expect(u.brightness).toBeLessThan(0.5);
    // 浅色系明暗相反，调色逼近不了，不配 underlay（用纯色极冠）
    expect(cesiumImageryFor("carto-positron").underlay).toBeUndefined();
  });

  it("地面大气只给自然色的卫星影像开：制图风格底图开了会整体泛白", () => {
    expect(cesiumImageryFor("esri-satellite").groundAtmosphere).toBe(true);
    expect(cesiumImageryFor("maptiler-satellite").groundAtmosphere).toBe(true);
    for (const id of ["carto-dark", "carto-positron", "carto-voyager", "osm-standard"]) {
      expect(cesiumImageryFor(id).groundAtmosphere ?? false).toBe(false);
    }
  });

  it("OSM 标准底图", () => {
    expect(cesiumImageryFor("osm-standard").url).toBe("https://tile.openstreetmap.org/{z}/{x}/{y}.png");
  });

  it("未知 id 回退到默认的卫星混合底图并给出署名", () => {
    const s = cesiumImageryFor("no-such-basemap");
    expect(s.id).toBe(DEFAULT_CESIUM_BASEMAP);
    expect(s.id).toBe("esri-satellite");
    expect(s.attribution.length).toBeGreaterThan(0);
  });
});

it("近景影像连续淡入，而不是地形层级切换时整块换色；远景隐藏避免全球预加载", () => {
  const fade = {fullHeight:150_000,hiddenHeight:400_000};
  expect(nearImageryAlpha(500_000,fade)).toBe(0);
  expect(nearImageryAlpha(100_000,fade)).toBe(1);
  const middle = nearImageryAlpha(250_000,fade);
  expect(middle).toBeGreaterThan(0);
  expect(middle).toBeLessThan(1);
  expect(Math.abs(nearImageryAlpha(250_001,fade)-middle)).toBeLessThan(0.0001);
  expect(nearImageryAlpha(NaN,fade)).toBe(0);
});
