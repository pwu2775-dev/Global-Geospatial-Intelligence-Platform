import { describe, it, expect } from "vitest";
import { createFrameScheduler } from "./frameScheduler";

/** 手动驱动的假 rAF：advance(ms) 把时间推进 ms 并触发一次已排队的回调。 */
function fakeRaf() {
  let now = 0, nextId = 1;
  const q = new Map<number, (t: number) => void>();
  return {
    deps: {
      raf: (cb: (t: number) => void) => { const id = nextId++; q.set(id, cb); return id; },
      caf: (id: number) => { q.delete(id); },
    },
    advance(ms: number) { now += ms; const cbs = [...q.values()]; q.clear(); cbs.forEach((cb) => cb(now)); },
    pending: () => q.size,
  };
}

describe("createFrameScheduler", () => {
  it("只在有订阅者时才排队 rAF，最后一个退订后停止", () => {
    const f = fakeRaf();
    const s = createFrameScheduler(f.deps, 33);
    expect(f.pending()).toBe(0);
    const off = s.subscribe(() => {}, () => true);
    expect(f.pending()).toBe(1);
    off();
    expect(f.pending()).toBe(0);
  });

  it("多个订阅者共用一个 rAF", () => {
    const f = fakeRaf();
    const s = createFrameScheduler(f.deps, 33);
    s.subscribe(() => {}, () => true);
    s.subscribe(() => {}, () => true);
    expect(f.pending()).toBe(1);
  });

  it("地图在动时每个 rAF 都回调；传入的 dt 以 1/60 秒为单位", () => {
    const f = fakeRaf();
    const s = createFrameScheduler(f.deps, 33);
    const dts: number[] = [];
    s.subscribe((dt) => dts.push(dt), () => true);
    f.advance(1000 / 60);            // 首帧没有上一次时间，按 1 帧计
    f.advance(1000 / 60);
    f.advance(1000 / 30);
    expect(dts).toHaveLength(3);
    expect(dts[1]).toBeCloseTo(1, 1);
    expect(dts[2]).toBeCloseTo(2, 1);
  });

  it("地图静止时按空闲间隔降频，且 dt 覆盖被跳过的时间（运动速度不变）", () => {
    const f = fakeRaf();
    const s = createFrameScheduler(f.deps, 33);
    const dts: number[] = [];
    s.subscribe((dt) => dts.push(dt), () => false);
    f.advance(1000 / 60);
    dts.length = 0;
    for (let i = 0; i < 12; i++) f.advance(1000 / 120);   // 120Hz 屏，共 100ms
    expect(dts.length).toBeGreaterThanOrEqual(2);
    expect(dts.length).toBeLessThanOrEqual(4);            // 约 30Hz，而不是 12 次
    expect(dts.reduce((a, b) => a + b, 0)).toBeCloseTo(100 / (1000 / 60), 0);
  });

  it("dt 有上限，标签页切回后一次大间隔不会让粒子瞬移", () => {
    const f = fakeRaf();
    const s = createFrameScheduler(f.deps, 33);
    const dts: number[] = [];
    s.subscribe((dt) => dts.push(dt), () => true);
    f.advance(16);
    f.advance(60_000);
    expect(Math.max(...dts)).toBeLessThanOrEqual(6);
  });

  it("订阅者各自独立判断是否在动", () => {
    const f = fakeRaf();
    const s = createFrameScheduler(f.deps, 33);
    let a = 0, b = 0;
    s.subscribe(() => a++, () => true);
    s.subscribe(() => b++, () => false);
    f.advance(8);
    a = b = 0;
    for (let i = 0; i < 12; i++) f.advance(8);
    expect(a).toBe(12);
    expect(b).toBeLessThan(6);
  });
});
