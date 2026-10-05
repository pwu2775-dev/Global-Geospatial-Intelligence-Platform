import { describe, it, expect } from "vitest";
import { MERCATOR_EDGE_LAT, CAP_OVERLAP_DEG, polarCapFeatures, capColors, capInsertBefore, FALLBACK_ICE, FALLBACK_WATER } from "./polarCap";

const L = (id: string, type = "fill") => ({ id, type }) as any;

describe("capInsertBefore：极冠面插在哪个图层之前", () => {
  it("没有晕渲时：紧跟 Background 之后（最底层）", () => {
    const layers = [L("Background", "background"), L("Meadow"), L("Water"), L("roads", "line")];
    expect(capInsertBefore(layers, "cap")).toBe("Meadow");
  });

  it("有晕渲时：盖在晕渲之上、其余图层之下（晕渲在 DEM 边缘会画出一圈假的黑色陡崖阴影）", () => {
    const layers = [L("Background", "background"), L("Meadow"), L("hs", "hillshade"), L("roads", "line"), L("labels", "symbol")];
    expect(capInsertBefore(layers, "cap")).toBe("roads");
  });

  it("多个晕渲/分层设色图层时，取最上面的那个", () => {
    const layers = [L("Background", "background"), L("hs", "hillshade"), L("Meadow"), L("relief", "color-relief"), L("roads", "line")];
    expect(capInsertBefore(layers, "cap")).toBe("roads");
  });

  it("忽略极冠图层自己（重复调用结果稳定）", () => {
    const layers = [L("Background", "background"), L("Meadow"), L("cap"), L("hs", "hillshade"), L("roads", "line")];
    expect(capInsertBefore(layers, "cap")).toBe("roads");
    const bare = [L("Background", "background"), L("cap"), L("Meadow")];
    expect(capInsertBefore(bare, "cap")).toBe("Meadow");
  });

  it("晕渲已经是最后一个图层、或没有 Background 时的边界", () => {
    expect(capInsertBefore([L("Background", "background"), L("hs", "hillshade")], "cap")).toBeUndefined();
    expect(capInsertBefore([L("Meadow"), L("Water")], "cap")).toBe("Meadow");
    expect(capInsertBefore([], "cap")).toBeUndefined();
  });
});

const lats = (f: GeoJSON.Feature) => (f.geometry as GeoJSON.Polygon).coordinates[0].map((p) => p[1]);
const lons = (f: GeoJSON.Feature) => (f.geometry as GeoJSON.Polygon).coordinates[0].map((p) => p[0]);

describe("polarCapFeatures", () => {
  const fs = polarCapFeatures();
  const north = fs.find((f) => f.properties?.pole === "north")!;
  const south = fs.find((f) => f.properties?.pole === "south")!;

  it("南北各一个面，标了 pole 属性", () => {
    expect(fs).toHaveLength(2);
    expect(north).toBeTruthy();
    expect(south).toBeTruthy();
  });

  it("面一直延伸到极点，并略微越过 Web Mercator 边界（MapLibre 只会把碰到墨卡托边界的面延伸到极点）", () => {
    expect(Math.max(...lats(north))).toBe(90);
    expect(Math.min(...lats(north))).toBeLessThan(MERCATOR_EDGE_LAT);
    expect(Math.min(...lats(south))).toBe(-90);
    expect(Math.max(...lats(south))).toBeGreaterThan(-MERCATOR_EDGE_LAT);
  });

  it("越界量：足够盖住晕渲的假阴影（实测 0.03° 盖不住、0.08° 盖得住），又不会明显盖住真实数据（<0.25°≈27km）", () => {
    expect(CAP_OVERLAP_DEG).toBeGreaterThanOrEqual(0.08);
    expect(CAP_OVERLAP_DEG).toBeLessThan(0.25);
  });

  it("环向覆盖整圈经度，且多边形闭合", () => {
    for (const f of [north, south]) {
      expect(Math.min(...lons(f))).toBe(-180);
      expect(Math.max(...lons(f))).toBe(180);
      const ring = (f.geometry as GeoJSON.Polygon).coordinates[0];
      expect(ring[0]).toEqual(ring[ring.length - 1]);
    }
  });
});

describe("capColors", () => {
  it("取当前底图里 Glacier / Water 图层的纯色，让极冠和周围冰面/海面一致", () => {
    const c = capColors([
      { id: "Background", type: "background", paint: {} },
      { id: "Glacier", type: "fill", paint: { "fill-color": "hsl(204, 66%, 25%)" } },
      { id: "Water", type: "fill", paint: { "fill-color": "hsl(217, 36%, 14%)" } },
    ] as any);
    expect(c).toEqual({ south: "hsl(204, 66%, 25%)", north: "hsl(217, 36%, 14%)" });
  });

  it("底图里没有这些图层，或颜色是表达式（不是纯色）时，回退到固定色", () => {
    expect(capColors([] as any)).toEqual({ south: FALLBACK_ICE, north: FALLBACK_WATER });
    const c = capColors([
      { id: "Glacier", type: "fill", paint: { "fill-color": ["interpolate", ["linear"], ["zoom"], 0, "#fff", 10, "#000"] } },
      { id: "Water", type: "fill", paint: {} },
    ] as any);
    expect(c).toEqual({ south: FALLBACK_ICE, north: FALLBACK_WATER });
  });

  it("图层 id 大小写不敏感（不同底图写法不一）", () => {
    const c = capColors([{ id: "glacier", type: "fill", paint: { "fill-color": "#abcdef" } }] as any);
    expect(c.south).toBe("#abcdef");
  });
});
