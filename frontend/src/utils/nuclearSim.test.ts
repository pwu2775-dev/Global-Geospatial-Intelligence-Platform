import { describe, expect, it } from "vitest";
import {
  EFFECT_COLOR, EFFECT_LABEL, EFFECT_ORDER,
  bearingToCompass, buildCloudWireframe, buildEffectLabels, buildExportFilename,
  falloutDoseRateAtHour, filterByEffects, formatDistance, formatPeople, formatYield,
} from "./nuclearSim";

describe("falloutDoseRateAtHour", () => {
  it("returns the reference dose rate unchanged at H+1 (the model's reference time)", () => {
    expect(falloutDoseRateAtHour(1000, 1)).toBeCloseTo(1000, 6);
  });

  it("decays monotonically as time since burst increases", () => {
    const h2 = falloutDoseRateAtHour(1000, 2);
    const h6 = falloutDoseRateAtHour(1000, 6);
    const h24 = falloutDoseRateAtHour(1000, 24);
    expect(h2).toBeLessThan(1000);
    expect(h6).toBeLessThan(h2);
    expect(h24).toBeLessThan(h6);
  });

  it("follows the Way-Wigner t^-1.2 decay rule", () => {
    // 7:10 法则的经验验证：约 7 倍时间后剂量率降到十分之一
    const at1h = falloutDoseRateAtHour(1000, 1);
    const at7h = falloutDoseRateAtHour(1000, 7);
    expect(at7h / at1h).toBeCloseTo(Math.pow(7, -1.2), 4);
  });

  it("clamps to a minimum time so the rate never diverges near t=0", () => {
    expect(Number.isFinite(falloutDoseRateAtHour(1000, 0))).toBe(true);
    expect(falloutDoseRateAtHour(1000, 0)).toBeGreaterThan(0);
  });
});

describe("formatYield", () => {
  it("在千吨级用 kt", () => {
    expect(formatYield(15)).toBe("15 kt");
    expect(formatYield(475)).toBe("475 kt");
  });

  it("达到兆吨级自动切换到 Mt", () => {
    expect(formatYield(1000)).toBe("1.0 Mt");
    expect(formatYield(1200)).toBe("1.2 Mt");
    expect(formatYield(50000)).toBe("50 Mt");
  });

  it("亚千吨级保留小数，不能显示成 0", () => {
    expect(formatYield(0.3)).toBe("0.30 kt");
  });

  it("非法输入返回占位符而不是 NaN", () => {
    expect(formatYield(0)).toBe("—");
    expect(formatYield(Number.NaN)).toBe("—");
    expect(formatYield(-5)).toBe("—");
  });
});

describe("formatPeople", () => {
  it("万以下用千分位", () => {
    expect(formatPeople(842)).toBe("842");
    expect(formatPeople(9999)).toBe("9,999");
  });

  it("万级与亿级按中文习惯换算", () => {
    expect(formatPeople(12300)).toBe("1.2 万");
    expect(formatPeople(2_400_000)).toBe("240 万");
    expect(formatPeople(150_000_000)).toBe("1.50 亿");
  });

  it("非法输入返回占位符", () => {
    expect(formatPeople(Number.NaN)).toBe("—");
    expect(formatPeople(-1)).toBe("—");
  });
});

describe("formatDistance", () => {
  it("不足 1 km 用米，避免出现无分辨力的小数", () => {
    expect(formatDistance(0.017)).toBe("17 m");
    expect(formatDistance(0.5)).toBe("500 m");
  });

  it("公里级按量级决定小数位", () => {
    expect(formatDistance(2.345)).toBe("2.35 km");
    expect(formatDistance(23.47)).toBe("23.5 km");
  });

  it("非法输入返回占位符", () => {
    expect(formatDistance(Number.NaN)).toBe("—");
  });
});

describe("bearingToCompass", () => {
  it("映射到八方位", () => {
    expect(bearingToCompass(0)).toBe("北");
    expect(bearingToCompass(90)).toBe("东");
    expect(bearingToCompass(135)).toBe("东南");
    expect(bearingToCompass(315)).toBe("西北");
  });

  it("357° 应回绕到北而不是西北", () => {
    expect(bearingToCompass(357)).toBe("北");
  });

  it("负角度与超过 360° 都要正常归一化", () => {
    expect(bearingToCompass(-90)).toBe("西");
    expect(bearingToCompass(450)).toBe("东");
  });
});

describe("filterByEffects", () => {
  const fc: GeoJSON.FeatureCollection = {
    type: "FeatureCollection",
    features: [
      { type: "Feature", properties: { effect: "fallout" }, geometry: { type: "Point", coordinates: [0, 0] } },
      { type: "Feature", properties: { effect: "overpressure", radius_km: 9 }, geometry: { type: "Point", coordinates: [0, 0] } },
      { type: "Feature", properties: { effect: "overpressure", radius_km: 3 }, geometry: { type: "Point", coordinates: [0, 0] } },
      { type: "Feature", properties: { effect: "ground-zero" }, geometry: { type: "Point", coordinates: [0, 0] } },
    ],
  };

  it("只保留勾选的效应大类", () => {
    const out = filterByEffects(fc, new Set(["overpressure"]));
    expect(out.features).toHaveLength(3); // 2 个超压 + 恒显的爆心
    expect(out.features.some((f) => (f.properties as any).effect === "fallout")).toBe(false);
  });

  it("爆心标记恒显，不受勾选影响", () => {
    const out = filterByEffects(fc, new Set());
    expect(out.features).toHaveLength(1);
    expect((out.features[0].properties as any).effect).toBe("ground-zero");
  });

  it("保持原有要素顺序——外圈在前，内圈才能盖在上面", () => {
    const out = filterByEffects(fc, new Set(["overpressure"]));
    const radii = out.features
      .filter((f) => (f.properties as any).effect === "overpressure")
      .map((f) => (f.properties as any).radius_km);
    expect(radii).toEqual([9, 3]);
  });

  it("空输入返回空要素集合而不是抛错", () => {
    expect(filterByEffects(null, new Set(["fallout"]))).toEqual({ type: "FeatureCollection", features: [] });
    expect(filterByEffects(undefined, new Set(["fallout"])).features).toEqual([]);
  });

  it("忽略缺少 effect 属性的要素", () => {
    const broken: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: [{ type: "Feature", properties: null, geometry: { type: "Point", coordinates: [0, 0] } }],
    };
    expect(filterByEffects(broken, new Set(["fallout"])).features).toEqual([]);
  });
});

describe("范围文字标签", () => {
  const circle = (effect: string, props: Record<string, unknown>): GeoJSON.Feature => ({
    type: "Feature",
    properties: { effect, ...props },
    geometry: {
      type: "Polygon",
      coordinates: [[
        [116.4, 40.0], [116.47, 39.97], [116.5, 39.9], [116.47, 39.83],
        [116.4, 39.8], [116.33, 39.83], [116.3, 39.9], [116.33, 39.97],
        [116.4, 40.0],
      ]],
    },
  });

  const fc: GeoJSON.FeatureCollection = {
    type: "FeatureCollection",
    features: [
      circle("overpressure", { psi: 20, radius_km: 1.87 }),
      circle("overpressure", { psi: 10, radius_km: 2.75 }),
      circle("overpressure", { psi: 5, radius_km: 4.69 }),
      circle("overpressure", { psi: 3, radius_km: 7.23 }),
      circle("overpressure", { psi: 1, radius_km: 12.4 }),
      circle("thermal", { degree: 3, radius_km: 5.92 }),
      circle("thermal", { degree: 2, radius_km: 7.49 }),
      circle("thermal", { degree: 1, radius_km: 9.66 }),
      circle("radiation", { rem: 500, radius_km: 2.29 }),
      circle("radiation", { rem: 100, radius_km: 2.8 }),
      circle("fireball", { radius_km: 0.565 }),
      { type: "Feature", properties: { effect: "ground-zero" }, geometry: { type: "Point", coordinates: [116.4, 39.9] } },
    ],
  };

  it("按 B 方案区分关键与次级标签", () => {
    const out = buildEffectLabels(fc);
    const by = Object.fromEntries(out.features.map((f) => [(f.properties as any).label, f.properties]));
    expect(by["20 psi · 1.87 km · 全毁"].priority).toBeGreaterThan(by["10 psi · 2.75 km"].priority);
    expect(by["20 psi · 1.87 km · 全毁"].min_zoom).toBe(7);
    expect(by["10 psi · 2.75 km"].min_zoom).toBe(10);
    expect(by["三度烧伤 · 5.92 km"].min_zoom).toBe(7);
    expect(by["二度烧伤 · 7.49 km"].min_zoom).toBe(10);
    expect(by["500 rem · 2.29 km"].min_zoom).toBe(7);
    expect(by["100 rem · 2.80 km"].min_zoom).toBe(10);
    expect(by["火球 · 565 m"].min_zoom).toBe(11);
  });

  it("圆形效应标签锚在边界东北象限且坐标有限", () => {
    const out = buildEffectLabels(fc);
    for (const f of out.features) {
      const [lon, lat] = (f.geometry as GeoJSON.Point).coordinates;
      expect(Number.isFinite(lon)).toBe(true);
      expect(Number.isFinite(lat)).toBe(true);
      expect(lon).toBeGreaterThanOrEqual(-180);
      expect(lon).toBeLessThanOrEqual(180);
    }
    const op = out.features.find((f) => (f.properties as any).psi === 20)!;
    const [lon, lat] = (op.geometry as GeoJSON.Point).coordinates;
    expect(lon).toBeGreaterThan(116.4);
    expect(lat).toBeGreaterThan(39.9);
  });

  it("沉降标签使用顺风末段，不堆在爆心", () => {
    const fallout: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: [{
        type: "Feature",
        properties: { effect: "fallout", dose_rate: 100, length_km: 24 },
        geometry: { type: "Polygon", coordinates: [[[0, 0], [0.8, 0.15], [1, 0], [0.8, -0.15], [0, 0]]] },
      }],
    };
    const f = buildEffectLabels(fallout).features[0];
    expect((f.properties as any).label).toBe("100 rad/h · 顺风 24.0 km");
    expect(((f.geometry as GeoJSON.Point).coordinates)[0]).toBeGreaterThan(0.7);
    expect((f.properties as any).min_zoom).toBe(7);
  });

  it("跨 180° 经线仍产生合法锚点", () => {
    const crossing: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: [{
        type: "Feature", properties: { effect: "overpressure", psi: 5, radius_km: 4 },
        geometry: { type: "Polygon", coordinates: [[[179.9, 10], [-179.95, 10.1], [-179.9, 10], [179.95, 9.9], [179.9, 10]]] },
      }],
    };
    const [lon, lat] = (buildEffectLabels(crossing).features[0].geometry as GeoJSON.Point).coordinates;
    expect(Number.isFinite(lon) && Number.isFinite(lat)).toBe(true);
    expect(lon).toBeGreaterThanOrEqual(-180);
    expect(lon).toBeLessThanOrEqual(180);
  });

  it("空输入与开关关闭返回空集合", () => {
    expect(buildEffectLabels(null).features).toEqual([]);
    expect(buildEffectLabels(fc, false).features).toEqual([]);
  });
});

describe("三维爆云线框几何", () => {
  const cloud = { cloud_base_m: 10_500, cloud_top_m: 18_500, cap_radius_m: 5_200, stem_radius_m: 1_150 };

  it("包含菌柄中心/双侧、云冠圆环和高度刻度", () => {
    const w = buildCloudWireframe(39.9, 116.4, 47, cloud, 24);
    expect(w.segments.some((s) => s.kind === "stem-center")).toBe(true);
    expect(w.segments.filter((s) => s.kind === "stem-side")).toHaveLength(2);
    expect(w.segments.filter((s) => s.kind === "cap-ring").length).toBeGreaterThanOrEqual(48);
    expect(w.segments.filter((s) => s.kind === "height-tick")).toHaveLength(2);
  });

  it("海拔以爆心地面高程为基准", () => {
    const w = buildCloudWireframe(39.9, 116.4, 47, cloud, 24);
    const all = w.segments.flatMap((s) => [s.from, s.to]);
    expect(Math.min(...all.map((p) => p[2]))).toBe(47);
    expect(Math.max(...all.map((p) => p[2]))).toBe(18_547);
    expect(w.topPoint?.[0]).toBeCloseTo(116.4, 10);
    expect(w.topPoint?.[1]).toBeCloseTo(39.9, 10);
    expect(w.topPoint?.[2]).toBe(18_547);
  });

  it("所有顶点有限且经纬合法", () => {
    const w = buildCloudWireframe(0, 179.99, 0, cloud, 16);
    for (const p of w.segments.flatMap((s) => [s.from, s.to])) {
      expect(p.every(Number.isFinite)).toBe(true);
      expect(p[0]).toBeGreaterThanOrEqual(-180);
      expect(p[0]).toBeLessThanOrEqual(180);
      expect(p[1]).toBeGreaterThanOrEqual(-90);
      expect(p[1]).toBeLessThanOrEqual(90);
    }
  });

  it("缺失或非法尺寸返回空几何", () => {
    expect(buildCloudWireframe(0, 0, 0, null).segments).toEqual([]);
    expect(buildCloudWireframe(0, 0, 0, { ...cloud, cloud_top_m: Number.NaN }).segments).toEqual([]);
  });
});

describe("buildExportFilename", () => {
  it("包含坐标/当量/起爆方式且是合法的 Windows 文件名（不含冒号等非法字符）", () => {
    const name = buildExportFilename(39.9042, 116.4074, 300, "air", "2026-09-04T09:30:00.000Z");
    expect(name).toBe("核打击推演_39.9042N_116.4074E_300kt_air_20260904-093000.json");
    expect(name).not.toMatch(/[:*?"<>|]/);
  });

  it("负经纬度用 S/W 而不是负号（负号在文件名里容易和分隔符混淆）", () => {
    const name = buildExportFilename(-33.87, -70.65, 15, "surface", "2026-01-01T00:00:00.000Z");
    expect(name).toContain("33.8700S");
    expect(name).toContain("70.6500W");
  });

  it("兆吨级当量用 Mt 而不是巨大的 kt 数字", () => {
    const name = buildExportFilename(0, 0, 50000, "surface", "2026-01-01T00:00:00.000Z");
    expect(name).toContain("50Mt");
  });
});

describe("效应元数据完整性", () => {
  it("每个可切换效应都有中文名与配色", () => {
    for (const kind of EFFECT_ORDER) {
      expect(EFFECT_LABEL[kind]).toBeTruthy();
      expect(EFFECT_COLOR[kind]).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it("爆心虽不可切换，也必须有名称与配色供图例使用", () => {
    expect(EFFECT_LABEL["ground-zero"]).toBeTruthy();
    expect(EFFECT_COLOR["ground-zero"]).toMatch(/^#[0-9a-f]{6}$/i);
  });
});
