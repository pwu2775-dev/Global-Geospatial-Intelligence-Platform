import { describe, it, expect } from "vitest";
import {
  EARTH_CIRCUMFERENCE_M,
  CESIUM_DEFAULT_FOV_DEG,
  MAPLIBRE_MAX_PITCH,
  MAPLIBRE_MIN_ZOOM,
  MAPLIBRE_MAX_ZOOM,
  MAPLIBRE_MAX_LAT,
  metersPerPixel,
  cesiumFovy,
  maplibreToCesium,
  cesiumToMaplibre,
  cesiumViewport,
  type MapLibreView,
  type Viewport,
} from "./cameraState";

const RAD2DEG = 180 / Math.PI;
const VP: Viewport = { width: 1280, height: 800 };

/** 断言一个视角对象的所有字段都是有限数（无 NaN / Infinity）。 */
function expectAllFinite(obj: object): void {
  for (const [k, v] of Object.entries(obj)) {
    expect(Number.isFinite(v), `${k} 应为有限数，实际 ${v}`).toBe(true);
  }
}

describe("cameraState 常量", () => {
  it("导出的常量与约定一致", () => {
    expect(EARTH_CIRCUMFERENCE_M).toBe(40075016.686);
    expect(CESIUM_DEFAULT_FOV_DEG).toBe(60);
    expect(MAPLIBRE_MAX_PITCH).toBe(85);
    expect(MAPLIBRE_MIN_ZOOM).toBe(0);
    expect(MAPLIBRE_MAX_ZOOM).toBe(22);
    expect(MAPLIBRE_MAX_LAT).toBe(85.051129);
  });
});

describe("metersPerPixel", () => {
  it("赤道 zoom 0 约 78271.517 m/px", () => {
    expect(metersPerPixel(0, 0)).toBeCloseTo(78271.517, 2);
  });

  it("纬度 60° 时是赤道的一半（cos 60° = 0.5）", () => {
    expect(metersPerPixel(60, 0)).toBeCloseTo(metersPerPixel(0, 0) / 2, 2);
    expect(metersPerPixel(60, 0)).toBeCloseTo(39135.7585, 2);
  });
});

describe("cesiumFovy", () => {
  it("正方形视口 fovy = 60°", () => {
    expect(cesiumFovy({ width: 1000, height: 1000 }) * RAD2DEG).toBeCloseTo(60, 10);
  });

  it("宽屏（2000×1000）fov 作用在宽边，fovy = 2*atan(tan30°/2)", () => {
    expect(cesiumFovy({ width: 2000, height: 1000 })).toBeCloseTo(
      2 * Math.atan(Math.tan(Math.PI / 6) / 2),
      12,
    );
  });

  it("竖屏（500×1000）fov 作用在高边，fovy = 60°", () => {
    expect(cesiumFovy({ width: 500, height: 1000 }) * RAD2DEG).toBeCloseTo(60, 10);
  });

  it("可传自定义 fov（度），返回弧度", () => {
    expect(cesiumFovy({ width: 1000, height: 1000 }, 90) * RAD2DEG).toBeCloseTo(90, 10);
  });
});

describe("maplibreToCesium", () => {
  it("pitch 0 → Cesium pitch = -π/2（正俯视）", () => {
    const c = maplibreToCesium({ lon: 0, lat: 0, zoom: 5, bearing: 0, pitch: 0 }, VP);
    expect(c.pitch).toBeCloseTo(-Math.PI / 2, 12);
  });

  it("pitch 超过 85 被夹到 85", () => {
    const c = maplibreToCesium({ lon: 0, lat: 0, zoom: 5, bearing: 0, pitch: 95 }, VP);
    expect(c.pitch).toBeCloseTo(((85 - 90) * Math.PI) / 180, 12);
    expect(cesiumToMaplibre(c, VP).pitch).toBeCloseTo(85, 6);
  });

  it("zoom 加 1 级 → range 减半", () => {
    const base: MapLibreView = { lon: 10, lat: 45, zoom: 8, bearing: 0, pitch: 60 };
    const a = maplibreToCesium(base, VP);
    const b = maplibreToCesium({ ...base, zoom: base.zoom + 1 }, VP);
    expect(b.range).toBeCloseTo(a.range / 2, 6);
  });

  it("经度 190 归一化到 -170", () => {
    const c = maplibreToCesium({ lon: 190, lat: 0, zoom: 4, bearing: 0, pitch: 0 }, VP);
    expect(c.lon).toBeCloseTo(-170, 9);
  });

  it("bearing 负数的 heading 归一化到 [0, 2π)", () => {
    const c = maplibreToCesium({ lon: 0, lat: 0, zoom: 4, bearing: -90, pitch: 0 }, VP);
    expect(c.heading).toBeGreaterThanOrEqual(0);
    expect(c.heading).toBeLessThan(2 * Math.PI);
    expect(c.heading).toBeCloseTo((1.5 * Math.PI), 12);
  });

  it("纬度 90 输入不产生 NaN，且纬度被夹到 ±90", () => {
    const c = maplibreToCesium({ lon: 0, lat: 90, zoom: 4, bearing: 10, pitch: 20 }, VP);
    expectAllFinite(c);
    expect(c.lat).toBe(90);
    expectAllFinite(cesiumToMaplibre(c, VP));
  });

  it("视口高度 0 不产生 NaN", () => {
    const vp0: Viewport = { width: 800, height: 0 };
    const c = maplibreToCesium({ lon: 116.4, lat: 39.9, zoom: 10, bearing: 30, pitch: 45 }, vp0);
    expectAllFinite(c);
    expectAllFinite(cesiumToMaplibre(c, vp0));
  });

  it("fovDeg 影响 range：视场角越大 range 越小", () => {
    const v: MapLibreView = { lon: 0, lat: 0, zoom: 6, bearing: 0, pitch: 45 };
    const narrow = maplibreToCesium(v, VP, 45).range;
    const wide = maplibreToCesium(v, VP, 90).range;
    expect(wide).toBeLessThan(narrow);
  });
});

describe("cesiumToMaplibre", () => {
  it("三维状态栏保留真实极区纬度，切回二维才夹到墨卡托上限", () => {
    for (const lat of [89, -89]) {
      const v = { lon: 120, lat, range: 8e6, heading: 0, pitch: -Math.PI / 2 };
      expect(cesiumViewport(v, VP).latitude).toBe(lat);
      expect(Math.abs(cesiumToMaplibre(v, VP).lat)).toBe(MAPLIBRE_MAX_LAT);
    }
  });
  it("range = 0 时 zoom = 22", () => {
    const m = cesiumToMaplibre({ lon: 0, lat: 0, range: 0, heading: 0, pitch: -Math.PI / 2 }, VP);
    expect(m.zoom).toBe(MAPLIBRE_MAX_ZOOM);
  });

  it("range 非有限数时 zoom = 22，且不产生 NaN", () => {
    const m = cesiumToMaplibre({ lon: 10, lat: 20, range: Infinity, heading: 1, pitch: -1 }, VP);
    expect(m.zoom).toBe(MAPLIBRE_MAX_ZOOM);
    expectAllFinite(m);
  });

  it("纬度超过墨卡托上限被夹到 ±85.051129", () => {
    const m = cesiumToMaplibre({ lon: 0, lat: 89, range: 1e6, heading: 0, pitch: -Math.PI / 2 }, VP);
    expect(m.lat).toBeCloseTo(MAPLIBRE_MAX_LAT, 9);
  });

  it("heading 240° → bearing -120；pitch -5° → 85", () => {
    const m = cesiumToMaplibre(
      { lon: 0, lat: 0, range: 1e5, heading: (240 * Math.PI) / 180, pitch: (-5 * Math.PI) / 180 },
      VP,
    );
    expect(m.bearing).toBeCloseTo(-120, 9);
    expect(m.pitch).toBeCloseTo(85, 9);
  });
});

describe("往返换算", () => {
  const cases: MapLibreView[] = [
    { lon: 116.4, lat: 39.9, zoom: 10, bearing: 30, pitch: 45 },
    { lon: -170, lat: -60, zoom: 3, bearing: -120, pitch: 0 },
    { lon: 179.9, lat: 0, zoom: 18, bearing: 180, pitch: 85 },
  ];

  it("cesiumToMaplibre(maplibreToCesium(v)) 每个字段误差 < 1e-6", () => {
    for (const v of cases) {
      const back = cesiumToMaplibre(maplibreToCesium(v, VP), VP);
      expect(back.lon).toBeCloseTo(v.lon, 6);
      expect(back.lat).toBeCloseTo(v.lat, 6);
      expect(back.zoom).toBeCloseTo(v.zoom, 6);
      expect(back.bearing).toBeCloseTo(v.bearing, 6);
      expect(back.pitch).toBeCloseTo(v.pitch, 6);
    }
  });

  it("竖屏视口下往返同样成立", () => {
    const portrait: Viewport = { width: 500, height: 1000 };
    for (const v of cases) {
      const back = cesiumToMaplibre(maplibreToCesium(v, portrait), portrait);
      expect(back.zoom).toBeCloseTo(v.zoom, 6);
      expect(back.bearing).toBeCloseTo(v.bearing, 6);
      expect(back.pitch).toBeCloseTo(v.pitch, 6);
    }
  });
});
