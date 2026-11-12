import { describe, expect, it } from "vitest";
import { orbiterAt, type OrbiterSample } from "./solarOrbiters";

describe("orbiterAt", () => {
  const samples: OrbiterSample[] = [[0, 170, 10, 300], [60, -170, 10, 300]];
  it("interpolates across the antimeridian without jumping", () => {
    const fix = orbiterAt(samples, 30_000, 3389.5)!;
    expect(Math.abs(Math.abs(fix.lon) - 180)).toBeLessThan(1);
    expect(fix.altKm).toBeGreaterThan(290);
  });
  it("returns null outside the sampled window", () => {
    expect(orbiterAt(samples, 120_000, 3389.5)).toBeNull();
    expect(orbiterAt(samples, -1000, 3389.5)).toBeNull();
  });
});
