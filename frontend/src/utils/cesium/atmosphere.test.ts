import { describe, expect, it } from "vitest";
import { atmosphereFor } from "./atmosphere";

const defaults = {
  sky: {
    atmosphereLightIntensity: 50,
    atmosphereRayleighCoefficient: [5.5e-6, 13e-6, 28.4e-6],
    atmosphereRayleighScaleHeight: 10_000,
    saturationShift: 0,
    brightnessShift: 0,
  },
  ground: {
    atmosphereLightIntensity: 10,
    atmosphereRayleighCoefficient: [5.5e-6, 13e-6, 28.4e-6],
    atmosphereRayleighScaleHeight: 10_000,
    atmosphereSaturationShift: 0,
    atmosphereBrightnessShift: 0,
    atmosphereHueShift: 0,
  },
};

const middle = {
  sky: {
    atmosphereLightIntensity: 140,
    atmosphereRayleighCoefficient: [9.9e-6, 23.4e-6, 51.1e-6],
    atmosphereRayleighScaleHeight: 16_000,
    saturationShift: 0.15,
    brightnessShift: 0.1,
  },
  ground: {
    atmosphereLightIntensity: 10,
    atmosphereRayleighCoefficient: [5.5e-6, 13e-6, 28.4e-6],
    atmosphereRayleighScaleHeight: 10_000,
    atmosphereSaturationShift: 0.1,
    atmosphereBrightnessShift: 0.02,
    atmosphereHueShift: 0.04,
  },
};

const far = {
  sky: defaults.sky,
  ground: {
    atmosphereLightIntensity: 6,
    atmosphereRayleighCoefficient: [4.5e-6, 11e-6, 38e-6],
    atmosphereRayleighScaleHeight: 10_000,
    atmosphereSaturationShift: 0.25,
    atmosphereBrightnessShift: 0,
    atmosphereHueShift: 0.085,
  },
};

function numbers(value: unknown): number[] {
  if (typeof value === "number") return [value];
  if (Array.isArray(value)) return value.flatMap(numbers);
  if (value && typeof value === "object") return Object.values(value).flatMap(numbers);
  return [];
}

describe("atmosphereFor", () => {
  it("uses every Cesium default at and below 100 km", () => {
    for (const height of [0, 50_000, 100_000]) expect(atmosphereFor(height)).toEqual(defaults);
  });

  it("matches the low orbit horizon profile at 4,000 km", () => {
    expect(atmosphereFor(4_000_000)).toEqual(middle);
  });

  it("matches the measured hard-limb profile at and above 12,000 km", () => {
    for (const height of [12_000_000, 20_000_000]) expect(atmosphereFor(height)).toEqual(far);
  });

  it("changes continuously over 200 equal log-height intervals", () => {
    const nodes = [defaults, middle, far].map(numbers);
    const span = nodes[0].map((_, i) => Math.max(...nodes.map((node) => node[i])) - Math.min(...nodes.map((node) => node[i])));
    const count = 200;
    const low = 100_000;
    const high = 20_000_000;
    const samples = Array.from({ length: count + 1 }, (_, i) =>
      numbers(atmosphereFor(low * (high / low) ** (i / count))));
    for (let i = 1; i < samples.length; i++) {
      for (let field = 0; field < span.length; field++) {
        // 最陡的 4000–12000 km 段：smoothstep 最大斜率 1.5，
        // 对数步长 ln(200)/200，归一化上界 1.5*ln(200)/(200*ln(3)) ≈ 0.0362。
        if (span[field] === 0) expect(samples[i][field]).toBe(samples[i - 1][field]);
        else expect(Math.abs(samples[i][field] - samples[i - 1][field]) / span[field]).toBeLessThanOrEqual(0.037);
      }
    }
  });

  it("treats NaN and negative heights as near ground", () => {
    expect(atmosphereFor(NaN)).toEqual(defaults);
    expect(atmosphereFor(-500)).toEqual(defaults);
  });
});
