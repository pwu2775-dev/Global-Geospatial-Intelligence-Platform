import { describe, expect, it } from "vitest";
import { Cartesian3, Cartographic } from "cesium";
import { boundedForward } from "./zoomBounds";

describe("滚轮距离边界", () => {
  const at = (height: number) => Cartesian3.fromDegrees(0, 0, height);
  const direction = new Cartesian3(-1, 0, 0);
  it("大步缩小应到达上限，不能整步撤销卡在 24000 km", () => {
    const move = boundedForward(at(24e6), direction, -5e6, 30, 25e6);
    expect(move).toBeCloseTo(-1e6, 3);
  });
  it("近地连续放大恰好停在 30m", () => {
    const move = boundedForward(at(100), direction, 90, 30, 25e6);
    expect(move).toBeCloseTo(70, 5);
  });
  it("已经低于下限（地形晚到、地面变高）时仍能拉远脱身，不被卡死在原地", () => {
    // 相机 5m、下限 30m：拉远 10m 到 15m 仍在下限之下，也必须放行（只检查移动方向上的边界）
    expect(boundedForward(at(5), direction, -10, 30, 25e6)).toBe(-10);
    // 已经高于上限时推近一步、仍高于上限，也必须放行
    expect(boundedForward(at(27e6), direction, 1e6, 30, 25e6)).toBe(1e6);
  });
  it("保留未越界缩放及相对地形的安全距离", () => {
    expect(boundedForward(at(4000), direction, 100, 3030, 25e6)).toBe(100);
    const move = boundedForward(at(4000), direction, 2000, 3030, 25e6);
    const result = Cartesian3.add(at(4000), Cartesian3.multiplyByScalar(direction, move, new Cartesian3()), new Cartesian3());
    expect(Cartographic.fromCartesian(result).height).toBeCloseTo(3030, 5);
  });
});
