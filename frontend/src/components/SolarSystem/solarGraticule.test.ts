import { Cartesian3, Ellipsoid } from "cesium";
import { describe, expect, it, vi } from "vitest";
import { graticuleLines, installSurfaceGraticule, labelFacesCamera } from "./solarGraticule";

describe("表面经纬网", () => {
  it("15° 含赤道和本初子午线，不含极点和 ±180° 重复线", () => {
    const lines = graticuleLines(15);
    const parallels = lines.filter(l => l.kind === "parallel").map(l => l.value);
    const meridians = lines.filter(l => l.kind === "meridian").map(l => l.value);
    expect(parallels).toContain(0);
    expect(parallels).not.toContain(90);
    expect(parallels).not.toContain(-90);
    expect(meridians).toContain(0);
    expect(meridians).toContain(-180);
    expect(meridians).not.toContain(180);
    expect(parallels).toHaveLength(11);
    expect(meridians).toHaveLength(24);
  });

  it("非法间距退回 15°", () => {
    expect(graticuleLines(7)).toEqual(graticuleLines(15));
  });

  it("背面经纬标记背对相机", () => {
    const ellipsoid = Ellipsoid.MOON;
    const camera = new Cartesian3(0, 0, ellipsoid.maximumRadius * 3);
    expect(labelFacesCamera(ellipsoid, camera, Cartesian3.fromDegrees(0, 30, 0, ellipsoid))).toBe(true);
    expect(labelFacesCamera(ellipsoid, camera, Cartesian3.fromDegrees(0, 0, 0, ellipsoid))).toBe(false);
    expect(labelFacesCamera(ellipsoid, camera, Cartesian3.fromDegrees(0, -40, 0, ellipsoid))).toBe(false);
  });

  it("安装时按前缀建实体并请求重绘，拆除时只清自己的实体", () => {
    const entities = new Map<string, any>();
    const requestRender = vi.fn();
    const viewer: any = {
      isDestroyed: () => false,
      scene: { globe: { ellipsoid: Ellipsoid.WGS84 }, requestRender },
      camera: { positionWC: new Cartesian3(0, 0, 2e7), positionCartographic: { height: 1e6 } },
      entities: {
        add: (e: any) => { entities.set(e.id, e); return e; },
        getById: (id: string) => entities.get(id),
        remove: (e: any) => { entities.delete(e.id); },
      },
    };
    // 先放一个别的实体：拆除不得碰它
    entities.set("keep-me", { id: "keep-me" });
    const dispose = installSurfaceGraticule(viewer, 30, "cesium-graticule");
    expect(entities.has("cesium-graticule-0")).toBe(true);
    expect(requestRender).toHaveBeenCalledTimes(1);
    dispose();
    expect(entities.size).toBe(1);
    expect(entities.has("keep-me")).toBe(true);
    expect(requestRender).toHaveBeenCalledTimes(2);
  });
});
