import { describe, expect, it } from "vitest";
import { splitRouteAtFraction } from "./routeProgress";

describe("splitRouteAtFraction", () => {
  const line: [number, number][] = [[0, 0], [0, 1], [0, 2]]; // 两段等长（纬度方向）

  it("puts everything in remaining at fraction 0", () => {
    const { traveled, remaining } = splitRouteAtFraction(line, 0);
    expect(traveled).toEqual([]);
    expect(remaining).toEqual(line);
  });

  it("puts everything in traveled at fraction 1", () => {
    const { traveled, remaining } = splitRouteAtFraction(line, 1);
    expect(traveled).toEqual(line);
    expect(remaining).toEqual([]);
  });

  it("splits at the midpoint for fraction 0.5 on an equal-length two-segment line", () => {
    const { traveled, remaining } = splitRouteAtFraction(line, 0.5);
    expect(traveled).toEqual([[0, 0], [0, 1]]);
    expect(remaining).toEqual([[0, 1], [0, 2]]);
  });

  it("interpolates within a segment for a fraction that lands mid-segment", () => {
    const { traveled, remaining } = splitRouteAtFraction(line, 0.25);
    expect(traveled).toHaveLength(2);
    expect(traveled[0]).toEqual([0, 0]);
    expect(traveled[1][1]).toBeCloseTo(0.5, 1);
    expect(remaining[0]).toEqual(traveled[traveled.length - 1]);
  });

  it("clamps fractions outside [0,1]", () => {
    expect(splitRouteAtFraction(line, -0.5)).toEqual({ traveled: [], remaining: line });
    expect(splitRouteAtFraction(line, 1.5)).toEqual({ traveled: line, remaining: [] });
  });

  it("returns everything as remaining for a degenerate line with fewer than 2 points", () => {
    expect(splitRouteAtFraction([[0, 0]], 0.5)).toEqual({ traveled: [], remaining: [[0, 0]] });
    expect(splitRouteAtFraction([], 0.5)).toEqual({ traveled: [], remaining: [] });
  });

  it("the traveled/remaining split point is shared (no gap or overlap)", () => {
    const { traveled, remaining } = splitRouteAtFraction(line, 0.7);
    expect(traveled[traveled.length - 1]).toEqual(remaining[0]);
  });
});
