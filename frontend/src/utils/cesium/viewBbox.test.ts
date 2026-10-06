import { describe, it, expect } from "vitest";
import { rectangleToBboxes } from "./viewBbox";
import { aircraftBandId, aircraftBandColor, headingToRotation } from "./aircraftStyle";

const d2r = (d: number) => (d * Math.PI) / 180;
const rect = (w: number, s: number, e: number, n: number) => ({ west: d2r(w), south: d2r(s), east: d2r(e), north: d2r(n) });

describe("rectangleToBboxes", () => {
  it("拿不到矩形 -> undefined（取全球）", () => {
    expect(rectangleToBboxes(null)).toBeUndefined();
    expect(rectangleToBboxes(undefined)).toBeUndefined();
  });
  it("含 NaN -> undefined", () => {
    expect(rectangleToBboxes({ west: NaN, south: 0, east: 1, north: 1 })).toBeUndefined();
  });
  it("普通视野 -> 单个 bbox，顺序 min_lon,min_lat,max_lon,max_lat", () => {
    expect(rectangleToBboxes(rect(100, 20, 120, 40))).toEqual(["100,20,120,40"]);
  });
  it("跨日期变更线 -> 拆成两段", () => {
    expect(rectangleToBboxes(rect(170, -10, -170, 10))).toEqual(["170,-10,180,10", "-180,-10,-170,10"]);
  });
  it("整圈经度 -> 单个 -180..180，纬度保留", () => {
    expect(rectangleToBboxes(rect(-180, -60, 180, 80))).toEqual(["-180,-60,180,80"]);
  });
  it("纬度越界被夹紧", () => {
    expect(rectangleToBboxes(rect(0, -95, 10, 95))).toEqual(["0,-90,10,90"]);
  });
  it("保留 3 位小数", () => {
    const out = rectangleToBboxes(rect(100.123456, 20.987654, 101.5, 22))!;
    expect(out[0]).toBe("100.123,20.988,101.5,22");
  });
});

describe("aircraftStyle", () => {
  it("高度分级边界", () => {
    expect(aircraftBandId(null, true)).toBe("ac-ground");
    expect(aircraftBandId(undefined)).toBe("ac-low");
    expect(aircraftBandId(2000)).toBe("ac-low");
    expect(aircraftBandId(2001)).toBe("ac-mid");
    expect(aircraftBandId(5001)).toBe("ac-high");
    expect(aircraftBandId(10001)).toBe("ac-vhigh");
  });
  it("配色", () => {
    expect(aircraftBandColor(11000)).toBe("#48a8d8");
    expect(aircraftBandColor(0, true)).toBe("#d05030");
  });
  it("heading -> rotation：东(90°)为 -π/2（顺时针），null 为 0", () => {
    expect(headingToRotation(90)).toBeCloseTo(-Math.PI / 2);
    expect(headingToRotation(0) === 0).toBe(true);
    expect(headingToRotation(null)).toBeCloseTo(0);
    expect(headingToRotation(180)).toBeCloseTo(-Math.PI);
  });
});
