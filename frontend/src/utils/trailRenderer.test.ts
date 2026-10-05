import { describe, it, expect } from "vitest";
import { createTrailRenderer } from "./trailRenderer";

function fakeCtx() {
  const calls: string[] = [];
  const ctx: any = {
    set strokeStyle(v: string) { calls.push(`style:${v}`); },
    set lineWidth(v: number) { calls.push(`width:${v}`); },
    beginPath: () => calls.push("begin"),
    moveTo: () => {},
    lineTo: () => {},
    stroke: () => calls.push("stroke"),
  };
  return { ctx, calls };
}

const make = () => createTrailRenderer({
  colorOf: (t) => [Math.round(255 * t), 0, 0],
  alphaOf: (_t, seg) => seg,
  widthOf: (seg) => 1 + seg,
  trailLen: 8,
  maxSegments: 100,
});

describe("createTrailRenderer", () => {
  it("每段仍独立 stroke（合成大路径实测慢一倍），但同样式连续段只设一次 strokeStyle/lineWidth", () => {
    const r = make();
    for (let i = 0; i < 10; i++) r.add(0.5, 3, 8, 0, 0, 1, 1);
    const { ctx, calls } = fakeCtx();
    r.draw(ctx);
    expect(calls.filter((c) => c === "stroke")).toHaveLength(10);
    expect(calls.filter((c) => c.startsWith("style:"))).toHaveLength(1);
    expect(calls.filter((c) => c.startsWith("width:"))).toHaveLength(1);
  });

  it("按轨迹位置升序绘制：彗头（k 大）最后画、压在尾巴上面", () => {
    const r = make();
    r.add(0, 6, 8, 0, 0, 1, 1); // 头
    r.add(0, 0, 8, 0, 0, 1, 1); // 尾
    const { ctx, calls } = fakeCtx();
    r.draw(ctx);
    const widths = calls.filter((c) => c.startsWith("width:"));
    expect(widths).toEqual([`width:${1 + 0 / 8}`, `width:${1 + 6 / 8}`]);
  });

  it("线宽可以随速度比例变化：同一位置的快粒子比慢粒子更粗", () => {
    const r = createTrailRenderer({
      colorOf: () => [0, 0, 0], alphaOf: () => 1, widthOf: (seg, ratio) => 1 + seg + 2 * ratio, trailLen: 8, maxSegments: 10,
    });
    r.add(0, 4, 8, 0, 0, 1, 1);   // 慢
    r.add(1, 4, 8, 0, 0, 1, 1);   // 快
    const { ctx, calls } = fakeCtx();
    r.draw(ctx);
    const widths = calls.filter((c) => c.startsWith("width:")).map((c) => Number(c.slice(6)));
    expect(widths).toHaveLength(2);
    expect(widths[1]).toBeGreaterThan(widths[0] + 1.9);
  });

  it("reset 清空上一帧；超出容量安全丢弃", () => {
    const r = createTrailRenderer({ colorOf: () => [0, 0, 0], alphaOf: () => 1, widthOf: () => 1, trailLen: 8, maxSegments: 2 });
    r.add(0, 1, 8, 0, 0, 1, 1); r.add(0, 1, 8, 0, 0, 1, 1); r.add(0, 1, 8, 0, 0, 1, 1);
    r.reset();
    const { ctx, calls } = fakeCtx();
    r.draw(ctx);
    expect(calls).toEqual([]);
  });
});
