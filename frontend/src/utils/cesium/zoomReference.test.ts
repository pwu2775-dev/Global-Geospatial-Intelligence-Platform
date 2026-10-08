import { describe, expect, it } from "vitest";
import { Cartesian2, Cartesian3, Cartographic, Ellipsoid, type Scene } from "cesium";
import { zoomReference } from "./zoomReference";

describe("滚轮使用本次手势开始时的可见地表参考面",()=>{
  function scene(terrain:Cartesian3|undefined,sea:Cartesian3|undefined) {
    return {camera:{getPickRay:()=>({}),pickEllipsoid:()=>sea},globe:{ellipsoid:Ellipsoid.WGS84,pick:()=>terrain}} as unknown as Scene;
  }
  it("山地锚点采用可见山坡高度，而不是在海平面上算出过大的缩放距离",()=>{
    const hill=Cartesian3.fromDegrees(7.75,46.58,3000),sea=Cartesian3.fromDegrees(7.75,46.58,0);
    const ref=zoomReference(scene(hill,sea),new Cartesian2(400,300));
    expect(Cartesian3.distance(ref.target!,hill)).toBe(0);
    expect(ref.ellipsoid.radii.x-Ellipsoid.WGS84.radii.x).toBeCloseTo(3000,4);
    expect(Cartographic.fromCartesian(ref.target!).height).toBeCloseTo(3000,4);
  });
  it("地形未加载时保留椭球回退；光标在太空里没有锚点",()=>{
    const sea=Cartesian3.fromDegrees(0,0,0);
    expect(zoomReference(scene(undefined,sea),new Cartesian2()).target).toEqual(sea);
    expect(zoomReference(scene(undefined,undefined),new Cartesian2()).target).toBeNull();
  });
});
