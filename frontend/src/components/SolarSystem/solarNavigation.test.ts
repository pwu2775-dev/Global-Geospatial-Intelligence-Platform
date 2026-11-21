/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { Cartesian3 } from "cesium";
import { clampedZoomDistance, flightOffset, installSolarNavigation, wheelZoomDelta } from "./solarNavigation";

describe("太阳系自由相机", () => {
  it("触控板保留小幅输入，鼠标与大幅输入有一致上限", () => {
    expect(wheelZoomDelta(100)).toBeCloseTo(0.16);
    expect(wheelZoomDelta(4)).toBeCloseTo(0.0064);
    expect(wheelZoomDelta(1, 1)).toBeCloseTo(wheelZoomDelta(16));
    expect(wheelZoomDelta(5000)).toBeCloseTo(0.32);
    expect(wheelZoomDelta(-100, 1)).toBeCloseTo(-0.32);
  });
  it("跨尺度飞行在对数距离中平滑推进，对向路径也不穿过目标", () => {
    const a = new Cartesian3(0, -1e9, 0), b = new Cartesian3(0, 1e4, 0);
    expect(Cartesian3.distance(flightOffset(a,b,0), a)).toBeLessThan(0.001);
    expect(Cartesian3.distance(flightOffset(a,b,1), b)).toBeLessThan(0.001);
    expect(Cartesian3.magnitude(flightOffset(a,b,0.5))).toBeCloseTo(Math.sqrt(1e13), 3);
    for (let i=0; i<=20; i++) expect(Cartesian3.magnitude(flightOffset(a,b,i/20))).toBeGreaterThanOrEqual(9999.99);
  });
  it("缩放始终限制在有限距离，不能穿过目标或飞出范围", () => {
    // 默认下限仍是 2000（行星近景）；航天器近景通过 floor 参数放宽到米级
    expect(clampedZoomDistance(1000, -20)).toBe(2000);
    expect(clampedZoomDistance(40_000_000_000_000, 20)).toBe(40_000_000_000_000);
    expect(clampedZoomDistance(1_000_000, -0.3)).toBeLessThan(1_000_000);
  });
  it("绕目标旋转、滚轮缩放并在卸载时恢复原控制器", () => {
    const canvas = document.createElement("canvas");
    Object.defineProperty(canvas, "clientHeight", {value:600});
    const controller = {enableInputs:true};
    const camera = {
      positionWC:new Cartesian3(0,-1e9,1e9), rightWC:new Cartesian3(1,0,0), upWC:new Cartesian3(0,0,1),
      cancelFlight:vi.fn(), setView:vi.fn(function(this: any, options: any) { this.positionWC=options.destination; }),
    };
    const viewer = {camera,scene:{canvas,screenSpaceCameraController:controller},isDestroyed:()=>false} as any;
    const nav = installSolarNavigation(viewer);
    const event = (type:string, x:number, y:number) => { const e=new Event(type); Object.assign(e,{pointerId:1,button:0,clientX:x,clientY:y}); return e; };
    canvas.dispatchEvent(event("pointerdown",10,10));
    canvas.dispatchEvent(event("pointermove",90,30));
    const afterRotate = Cartesian3.clone(camera.positionWC);
    expect(camera.setView).toHaveBeenCalled();
    expect(nav.takeDrag()).toBe(true);
    expect(nav.takeDrag()).toBe(false);
    expect(Number.isFinite(afterRotate.x)).toBe(true);
    const before = Cartesian3.magnitude(afterRotate);
    nav.zoom(-0.3);
    expect(Cartesian3.magnitude(camera.positionWC)).toBeLessThan(before);
    nav.dispose();
    expect(controller.enableInputs).toBe(true);
  });
  it("按下后的轻微抖动不旋转，也不打断正在进行的飞行", () => {
    const canvas = document.createElement("canvas");
    Object.defineProperty(canvas, "clientHeight", {value:600});
    const camera = {
      positionWC:new Cartesian3(0,-1e9,1e9), rightWC:new Cartesian3(1,0,0), upWC:new Cartesian3(0,0,1),
      cancelFlight:vi.fn(), setView:vi.fn(),
    };
    const viewer = {camera,scene:{canvas,screenSpaceCameraController:{enableInputs:true}},isDestroyed:()=>false} as any;
    const nav = installSolarNavigation(viewer);
    const event = (type:string, x:number, y:number) => { const e=new Event(type); Object.assign(e,{pointerId:1,button:0,clientX:x,clientY:y}); return e; };
    canvas.dispatchEvent(event("pointerdown",10,10));
    canvas.dispatchEvent(event("pointermove",12,11));
    expect(camera.setView).not.toHaveBeenCalled();
    expect(camera.cancelFlight).not.toHaveBeenCalled();
    expect(nav.takeDrag()).toBe(false);
    nav.dispose();
  });
  it("锁定到行星后，拖拽绕着行星转，不会甩回日心", () => {
    const canvas = document.createElement("canvas");
    Object.defineProperty(canvas, "clientHeight", {value:600});
    const camera = {
      positionWC:new Cartesian3(1e8, -3e4, 2e4), rightWC:new Cartesian3(1,0,0), upWC:new Cartesian3(0,0,1),
      cancelFlight:vi.fn(), setView:vi.fn(function(this: any, options: any) { this.positionWC=options.destination; }),
    };
    const viewer = {camera,scene:{canvas,screenSpaceCameraController:{enableInputs:true}},isDestroyed:()=>false} as any;
    const nav = installSolarNavigation(viewer);
    const anchor = new Cartesian3(1e8, 0, 0);
    nav.setAnchor(anchor, true);
    const event = (type:string, x:number, y:number, button = 0) => {
      const e=new Event(type); Object.assign(e,{pointerId:1,button,clientX:x,clientY:y,shiftKey:false}); return e;
    };
    const before = Cartesian3.distance(camera.positionWC, anchor);
    canvas.dispatchEvent(event("pointerdown",10,10,2));
    canvas.dispatchEvent(event("pointermove",80,40,2));
    const after = Cartesian3.distance(camera.positionWC, anchor);
    expect(after).toBeCloseTo(before, 0);
    expect(Math.abs(camera.positionWC.x - 1e8)).toBeLessThan(2e4);
    nav.dispose();
  });
});
