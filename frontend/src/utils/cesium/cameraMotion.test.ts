import { describe, expect, it } from "vitest";
import { createCameraMotion, createInputLease } from "./cameraMotion";

function harness() {
  let id = 0, time = 0;
  const queue = new Map<number, FrameRequestCallback>();
  const motion = createCameraMotion((cb) => { queue.set(++id, cb); return id; }, (n) => queue.delete(n), () => time);
  const tick = (ms = 16) => { time += ms; const pending = [...queue.values()]; queue.clear(); pending.forEach(cb => cb(time)); };
  return { motion, tick, queue };
}

describe("相机动画只有一个控制者", () => {
  it("新操作取消旧动画，旧回调不会在之后改相机", () => {
    const {motion,tick,queue} = harness();
    let pan = 0, zoom = 0;
    motion.start("pan", () => { pan++; return true; });
    tick();
    motion.start("zoom", () => { zoom++; return true; });
    expect(queue.size).toBe(1);
    tick();
    expect(pan).toBe(1);
    expect(zoom).toBe(1);
  });
  it("按下鼠标/卸载时取消动画，没有残留帧", () => {
    const {motion,tick,queue} = harness();
    let writes = 0;
    motion.start("orient", () => { writes++; return true; });
    motion.cancel();
    tick();
    expect(writes).toBe(0);
    expect(queue.size).toBe(0);
    expect(motion.running("orient")).toBe(false);
  });
  it("后台回来不会把整段剩余动作一次跳完", () => {
    const {motion,tick} = harness();
    let dt = 0;
    motion.start("zoom", (ms) => { dt = ms; return false; });
    tick(3000);
    expect(dt).toBeLessThanOrEqual(50);
  });
});

describe("自定义动画与原生拖动惯性互斥", () => {
  it("自定义动画期间暂停原生输入，结束后不恢复上一手势的惯性；下次拖动恢复配置", () => {
    const controller = {enableInputs:true,inertiaSpin:0.9,inertiaTranslate:0.9,inertiaZoom:0.8};
    const lease = createInputLease(controller);
    lease.custom();
    expect(controller.enableInputs).toBe(false);
    expect(controller.inertiaSpin).toBe(1);
    lease.release();
    expect(controller.enableInputs).toBe(true);
    expect(controller.inertiaSpin).toBe(1);
    lease.native();
    expect(controller.inertiaSpin).toBe(0.9);
    expect(controller.inertiaZoom).toBe(0.8);
  });
  it("卸载恢复全部原配置，包括原本关闭的输入", () => {
    const controller = {enableInputs:false,inertiaSpin:0.7,inertiaTranslate:0.6,inertiaZoom:0.5};
    const before = {...controller};
    const lease = createInputLease(controller);
    lease.custom();
    lease.native();
    expect(controller).toEqual(before);
  });
});
