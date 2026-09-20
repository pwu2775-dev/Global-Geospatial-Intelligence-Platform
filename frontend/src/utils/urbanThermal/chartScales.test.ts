import { describe, expect, it } from "vitest";
import {
  daylightSpans, divergingColor, divergingMix, finiteExtent, formatHour, formatNumber,
  formatSigned, formatTemp, linearScale, niceTicks, sequentialColor,
} from "./chartScales";

describe("linearScale", () => {
  it("maps domain to range and inverts", () => {
    const s = linearScale([0, 10], [100, 200]);
    expect(s(0)).toBe(100);
    expect(s(5)).toBe(150);
    expect(s.invert(200)).toBe(10);
  });
  it("supports inverted range (SVG y axis)", () => {
    const s = linearScale([0, 1], [50, 0]);
    expect(s(0.25)).toBeCloseTo(37.5);
  });
  it("degenerate domain maps to range midpoint", () => {
    expect(linearScale([3, 3], [0, 10])(3)).toBe(5);
  });
});

describe("niceTicks", () => {
  it("produces 1/2/5 steps covering the extent", () => {
    const { ticks, niceMin, niceMax } = niceTicks(21.3, 33.8, 5);
    expect(niceMin).toBeLessThanOrEqual(21.3);
    expect(niceMax).toBeGreaterThanOrEqual(33.8);
    expect(ticks[0]).toBe(niceMin);
    expect(ticks[ticks.length - 1]).toBe(niceMax);
    const step = ticks[1] - ticks[0];
    expect([1, 2, 5, 10, 0.5, 0.2, 0.1]).toContain(step);
  });
  it("handles constant and swapped input, no float tails", () => {
    const c = niceTicks(5, 5);
    expect(c.niceMin).toBeLessThan(5);
    expect(c.niceMax).toBeGreaterThan(5);
    const t = niceTicks(0, 0.3, 3).ticks;
    expect(t.every((v) => Number(v.toFixed(3)) === v)).toBe(true);
    expect(niceTicks(10, 0).ticks[0]).toBe(0);
  });
  it("falls back for non-finite", () => {
    expect(niceTicks(NaN, 1).ticks).toEqual([0, 1]);
  });
});

describe("color scales", () => {
  it("diverging: sign picks pole, magnitude picks mix, 0 is neutral", () => {
    expect(divergingMix(0, 2)).toEqual({ pole: "mid", pct: 0 });
    expect(divergingMix(2, 2)).toEqual({ pole: "pos", pct: 100 });
    expect(divergingMix(-1, 2)).toEqual({ pole: "neg", pct: 50 });
    expect(divergingMix(9, 2).pct).toBe(100);
    expect(divergingMix(1, 0).pole).toBe("mid");
    expect(divergingColor(0, 1)).toBe("var(--ut-mid)");
    expect(divergingColor(1, 2)).toContain("var(--ut-pos) 50%");
  });
  it("sequential clamps", () => {
    expect(sequentialColor(2)).toContain("100%");
    expect(sequentialColor(-1)).toContain(" 0%");
  });
});

describe("formatting", () => {
  it("formats numbers, null and negative zero", () => {
    expect(formatNumber(1.234, 1)).toBe("1.2");
    expect(formatNumber(-0.01, 1)).toBe("0.0");
    expect(formatNumber(null)).toBe("—");
    expect(formatNumber(NaN)).toBe("—");
    expect(formatSigned(1.26)).toBe("+1.3");
    expect(formatSigned(-1.26)).toBe("-1.3");
    expect(formatSigned(0.01)).toBe("0.0");
    expect(formatTemp(25.04)).toBe("25.0 °C");
    expect(formatHour(5)).toBe("05:00");
    expect(formatHour(24)).toBe("00:00");
  });
  it("finiteExtent skips null/NaN", () => {
    expect(finiteExtent([null, 2, NaN, -1, 4])).toEqual([-1, 4]);
    expect(finiteExtent([null])).toBeNull();
  });
});

describe("daylightSpans", () => {
  it("derives day spans from shortwave threshold", () => {
    const sw = Array.from({ length: 24 }, (_, h) => (h >= 6 && h < 19 ? 300 : 0));
    expect(daylightSpans(sw)).toEqual([[6, 19]]);
    expect(daylightSpans(new Array(24).fill(0))).toEqual([]);
    expect(daylightSpans(new Array(24).fill(100))).toEqual([[0, 24]]);
  });
});
