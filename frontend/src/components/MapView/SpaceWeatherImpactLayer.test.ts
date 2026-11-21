import { describe, expect, it } from "vitest";
import { hfGrid, kpOverlay } from "./SpaceWeatherImpactLayer";
import { subsolarPoint } from "../../utils/terminatorBands";

describe("SpaceWeatherImpactLayer 网格", () => {
  it("X 级耀斑时只有日面一侧有吸收，最大值在日下点附近约 25×(X 倍数) 的对数值", () => {
    const ms = Date.UTC(2024, 4, 10, 6, 54);
    const g = hfGrid(3.9e-4, ms);
    expect(g.features.length).toBeGreaterThan(500);
    const sub = subsolarPoint(ms);
    const best = g.features.reduce((a, b) => ((b.properties!.f as number) > (a.properties!.f as number) ? b : a));
    const ring = (best.geometry as GeoJSON.Polygon).coordinates[0];
    expect(Math.abs(ring[0][1] - sub.lat)).toBeLessThan(6);
    expect(best.properties!.f).toBeGreaterThan(30);           // 10·log10(3.9e-4)+65 ≈ 30.9
    // 对跖点（夜侧）没有格子
    const anti = { lat: -sub.lat, lon: sub.lon > 0 ? sub.lon - 180 : sub.lon + 180 };
    expect(g.features.some((f) => {
      const [lon, lat] = (f.geometry as GeoJSON.Polygon).coordinates[0][0];
      return Math.abs(lat - anti.lat) < 3 && Math.abs(lon - anti.lon) < 3;
    })).toBe(false);
  });

  it("背景通量（B 级）几乎没有吸收", () => {
    expect(hfGrid(1e-7, Date.UTC(2024, 0, 1)).features).toHaveLength(0);
  });

  it("极光边界两条线；SEP 时加两个极盖", () => {
    expect(kpOverlay(8, false).features).toHaveLength(2);
    const f = kpOverlay(8, true).features;
    expect(f.filter((x) => x.properties!.kind === "pca")).toHaveLength(2);
  });
});


describe("等离子体层顶足点", () => {
  it("给出前 24 小时最大 Kp 时加两条足点线，Kp 越大越靠低纬", () => {
    const quiet = kpOverlay(2, false, 2).features.filter((f) => f.properties!.kind === "lpp");
    const storm = kpOverlay(8, false, 8.7).features.filter((f) => f.properties!.kind === "lpp");
    expect(quiet).toHaveLength(2);
    const maxLat = (fs: typeof quiet) => Math.max(...(fs[0].geometry as GeoJSON.LineString).coordinates.map((c) => c[1]));
    expect(maxLat(storm)).toBeLessThan(maxLat(quiet));
    expect(kpOverlay(8, false).features.some((f) => f.properties!.kind === "lpp")).toBe(false);
  });
});
