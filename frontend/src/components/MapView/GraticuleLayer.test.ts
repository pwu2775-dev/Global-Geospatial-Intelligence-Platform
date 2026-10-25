import { describe, expect, it } from "vitest";
import maplibregl from "maplibre-gl";
import {
  buildGeo, buildMGRS, densityBucket, fmtDegDec, fmtDegDM, fmtDegDMS, geoStep,
  padBounds, resolveGeoStep, resolveMGRSGridM,
} from "./GraticuleLayer";
import { DEFAULT_GRID_STYLES, useMapStore } from "../../store/mapStore";

describe("padBounds", () => {
  it("按视野宽高各外扩 60%（默认 factor）", () => {
    const b = new maplibregl.LngLatBounds([110, 20], [114, 24]); // 宽 4°，高 4°
    const padded = padBounds(b);
    expect(padded.getWest()).toBeCloseTo(110 - 4 * 0.6, 5);
    expect(padded.getEast()).toBeCloseTo(114 + 4 * 0.6, 5);
    expect(padded.getSouth()).toBeCloseTo(20 - 4 * 0.6, 5);
    expect(padded.getNorth()).toBeCloseTo(24 + 4 * 0.6, 5);
  });

  it("南北纬度扩展后夹在 ±90 以内，不产生非法纬度", () => {
    const b = new maplibregl.LngLatBounds([-10, 70], [10, 89]); // 高 19°，外扩后北界会超过 90
    const padded = padBounds(b);
    expect(padded.getNorth()).toBe(90);
    expect(padded.getNorth()).toBeLessThanOrEqual(90);
  });

  it("外扩后的区域完整包含原始视野（这是跳过重建判断的前提）", () => {
    const b = new maplibregl.LngLatBounds([30, -5], [40, 5]);
    const padded = padBounds(b, 0.3);
    expect(padded.getWest()).toBeLessThanOrEqual(b.getWest());
    expect(padded.getEast()).toBeGreaterThanOrEqual(b.getEast());
    expect(padded.getSouth()).toBeLessThanOrEqual(b.getSouth());
    expect(padded.getNorth()).toBeGreaterThanOrEqual(b.getNorth());
  });
});

describe("densityBucket", () => {
  it("grid-geo 的分档就是 geoStep 本身，缩放跨越网格间距阈值时分档必须变化", () => {
    expect(densityBucket("grid-geo", 2)).toBe(geoStep(2));
    expect(densityBucket("grid-geo", 6.9)).toBe(geoStep(6.9));
    expect(densityBucket("grid-geo", 6.9)).not.toBe(densityBucket("grid-geo", 7.1));
  });

  it("grid-mgrs 在 zoom<7 时不显示（哨兵值 -1），7/9/12 三个阈值对应 buildMGRS 的 gridM 档位", () => {
    expect(densityBucket("grid-mgrs", 6.9)).toBe(-1);
    expect(densityBucket("grid-mgrs", 7)).toBe(100000);
    expect(densityBucket("grid-mgrs", 8.9)).toBe(100000);
    expect(densityBucket("grid-mgrs", 9)).toBe(10000);
    expect(densityBucket("grid-mgrs", 11.9)).toBe(10000);
    expect(densityBucket("grid-mgrs", 12)).toBe(1000);
  });

  it("grid-utm（GZD）分档恒定，不随缩放变化", () => {
    expect(densityBucket("grid-utm", 2)).toBe(densityBucket("grid-utm", 15));
  });
});

// ── 网格自定义（间距/级别/标注格式/样式配置） ─────────────────────────────────

const bbox = (w: number, s: number, e: number, n: number) =>
  new maplibregl.LngLatBounds([w, s], [e, n]);

describe("网格标注格式", () => {
  it("度分：整数度省略分，非整显示两位分，59.9′ 向上进位", () => {
    expect(fmtDegDM(5, true)).toBe("5°N");
    expect(fmtDegDM(5.5, true)).toBe("5°30′N");
    expect(fmtDegDM(-0.5, false)).toBe("0°30′W");
    expect(fmtDegDM(5 + 59.9 / 60, true)).toBe("6°N");
  });
  it("十进制：位数随间距量级（≥1°无小数，0.5°一位，0.05°两位）", () => {
    expect(fmtDegDec(5.5, true, 1)).toBe("6°N");
    expect(fmtDegDec(5.25, false, 0.5)).toBe("5.3°E");
    expect(fmtDegDec(-0.05, true, 0.05)).toBe("0.05°S");
    expect(fmtDegDec(103.876, false, 0.05)).toBe("103.88°E");
  });
  it("度分秒：59.6″ 向分进位，59.6′ 向度进位", () => {
    expect(fmtDegDMS(5.5, true)).toBe("5°30′00″N");
    expect(fmtDegDMS(5 + 59 / 60 + 59.6 / 3600, true)).toBe("6°00′00″N");
  });
});

describe("间距与级别解析", () => {
  it("auto 走缩放分档；手动数字钳制在 0.01–60", () => {
    expect(resolveGeoStep("auto", 2)).toBe(30);
    expect(resolveGeoStep("auto", 15)).toBe(0.05);
    expect(resolveGeoStep(2, 2)).toBe(2);
    expect(resolveGeoStep(0.001, 5)).toBe(0.01);
    expect(resolveGeoStep(90, 5)).toBe(60);
  });
  it("MGRS 级别：auto 随缩放三档，手动固定（低缩放也可强制细级）", () => {
    expect(resolveMGRSGridM("auto", 8)).toBe(100000);
    expect(resolveMGRSGridM("auto", 10)).toBe(10000);
    expect(resolveMGRSGridM("auto", 13)).toBe(1000);
    expect(resolveMGRSGridM(10000, 8)).toBe(10000);
  });
});

describe("构建函数吃配置", () => {
  it("经纬网：固定间距加密网格；标注格式切到十进制", () => {
    const b = bbox(-1, -1, 1, 1);
    const auto = buildGeo(b, 5, { ...DEFAULT_GRID_STYLES.geo });
    const fixed = buildGeo(b, 5, { ...DEFAULT_GRID_STYLES.geo, geoSpacing: 0.5 });
    expect(auto.features.length).toBeLessThan(fixed.features.length);
    const dec = buildGeo(b, 5, { ...DEFAULT_GRID_STYLES.geo, geoLabelFormat: "dec" });
    const lbl = (dec.features[0].properties as { t?: string }).t;
    expect(lbl).toMatch(/^[-\d.]+°[NSEW]$/);
  });
  it("MGRS：固定 1km 级别在 z8 产出比 auto（100km）更密的网格", () => {
    const b = bbox(7.9, 51.9, 8.1, 52.1);
    const auto = buildMGRS(b, 8);
    const fine = buildMGRS(b, 8, { ...DEFAULT_GRID_STYLES.mgrs, mgrsLevel: 1000 });
    expect(fine.features.length).toBeGreaterThan(auto.features.length);
  });
});

describe("densityBucket 与手动配置联动", () => {
  it("手动间距/级别参与分档，改配置必然触发重建", () => {
    const styles = { ...DEFAULT_GRID_STYLES, geo: { ...DEFAULT_GRID_STYLES.geo, geoSpacing: 1 } };
    expect(densityBucket("grid-geo", 15, styles)).toBe(1);
    expect(densityBucket("grid-geo", 15)).toBe(0.05);
    const m = { ...DEFAULT_GRID_STYLES, mgrs: { ...DEFAULT_GRID_STYLES.mgrs, mgrsLevel: 10000 as const } };
    expect(densityBucket("grid-mgrs", 13, m)).toBe(10000);
    expect(densityBucket("grid-mgrs", 13)).toBe(1000);
  });
});

describe("mapStore 网格配置", () => {
  it("patch 深度合并到对应网格且不动其余；reset 全量还原", () => {
    const st = useMapStore.getState();
    st.setGridStyle("geo", { lineColor: "#ff0000", geoSpacing: 0.25 });
    const g = useMapStore.getState().gridStyles.geo;
    expect(g.lineColor).toBe("#ff0000");
    expect(g.geoSpacing).toBe(0.25);
    expect(g.lineWidth).toBe(DEFAULT_GRID_STYLES.geo.lineWidth);
    expect(useMapStore.getState().gridStyles.utm).toEqual(DEFAULT_GRID_STYLES.utm);
    useMapStore.getState().resetGridStyles();
    expect(useMapStore.getState().gridStyles).toEqual(DEFAULT_GRID_STYLES);
  });
});
