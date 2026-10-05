import { describe, it, expect } from "vitest";
import { createLandMask, MASK_W, MASK_H, MASK_CELL } from "./landMask";

/** 造一张位图：把给定 [lon,lat] 所在格置 1。位序与后端一致（行主序、高位在前、第 0 行是北纬 90°）。 */
function maskWith(cells: Array<[number, number]>): Uint8Array {
  const b = new Uint8Array((MASK_W * MASK_H) / 8);
  for (const [lon, lat] of cells) {
    const x = Math.floor((lon + 180) / MASK_CELL), y = Math.floor((90 - lat) / MASK_CELL);
    const i = y * MASK_W + x;
    b[i >> 3] |= 0x80 >> (i & 7);
  }
  return b;
}

describe("createLandMask", () => {
  it("命中置位的格子返回 true，其他返回 false", () => {
    const isLand = createLandMask(maskWith([[114.1, 0.1], [-98, 38]]));
    expect(isLand(114.1, 0.1)).toBe(true);
    expect(isLand(-98, 38)).toBe(true);
    expect(isLand(120, 9)).toBe(false);
  });

  it("同一个 0.25° 格子内的所有点判定一致", () => {
    // 格子 lon∈[10,10.25)、lat∈(20,20.25]（第 0 行是北纬 90°，向下递增）
    const isLand = createLandMask(maskWith([[10.01, 20.01]]));
    expect(isLand(10.0, 20.01)).toBe(true);
    expect(isLand(10.24, 20.24)).toBe(true);
    expect(isLand(10.26, 20.1)).toBe(false);   // 东邻格
    expect(isLand(10.1, 20.3)).toBe(false);    // 北邻格
  });

  it("经度越过 ±180 时回绕，纬度越界钳制，不抛错", () => {
    const isLand = createLandMask(maskWith([[-179.9, 0.1], [0.1, 89.9]]));
    expect(isLand(180.1, 0.1)).toBe(true);     // 180.1 ≡ -179.9
    expect(isLand(0.1, 95)).toBe(true);        // 钳制到最北一行
    expect(isLand(0.1, -95)).toBe(false);
  });

  it("位图长度不对时抛错，而不是静默判成全海洋", () => {
    expect(() => createLandMask(new Uint8Array(10))).toThrow();
  });
});
