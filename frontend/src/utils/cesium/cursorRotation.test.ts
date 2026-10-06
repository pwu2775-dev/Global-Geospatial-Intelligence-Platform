import { describe, expect, it } from "vitest";
import { Cartesian3 } from "cesium";
import { cursorRotation } from "./cursorRotation";

describe("光标锚点旋转", () => {
  it("归一化点积舍入后不等于 1，也不能归一化零叉积", () => {
    const p = Cartesian3.fromDegrees(125.1368785, 23.8611734);
    expect(cursorRotation(p, p)).toBeNull();
  });
  it("微小角度不丢失精度", () => {
    const r = cursorRotation(new Cartesian3(1, 0, 0), new Cartesian3(1, 1e-8, 0));
    expect(r?.angle).toBeCloseTo(1e-8, 14);
    expect(r?.axis).toEqual(new Cartesian3(0, 0, 1));
  });
  it("极区跨经线仍返回有限旋转轴", () => {
    const r = cursorRotation(Cartesian3.fromDegrees(179, 89), Cartesian3.fromDegrees(-179, 89));
    expect(r).not.toBeNull();
    expect(Cartesian3.magnitude(r!.axis)).toBeCloseTo(1, 12);
    expect(r!.angle).toBeGreaterThan(0);
  });
});
