import { describe, it, expect } from "vitest";
import {
  pressureToY, yToPressure, unskewedX, skewedX, unskewTemp,
  interpolateAtY, windBarbGeometry, kmhToKt,
  dryAdiabatTempAt, potentialTempC, dryAdiabatPoints, dryAdiabatThetaTicks,
} from "./skewT";

const geom = { plotWidth: 400, plotHeight: 500, tMin: -40, tMax: 40, pTop: 100, pBottom: 1050, skewPxPerPxY: 1 };

describe("pressureToY / yToPressure", () => {
  it("maps pBottom to plotHeight and pTop to 0", () => {
    expect(pressureToY(geom.pBottom, geom)).toBeCloseTo(geom.plotHeight, 5);
    expect(pressureToY(geom.pTop, geom)).toBeCloseTo(0, 5);
  });

  it("is monotonically decreasing y as pressure decreases", () => {
    const y1000 = pressureToY(1000, geom);
    const y500 = pressureToY(500, geom);
    const y200 = pressureToY(200, geom);
    expect(y1000).toBeGreaterThan(y500);
    expect(y500).toBeGreaterThan(y200);
  });

  it("yToPressure inverts pressureToY", () => {
    for (const p of [1013, 850, 500, 250, 100]) {
      const y = pressureToY(p, geom);
      expect(yToPressure(y, geom)).toBeCloseTo(p, 3);
    }
  });
});

describe("unskewedX / skewedX / unskewTemp", () => {
  it("maps tMin to x=0 and tMax to x=plotWidth", () => {
    expect(unskewedX(geom.tMin, geom)).toBeCloseTo(0, 5);
    expect(unskewedX(geom.tMax, geom)).toBeCloseTo(geom.plotWidth, 5);
  });

  it("at the bottom of the plot (y=plotHeight), skewedX equals unskewedX (no offset)", () => {
    const t = 10;
    expect(skewedX(t, geom.plotHeight, geom)).toBeCloseTo(unskewedX(t, geom), 5);
  });

  it("higher up (smaller y) shifts the isotherm to the right by skewPxPerPxY per px", () => {
    const t = 10;
    const xBottom = skewedX(t, geom.plotHeight, geom);
    const xMid = skewedX(t, geom.plotHeight / 2, geom);
    expect(xMid - xBottom).toBeCloseTo(geom.plotHeight / 2, 5);
  });

  it("unskewTemp inverts skewedX for any y", () => {
    for (const t of [-30, -10, 0, 15, 35]) {
      for (const y of [0, 100, 250, 500]) {
        const x = skewedX(t, y, geom);
        expect(unskewTemp(x, y, geom)).toBeCloseTo(t, 5);
      }
    }
  });
});

describe("interpolateAtY", () => {
  // 约定：levelsAsc/ys 按像素 y 升序传入——y 越小越靠图顶（高空/低气压），
  // 越大越靠图底（地面/高气压），与 pressureToY 的映射方向一致。
  const levels = [
    { pressure_hpa: 500, height_m: 5500, temp_c: -5, dewpoint_c: -15, wind_speed_kmh: 40, wind_dir_deg: 270 },
    { pressure_hpa: 850, height_m: 1500, temp_c: 18, dewpoint_c: 15, wind_speed_kmh: 20, wind_dir_deg: 10 },
    { pressure_hpa: 1000, height_m: 100, temp_c: 30, dewpoint_c: 25, wind_speed_kmh: 10, wind_dir_deg: 350 },
  ];
  const ys = [50, 300, 500];

  it("returns exact level values when y matches a level exactly", () => {
    const r = interpolateAtY(levels, ys, 300);
    expect(r?.temp_c).toBe(18);
    expect(r?.height_m).toBe(1500);
  });

  it("linearly interpolates between two bracketing levels", () => {
    const r = interpolateAtY(levels, ys, 400); // 介于 y=300(温18) 和 y=500(温30) 之间
    expect(r?.temp_c).toBeCloseTo(24, 5); // t=0.5 -> (18+30)/2
    expect(r?.height_m).toBeCloseTo(800, 5);
  });

  it("wind direction interpolation takes the shortest angular path across 0/360", () => {
    // 10° -> 350°：跨 0 点最短路径是 -20°，不是直接线性插成 180°
    const r = interpolateAtY(levels, ys, 400);
    expect(r?.wind_dir_deg).toBeCloseTo(0, 1); // (10+350)/2 走最短路径应为 0(=360)
  });

  it("clamps to the nearest level outside the data range (no extrapolation)", () => {
    const rTop = interpolateAtY(levels, ys, 0);
    expect(rTop?.temp_c).toBe(-5);
    const rBottom = interpolateAtY(levels, ys, 999);
    expect(rBottom?.temp_c).toBe(30);
  });

  it("returns null for mismatched array lengths or empty input", () => {
    expect(interpolateAtY([], [], 100)).toBeNull();
    expect(interpolateAtY(levels, [1, 2], 100)).toBeNull();
  });
});

describe("windBarbGeometry", () => {
  it("returns calm (no staff) for null or near-zero speed", () => {
    expect(windBarbGeometry(null)).toBeNull();
    expect(windBarbGeometry(3)?.calm).toBe(true); // ~1.6kt rounds to 0
  });

  it("10 kt (~18.5 km/h) produces exactly one full tick and no pennants", () => {
    const g = windBarbGeometry(18.52); // 10 kt
    expect(g?.calm).toBe(false);
    expect(g?.pennants.length).toBe(0);
    expect(g?.ticks.length).toBe(1);
  });

  it("55 kt (~101.9 km/h) produces one pennant + one full tick", () => {
    const g = windBarbGeometry(101.86); // 55 kt
    expect(g?.pennants.length).toBe(1);
    expect(g?.ticks.length).toBe(1);
  });

  it("staff always points due north in local coordinates (rotation applied by caller)", () => {
    const g = windBarbGeometry(37);
    expect(g?.staff).toEqual({ x1: 0, y1: 0, x2: 0, y2: expect.any(Number) });
    expect(g!.staff!.y2).toBeLessThan(0);
  });
});

describe("kmhToKt", () => {
  it("converts km/h to knots", () => {
    expect(kmhToKt(18.52)).toBe(10);
    expect(kmhToKt(null)).toBeNull();
  });
});

describe("dryAdiabatTempAt / potentialTempC", () => {
  it("at 1000hPa the adiabat temperature equals its potential temperature by definition", () => {
    expect(dryAdiabatTempAt(20, 1000)).toBeCloseTo(20, 6);
    expect(potentialTempC(20, 1000)).toBeCloseTo(20, 6);
  });

  it("potentialTempC and dryAdiabatTempAt are exact inverses of each other", () => {
    for (const [t, p] of [[30, 1013], [18, 850], [-5, 500], [-40, 250], [0, 700]] as const) {
      const theta = potentialTempC(t, p);
      expect(dryAdiabatTempAt(theta, p)).toBeCloseTo(t, 5);
    }
  });

  it("matches the known dry adiabatic lapse rate (~9.8°C/km ⇒ ~29°C from 700hPa to 1000hPa)", () => {
    // 0°C 在 700hPa（约 3000m）沿干绝热线下降到 1000hPa（近地面），应升温约 29°C
    const theta = potentialTempC(0, 700);
    const atSurface = dryAdiabatTempAt(theta, 1000);
    expect(atSurface).toBeGreaterThan(28);
    expect(atSurface).toBeLessThan(31);
  });

  it("higher potential temperature means warmer at every pressure (adiabats never cross)", () => {
    for (const p of [1000, 850, 700, 500, 300]) {
      expect(dryAdiabatTempAt(30, p)).toBeGreaterThan(dryAdiabatTempAt(20, p));
    }
  });
});

describe("dryAdiabatPoints", () => {
  it("produces plotHeight/samples + 1 points spanning y=0..plotHeight", () => {
    const s = dryAdiabatPoints(20, geom, 0, 10);
    const pts = s.trim().split(" ");
    expect(pts.length).toBe(11);
    const firstY = Number(pts[0].split(",")[1]);
    const lastY = Number(pts[pts.length - 1].split(",")[1]);
    expect(firstY).toBeCloseTo(0, 5);
    expect(lastY).toBeCloseTo(geom.plotHeight, 5);
  });

  it("respects topPad by shifting every y by the same offset", () => {
    const withoutPad = dryAdiabatPoints(20, geom, 0, 4);
    const withPad = dryAdiabatPoints(20, geom, 15, 4);
    const yWithout = withoutPad.split(" ").map((p) => Number(p.split(",")[1]));
    const yWith = withPad.split(" ").map((p) => Number(p.split(",")[1]));
    for (let i = 0; i < yWithout.length; i++) expect(yWith[i] - yWithout[i]).toBeCloseTo(15, 5);
  });

  it("leans left going up, unlike a straight (right-leaning) isotherm — matches the standard Skew-T convention", () => {
    // 干绝热过程本身随高度快速降温的效应远强于 skew 带来的右偏补偿，净效应是
    // 干绝热线相对等温线整体左倾（教科书 Skew-T 图上干绝热线比等温线"更竖直、往左靠"）。
    const pts = dryAdiabatPoints(0, geom, 0, 20).split(" ").map((p) => p.split(",").map(Number));
    const xBottom = pts[pts.length - 1][0];
    const xTop = pts[0][0];
    expect(xTop).toBeLessThan(xBottom);
  });
});

describe("dryAdiabatThetaTicks", () => {
  it("returns an evenly-spaced list covering the visible corners", () => {
    const ticks = dryAdiabatThetaTicks(geom, 10, 18);
    expect(ticks.length).toBeGreaterThan(1);
    expect(ticks.length).toBeLessThanOrEqual(19); // maxLines + 1（含两端）
    const step = ticks[1] - ticks[0];
    expect(step % 10).toBeCloseTo(0, 6); // 自动放大后的 step 仍是 10 的整数倍
    for (let i = 1; i < ticks.length; i++) expect(ticks[i] - ticks[i - 1]).toBeCloseTo(step, 6);
  });

  it("auto-widens the step instead of producing dozens of cramped lines when pTop reaches the stratosphere", () => {
    // 位温随气压走低指数级增长——图顶到 30hPa 时，固定 10°C 步长会算出几十条线
    // （这是真实浏览器里复现过的问题：72 条线糊成一片），必须被 maxLines 兜住。
    const stratoGeom = { ...geom, pTop: 30 };
    const ticksFixedStep = dryAdiabatThetaTicks(stratoGeom, 10, 10_000); // 不设上限时的对照组
    expect(ticksFixedStep.length).toBeGreaterThan(30); // 证实"不加保护确实会炸"

    const ticksCapped = dryAdiabatThetaTicks(stratoGeom, 10, 18);
    expect(ticksCapped.length).toBeLessThanOrEqual(19);
  });

  it("default maxLines=18 keeps the line count reasonable even for a stratosphere-reaching chart", () => {
    const stratoGeom = { ...geom, pTop: 30 };
    const ticks = dryAdiabatThetaTicks(stratoGeom);
    expect(ticks.length).toBeLessThanOrEqual(19);
  });
});
