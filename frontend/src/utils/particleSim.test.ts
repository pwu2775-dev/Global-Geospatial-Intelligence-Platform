import { describe, it, expect } from "vitest";
import { bilinearSampler, createParticleSim, createBudget, speedRatio, type FieldGrid } from "./particleSim";

// 2x2 网格，覆盖 [0,0]-[10,10]；行从南到北、列从西到东
const grid = (u: number[], v: number[], m?: number[]): FieldGrid => ({
  bbox: [0, 0, 10, 10], cols: 2, rows: 2,
  points: [0, 1, 2, 3].map((i) => ({ lon: 0, lat: 0, u: u[i], v: v[i], m: m ? m[i] : 0 })),
});

const constGrid = (u: number, v: number) => grid([u, u, u, u], [v, v, v, v]);

// 固定随机数序列，让测试可重复
const seeded = () => { let s = 7; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };

describe("bilinearSampler", () => {
  it("在网格四个角点取到该点的值，中心取四点均值", () => {
    const s = bilinearSampler("u", "v");
    const g = grid([0, 10, 20, 30], [0, 0, 0, 0]);
    expect(s(g, 0, 0)[0]).toBeCloseTo(0);
    expect(s(g, 10, 0)[0]).toBeCloseTo(10);
    expect(s(g, 0, 10)[0]).toBeCloseTo(20);
    expect(s(g, 10, 10)[0]).toBeCloseTo(30);
    expect(s(g, 5, 5)[0]).toBeCloseTo(15);
  });

  it("未指定幅值字段时幅值为 hypot(u,v)；指定时用该字段的插值", () => {
    const g = grid([3, 3, 3, 3], [4, 4, 4, 4], [9, 9, 9, 9]);
    expect(bilinearSampler("u", "v")(g, 5, 5)[2]).toBeCloseTo(5);
    expect(bilinearSampler("u", "v", "m")(g, 5, 5)[2]).toBeCloseTo(9);
  });

  it("点数不足或越界索引返回零向量而不是抛错", () => {
    const s = bilinearSampler("u", "v");
    expect(s({ bbox: [0, 0, 1, 1], cols: 2, rows: 2, points: [] }, 0.5, 0.5)).toEqual([0, 0, 0]);
  });
});

describe("speedRatio", () => {
  it("按固定上限归一化并钳制到 [0,1]，gamma<1 时把低速拉开", () => {
    expect(speedRatio(0, 100)).toBe(0);
    expect(speedRatio(100, 100)).toBe(1);
    expect(speedRatio(500, 100)).toBe(1);
    expect(speedRatio(-3, 100)).toBe(0);
    expect(speedRatio(25, 100, 0.5)).toBeCloseTo(0.5);
    expect(speedRatio(25, 100, 0.5)).toBeGreaterThan(speedRatio(25, 100, 1));
  });
});

describe("createParticleSim", () => {
  const opts = (over = {}) => ({
    max: 50, trailLen: 8, lifeFrames: 100000, speedBase: 0.01, spanCap: 70,
    sample: bilinearSampler("u", "v"), random: seeded(), ...over,
  });
  const meanLon = (sim: ReturnType<typeof createParticleSim>, n: number) => {
    let s = 0; for (let i = 0; i < n; i++) s += sim.state.pLon[i]; return s / n;
  };

  it("彗尾槽位每次被新点覆盖都会换新的写入序号（供屏幕坐标缓存判断是否作废）", () => {
    const sim = createParticleSim(opts({ trailLen: 4 }));
    sim.setGrid(constGrid(0.0001, 0));
    const slot = 0;
    const seen = new Set<number>();
    for (let i = 0; i < 12; i++) { sim.step(1, 1); seen.add(sim.state.tVer[slot]); }
    // trailLen=4 的环形缓冲在 12 步里把同一个槽位覆盖了 3 次，每次序号都不同
    expect(seen.size).toBeGreaterThanOrEqual(3);
    expect(seen.has(0)).toBe(false);
  });

  it("位移只取决于流逝的总时间，与每次调用切成多少帧无关（60Hz 和 144Hz 速度一致）", () => {
    const g = constGrid(1, 0);
    const a = createParticleSim(opts()); a.setGrid(g);
    const b = createParticleSim(opts()); b.setGrid(g);
    const start = meanLon(a, 50);
    for (let i = 0; i < 60; i++) a.step(1, 50);           // 60Hz 跑 1 秒
    for (let i = 0; i < 144; i++) b.step(60 / 144, 50);   // 144Hz 跑 1 秒
    const da = meanLon(a, 50) - start, db = meanLon(b, 50) - start;
    expect(da).toBeGreaterThan(0);
    expect(db / da).toBeGreaterThan(0.97);
    expect(db / da).toBeLessThan(1.03);
  });

  it("trailEvery=3：每 3 个固定步才记一个彗尾点，同样的点数覆盖 3 倍的时间跨度", () => {
    const g = constGrid(1, 0);
    const every1 = createParticleSim(opts({ max: 1, maxStepsPerCall: 20 })); every1.setGrid(g);
    const every3 = createParticleSim(opts({ max: 1, maxStepsPerCall: 20, trailEvery: 3 })); every3.setGrid(g);
    every1.step(9, 1); every3.step(9, 1);
    expect(every1.state.tCnt[0]).toBe(8);   // 9 步记 9 个点，环形缓冲只留 8 个
    expect(every3.state.tCnt[0]).toBe(3);
  });

  it("30Hz 一次推进两步，位移和彗尾点数与 60Hz 一致", () => {
    const g = constGrid(1, 0);
    const a = createParticleSim(opts()); a.setGrid(g);
    const b = createParticleSim(opts()); b.setGrid(g);
    for (let i = 0; i < 30; i++) a.step(1, 50);
    for (let i = 0; i < 15; i++) b.step(2, 50);
    expect(meanLon(b, 50)).toBeCloseTo(meanLon(a, 50), 6);
    expect(b.state.tCnt[0]).toBe(a.state.tCnt[0]);
  });

  it("单次调用最多推进 maxStepsPerCall 步，防止切回标签页后粒子瞬移", () => {
    const g = constGrid(1, 0);
    const s = createParticleSim(opts({ maxStepsPerCall: 3 })); s.setGrid(g);
    expect(s.step(1000, 50)).toBe(3);
    expect(s.step(0.4, 50)).toBe(0);
  });

  it("只推进前 active 个粒子，其余保持不动", () => {
    const g = constGrid(1, 0);
    const s = createParticleSim(opts()); s.setGrid(g);
    const before = Float64Array.from(s.state.pLon);
    s.step(5, 10);
    for (let i = 10; i < 50; i++) expect(s.state.pLon[i]).toBe(before[i]);
    expect(s.state.pLon[0]).not.toBe(before[0]);
  });

  it("按纬度修正经度位移：同样的东向风在高纬度经度变化更大", () => {
    const g: FieldGrid = { ...constGrid(1, 0), bbox: [0, -80, 100, 80] };
    const s = createParticleSim(opts({ max: 2 })); s.setGrid(g);
    s.state.pLat[0] = 0; s.state.pLat[1] = 60; s.state.pLon[0] = s.state.pLon[1] = 5;
    s.step(1, 2);
    const d0 = s.state.pLon[0] - 5, d1 = s.state.pLon[1] - 5;
    expect(d1 / d0).toBeCloseTo(2, 1);
  });

  it("超出网格范围或寿命耗尽的粒子被重新撒回网格内、彗尾清空", () => {
    const g = constGrid(1, 0);
    const s = createParticleSim(opts({ max: 20, lifeFrames: 5 })); s.setGrid(g);
    for (let i = 0; i < 40; i++) s.step(1, 20);
    for (let i = 0; i < 20; i++) {
      expect(s.state.pLon[i]).toBeGreaterThanOrEqual(0);
      expect(s.state.pLon[i]).toBeLessThanOrEqual(10);
    }
  });

  it("blocked（陆地）：出生点避开陆地，粒子一旦走进陆地立刻重生，彗尾点从不落在陆地上", () => {
    const g = constGrid(1, 0);                       // 一直向东吹，会撞上 lon>8 的"陆地"（占视野 20%）
    const land = (lon: number) => lon > 8;
    const s = createParticleSim(opts({ max: 200, blocked: land, speedBase: 0.01 }));
    s.setGrid(g);
    for (let i = 0; i < 200; i++) expect(land(s.state.pLon[i])).toBe(false);
    for (let step = 0; step < 100; step++) {
      s.step(1, 200);
      for (let i = 0; i < 200; i++) {
        expect(land(s.state.pLon[i])).toBe(false);
        for (let k = 0; k < s.state.tCnt[i]; k++) expect(land(s.state.tLon[i * 8 + k])).toBe(false);
      }
    }
  });

  it("整个视野都是陆地时不会死循环：出生重试次数有限，粒子照常存在但不会留下彗尾", () => {
    const g = constGrid(1, 0);
    const s = createParticleSim(opts({ max: 20, blocked: () => true }));
    s.setGrid(g);
    for (let i = 0; i < 10; i++) s.step(1, 20);
    for (let i = 0; i < 20; i++) expect(s.state.tCnt[i]).toBeLessThan(2);
  });

  it("记录每个粒子当前位置的场强，供按速度着色", () => {
    const g = grid([3, 3, 3, 3], [4, 4, 4, 4]);
    const s = createParticleSim(opts()); s.setGrid(g);
    s.step(1, 50);
    expect(s.state.mag[0]).toBeCloseTo(5);
  });
});

describe("createBudget", () => {
  const make = () => createBudget({ min: 100, max: 1000, budgetMs: 8, window: 4 });

  it("初始为最大粒子数；持续超预算时按比例降到下限而不再更低", () => {
    const b = make();
    expect(b.count).toBe(1000);
    for (let i = 0; i < 4 * 30; i++) b.record(20);
    expect(b.count).toBe(100);
  });

  it("耗时远低于预算时逐步恢复，但不超过上限", () => {
    const b = make();
    for (let i = 0; i < 4 * 30; i++) b.record(20);
    for (let i = 0; i < 4 * 80; i++) b.record(1);
    expect(b.count).toBe(1000);
  });

  it("耗时落在预算附近时保持不变（不抖动）", () => {
    const b = make();
    for (let i = 0; i < 4 * 3; i++) b.record(20);
    const c = b.count;
    for (let i = 0; i < 4 * 20; i++) b.record(6);
    expect(b.count).toBe(c);
  });
});
