import { describe, expect, it } from "vitest";
import { Cartesian3, Matrix4, Transforms, type Viewer } from "cesium";
import { readCesiumView } from "./cesiumCamera";
import { targetOrientation } from "../../utils/cesium/targetOrientation";

describe("Cesium 目标点视角交接", () => {
  it("正俯视拾取的微小水平噪声不能让方位突然旋转", () => {
    const target = Cartesian3.fromDegrees(121, 31);
    const frame = Transforms.eastNorthUpToFixedFrame(target);
    const d = Matrix4.multiplyByPointAsVector(frame, new Cartesian3(4e-8, -2e-8, -1), new Cartesian3());
    const u = Matrix4.multiplyByPointAsVector(frame, new Cartesian3(0, 1, 0), new Cartesian3());
    expect(targetOrientation(target, d, u).heading).toBeCloseTo(0, 7);
  });
  for (const [lon, lat, heading, pitch] of [[121, 31, 0, -45], [179, 84, 120, -30], [-45, -80, 60, -90]]) {
    it(`目标 ${lon},${lat} 的俯仰 ${pitch}°、方位 ${heading}° 不使用相机所在地姿态`, () => {
      const target = Cartesian3.fromDegrees(lon, lat);
      const frame = Transforms.eastNorthUpToFixedFrame(target);
      const h = heading * Math.PI / 180, p = pitch * Math.PI / 180;
      const direction = new Cartesian3(Math.sin(h) * Math.cos(p), Math.cos(h) * Math.cos(p), Math.sin(p));
      const up = new Cartesian3(-Math.sin(h) * Math.sin(p), -Math.cos(h) * Math.sin(p), Math.cos(p));
      const position = Cartesian3.multiplyByScalar(direction, -3e6, new Cartesian3());
      const viewer = {
        isDestroyed: () => false,
        camera: {
          positionWC: Matrix4.multiplyByPoint(frame, position, new Cartesian3()),
          directionWC: Matrix4.multiplyByPointAsVector(frame, direction, new Cartesian3()),
          upWC: Matrix4.multiplyByPointAsVector(frame, up, new Cartesian3()),
          heading: h + 0.2, pitch: p - 0.2,
          pickEllipsoid: () => target,
        },
        scene: { canvas: {clientWidth:2560,clientHeight:1271}, globe: {ellipsoid: undefined} },
      } as unknown as Viewer;
      const v = readCesiumView(viewer)!;
      expect(v.pitch).toBeCloseTo(p, 10);
      expect(v.heading).toBeCloseTo(h, 10);
      expect(v.range).toBeCloseTo(3e6, 6);
      expect(v.lon).toBeCloseTo(lon, 8);
      expect(v.lat).toBeCloseTo(lat, 8);
    });
  }
});
