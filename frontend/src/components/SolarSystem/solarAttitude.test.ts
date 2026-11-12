import { Cartesian3, Matrix3, Quaternion } from "cesium";
import { describe, expect, it } from "vitest";
import { ATTITUDE, attitudeQuaternion } from "./solarAttitude";

const rotate = (q: Quaternion, v: Cartesian3) => Matrix3.multiplyByVector(Matrix3.fromQuaternion(q), v, new Cartesian3());

describe("attitudeQuaternion", () => {
  const craft = new Cartesian3(1e9, 2e8, 5e7), earth = new Cartesian3(1e8, -3e7, 1e7);
  it("主轴对准目标方向（旅行者：天线 −Y(glTF) → 地球）", () => {
    const q = attitudeQuaternion(ATTITUDE[-31], craft, earth, new Quaternion())!;
    const axis = rotate(q, new Cartesian3(0, 0, -1));            // glTF −Y → Cesium (0,0,−1)
    const toEarth = Cartesian3.normalize(Cartesian3.subtract(earth, craft, new Cartesian3()), new Cartesian3());
    expect(Cartesian3.dot(axis, toEarth)).toBeCloseTo(1, 6);
  });
  it("帕克：隔热罩朝太阳（太阳在原点）", () => {
    const q = attitudeQuaternion(ATTITUDE[-96], craft, earth, new Quaternion())!;
    const axis = rotate(q, new Cartesian3(0, 1, 0));             // glTF −Z → Cesium (0,1,0)
    const toSun = Cartesian3.normalize(Cartesian3.negate(craft, new Cartesian3()), new Cartesian3());
    expect(Cartesian3.dot(axis, toSun)).toBeCloseTo(1, 6);
  });
  it("位置尚未到达（零向量）时返回 null，不抛错", () => {
    expect(attitudeQuaternion(ATTITUDE[-31], new Cartesian3(), earth, new Quaternion())).toBeNull();
  });
});
