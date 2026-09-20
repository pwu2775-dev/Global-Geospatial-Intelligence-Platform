import { describe, expect, it } from "vitest";
import { computeThermal } from "./model";
import { makeSyntheticInputs } from "./fixtures";
import { DEFAULT_SCENARIO, HOURS, type ScenarioParams, type ThermalInputs } from "./types";

const run = (inp: ThermalInputs, sc: Partial<ScenarioParams> = {}) =>
  computeThermal(inp, { ...DEFAULT_SCENARIO, ...sc });
const clone = (x: ThermalInputs): ThermalInputs => JSON.parse(JSON.stringify(x));
const argmax = (a: number[]) => a.indexOf(Math.max(...a));
const nonNull = (a: (number | null)[]) => a.filter((v): v is number => v !== null);
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const NIGHT = [0, 1, 2, 3, 4, 22, 23];

function clearCalm(inp: ThermalInputs): ThermalInputs {
  inp.meteo.cloud = new Array(HOURS).fill(0);
  inp.meteo.wind_speed = new Array(HOURS).fill(0.3);
  return inp;
}

/** 全部格相同的均匀输入（无水、无地形、无海拔差） */
function uniform(cols = 9, rows = 9): ThermalInputs {
  const inp = makeSyntheticInputs(cols, rows);
  const F = inp.factors;
  const n = cols * rows;
  const fill = (a: number[], v: number) => { for (let i = 0; i < n; i++) a[i] = v; };
  fill(F.impervious, 0.6); fill(F.tree, 0.3); fill(F.grass_crop, 0.1); fill(F.bare, 0);
  fill(F.water_sea, 0); fill(F.water_lake, 0); fill(F.water_river, 0);
  fill(F.road_density, 0.5); fill(F.industrial, 0.2); fill(F.pop_index, 0.6);
  fill(F.dist_water_km, 0); fill(F.bearing_to_water_deg, 0); fill(F.water_kind_nearest, 0);
  fill(F.river_corridor, 0); fill(F.elev_m, 0);
  return inp;
}
const setCell = (inp: ThermalInputs, i: number, v: Partial<Record<keyof ThermalInputs["factors"], number>>) => {
  for (const [k, val] of Object.entries(v)) inp.factors[k as keyof ThermalInputs["factors"]][i] = val as number;
};

/** 海在西侧（bearing 270），water_sea 置 0 以隔离出纯海风分量；向岸 = 向东 */
function breeze(cols = 12): ThermalInputs {
  const inp = uniform(cols, cols);
  const n = cols * cols;
  for (let i = 0; i < n; i++) {
    inp.factors.water_kind_nearest[i] = 1;
    inp.factors.dist_water_km[i] = ((i % cols) + 0.5) * 0.5;
    inp.factors.bearing_to_water_deg[i] = 270;
  }
  inp.meteo.sst = new Array(HOURS).fill(20);
  inp.meteo.wind_speed = new Array(HOURS).fill(0);
  return inp;
}

describe("computeThermal", () => {
  it("(1) 每小时 anom 逐格均值为 0，contrib 四项之和 = anom，temp = ta + anom", () => {
    const inp = makeSyntheticInputs(12, 12);
    const r = run(inp);
    for (let h = 0; h < HOURS; h++) {
      let m = 0;
      for (let i = 0; i < r.nCells; i++) {
        m += r.anom[h][i];
        const sum = r.contrib.surface[h][i] + r.contrib.water[h][i]
          + r.contrib.anthro[h][i] + r.contrib.terrain[h][i];
        expect(Math.abs(sum - r.anom[h][i])).toBeLessThan(1e-4);
        expect(Math.abs(r.temp[h][i] - (r.ta[h] + r.anom[h][i]))).toBeLessThan(1e-4);
      }
      expect(Math.abs(m / r.nCells)).toBeLessThan(1e-4);
    }
    expect(r.ta).toEqual(inp.meteo.temperature_2m);
    // 情景改变后守恒仍成立
    const r2 = run(inp, { green_delta: 0.3, water_mult: 2, anthro_mult: 1.5, wind_mult: 2 });
    for (let h = 0; h < HOURS; h++) {
      let m = 0;
      for (let i = 0; i < r2.nCells; i++) m += r2.anom[h][i];
      expect(Math.abs(m / r2.nCells)).toBeLessThan(1e-4);
    }
  });

  const cellsOf = (inp: ThermalInputs) => ({
    imp: argmax(inp.factors.impervious),
    tree: argmax(inp.factors.tree),
  });

  it("(2) 晴朗静风夜里 impervious 格比 tree 格更暖", () => {
    const inp = clearCalm(makeSyntheticInputs(12, 12));
    const { imp, tree } = cellsOf(inp);
    const r = run(inp);
    for (const h of NIGHT) expect(r.temp[h][imp]).toBeGreaterThan(r.temp[h][tree]);
  });

  it("(3) 正午 tree 格比 impervious 格更凉", () => {
    const inp = makeSyntheticInputs(12, 12);
    const { imp, tree } = cellsOf(inp);
    const r = run(inp);
    for (const h of [12, 13, 14]) expect(r.temp[h][tree]).toBeLessThan(r.temp[h][imp]);
  });

  it("(4) 仅增大 wind_mult，夜间热岛强度下降", () => {
    const inp = makeSyntheticInputs(12, 12);
    const weak = run(inp, { wind_mult: 0.25 });
    const strong = run(inp, { wind_mult: 3 });
    for (const h of NIGHT) {
      expect(weak.uhi[h]).not.toBeNull();
      expect(weak.uhi[h]!).toBeGreaterThan(strong.uhi[h]!);
    }
  });

  describe("(5) 情景参数单调", () => {
    const inp = makeSyntheticInputs(12, 12);
    const uhiMean = (sc: Partial<ScenarioParams>) => mean(nonNull(run(inp, sc).uhi));
    it("green_delta 增大 → 热岛下降（增绿侧；减绿侧会把公园也硬化而缩小对比，见报告）", () => {
      const a = uhiMean({}), b = uhiMean({ green_delta: 0.2 }), c = uhiMean({ green_delta: 0.5 });
      expect(a).toBeGreaterThan(b);
      expect(b).toBeGreaterThan(c);
    });
    it("albedo_delta 增大 → 热岛下降", () => {
      const a = uhiMean({ albedo_delta: -0.15 }), b = uhiMean({}), c = uhiMean({ albedo_delta: 0.15 });
      expect(a).toBeGreaterThan(b);
      expect(b).toBeGreaterThan(c);
    });
    it("anthro_mult 增大 → 热岛上升", () => {
      const a = uhiMean({ anthro_mult: 0 }), b = uhiMean({}), c = uhiMean({ anthro_mult: 2 });
      expect(a).toBeLessThan(b);
      expect(b).toBeLessThan(c);
    });
    it("water_mult 增大 → 水面格白天更凉", () => {
      const river = 6 * 12 + 8; // 河列 col 8
      const t = (m: number) => run(inp, { water_mult: m }).temp[14][river];
      expect(t(2)).toBeLessThan(t(1));
      expect(t(1)).toBeLessThan(t(0));
    });
    it("sst_delta 增大 → 海岸格更暖", () => {
      const sea = uniform(12, 12);
      for (let r = 0; r < 12; r++) {
        setCell(sea, r * 12, { water_sea: 1, impervious: 0, tree: 0, grass_crop: 0 });
      }
      sea.meteo.sst = new Array(HOURS).fill(20);
      const coast = 5 * 12;
      for (const h of [3, 14]) {
        const t = (d: number) => run(sea, { sst_delta: d }).temp[h][coast];
        expect(t(3)).toBeGreaterThan(t(0));
        expect(t(0)).toBeGreaterThan(t(-3));
      }
    });
  });

  it("(6) 温度梯度风指向暖侧；均匀输入下局地风与上升气流为 0", () => {
    const flat = uniform(11, 11);
    const rf = run(flat);
    for (let h = 0; h < HOURS; h++) {
      for (let i = 0; i < rf.nCells; i++) {
        expect(Math.abs(rf.localU[h][i])).toBeLessThan(1e-6);
        expect(Math.abs(rf.localV[h][i])).toBeLessThan(1e-6);
        expect(Math.abs(rf.updraft[h][i])).toBeLessThan(1e-6);
        expect(Math.abs(rf.anom[h][i])).toBeLessThan(1e-6);
      }
    }

    const hot = uniform(11, 11);
    hot.meteo.wind_speed = new Array(HOURS).fill(0);
    const c = 5 * 11 + 5;
    setCell(hot, c, { impervious: 1, tree: 0, grass_crop: 0 });
    const r = run(hot);
    const h = 14;
    expect(r.anom[h][c]).toBeGreaterThan(0);
    expect(r.localU[h][5 * 11 + 7]).toBeLessThan(0); // 东侧 → 吹向西（暖侧）
    expect(r.localU[h][5 * 11 + 3]).toBeGreaterThan(0); // 西侧 → 吹向东
    expect(r.localV[h][3 * 11 + 5]).toBeLessThan(0); // 北侧（row 小）→ 吹向南
    expect(r.localV[h][7 * 11 + 5]).toBeGreaterThan(0); // 南侧 → 吹向北
    expect(r.updraft[h][c]).toBeGreaterThan(0); // 辐合 → 上升
    expect(r.circulation.maxUpdraft[h]).toBeGreaterThan(0);
  });

  it("(7) 水体白天比硬化格凉、夜间比硬化格暖，且与传入 SST 挂钩", () => {
    const inp = uniform(4, 4);
    for (let i = 1; i < 16; i++) setCell(inp, i, { impervious: 1, tree: 0, grass_crop: 0 });
    setCell(inp, 0, { impervious: 0, tree: 0, grass_crop: 0, water_lake: 1, water_kind_nearest: 2 });
    const r = run(inp);
    expect(r.temp[14][0]).toBeLessThan(r.temp[14][5]);
    expect(r.temp[3][0]).toBeGreaterThan(r.temp[3][5]);

    // 海：SST 数组变化改变结果
    const sea = uniform(4, 4);
    setCell(sea, 0, { impervious: 0, tree: 0, grass_crop: 0, water_sea: 1, water_kind_nearest: 1 });
    sea.meteo.sst = new Array(HOURS).fill(18);
    const warm = clone(sea); warm.meteo.sst = new Array(HOURS).fill(26);
    expect(run(warm).temp[14][0]).toBeGreaterThan(run(sea).temp[14][0]);
    // sst 为 null 时退回 air_mean_72h（与 sst 全等于 air_mean_72h 一致）
    const nul = clone(sea); nul.meteo.sst = null;
    const eq = clone(sea); eq.meteo.sst = new Array(HOURS).fill(eq.meteo.air_mean_72h);
    expect(run(nul).temp[14][0]).toBeCloseTo(run(eq).temp[14][0], 5);
  });

  describe("(8) 海风", () => {
    it("向岸风随 dist_water_km 衰减", () => {
      const inp = breeze();
      const r = run(inp);
      const h = 14, row = 5 * 12;
      const near = r.localU[h][row + 2], far = r.localU[h][row + 9];
      expect(near).toBeGreaterThan(far);
      expect(far).toBeGreaterThan(0); // 向东 = 向岸
      const dNear = inp.factors.dist_water_km[row + 2], dFar = inp.factors.dist_water_km[row + 9];
      expect(far / near).toBeCloseTo(Math.exp(-(dFar - dNear) / 15), 3);
      expect(Math.abs(r.localV[h][row + 2])).toBeLessThan(1e-6);
    });
    it("强离岸环境风（>5 m/s）把海风抑制为 0；顺岸风与弱离岸风不至于清零", () => {
      const off = breeze();
      off.meteo.wind_speed = new Array(HOURS).fill(6);
      off.meteo.wind_dir = new Array(HOURS).fill(90); // 来自东 = 吹向西 = 离岸
      const r = run(off);
      for (let i = 0; i < r.nCells; i++) expect(Math.abs(r.localU[14][i])).toBeLessThan(1e-9);

      const on = clone(off); on.meteo.wind_dir = new Array(HOURS).fill(270); // 向岸环境风不抑制
      expect(run(on).localU[14][5 * 12 + 2]).toBeGreaterThan(0);

      const weak = clone(off); weak.meteo.wind_speed = new Array(HOURS).fill(2);
      const calm = breeze();
      const a = run(weak).localU[14][5 * 12 + 2], b = run(calm).localU[14][5 * 12 + 2];
      expect(a).toBeGreaterThan(0);
      expect(a).toBeLessThan(b);
    });
    it("总风 = 环境风 + 局地风（wind_dir 为来向）", () => {
      const inp = breeze();
      inp.meteo.wind_speed = new Array(HOURS).fill(3);
      inp.meteo.wind_dir = new Array(HOURS).fill(270); // 西风 → 吹向东：u = +3
      const r = run(inp);
      const i = 5 * 12 + 4;
      expect(r.windU[14][i] - r.localU[14][i]).toBeCloseTo(3, 4);
      expect(r.windV[14][i] - r.localV[14][i]).toBeCloseTo(0, 4);
    });
  });

  it("(9) 河岸廊道格的热岛更弱", () => {
    const inp = uniform(9, 9);
    const A = 4 * 9 + 4, B = 4 * 9 + 2;
    setCell(inp, A, {
      impervious: 0.42, tree: 0.21, grass_crop: 0.07, water_river: 0.3, river_corridor: 1,
    });
    const r = run(inp);
    // 白天（10–17 时）廊道格比同环境的无水格更凉；夜间河水偏暖，故不以全日峰值比较
    const day = (i: number) => mean([10, 11, 12, 13, 14, 15, 16, 17].map((h) => r.anom[h][i]));
    expect(day(A)).toBeLessThan(day(B));
    expect(r.temp[14][A]).toBeLessThan(r.temp[14][B]);
  });

  it("(9b) 河岸廊道通风增益：除 river_corridor 外相同的高硬化格，anom 全天不高于对照", () => {
    const inp = uniform(9, 9);
    const A = 4 * 9 + 4, B = 4 * 9 + 2;
    for (const i of [A, B]) setCell(inp, i, { impervious: 0.9, tree: 0.1, grass_crop: 0 });
    setCell(inp, A, { river_corridor: 1 });
    const r = run(inp);
    let strict = false;
    for (let h = 0; h < HOURS; h++) {
      // 用带符号 anom 比较：廊道格相对区域均值可能被压到负值（比均值更凉），|anom| 会误判
      const a = r.anom[h][A], b = r.anom[h][B];
      expect(a).toBeLessThanOrEqual(b + 1e-6);
      if (a < b - 1e-4) strict = true;
    }
    expect(strict).toBe(true);
  });

  it("(10) 高海拔格更凉", () => {
    const inp = uniform(9, 9);
    const H = 4 * 9 + 4, L = 4 * 9 + 6;
    setCell(inp, H, { elev_m: 300 });
    const r = run(inp);
    for (let h = 0; h < HOURS; h++) expect(r.temp[h][H]).toBeLessThan(r.temp[h][L]);
  });

  it("坡风：白天上坡（沿海拔上升方向）、夜间下坡", () => {
    const inp = uniform(9, 9);
    inp.meteo.wind_speed = new Array(HOURS).fill(0);
    for (let i = 0; i < 81; i++) inp.factors.elev_m[i] = (i % 9) * 40; // 向东升高
    const r = run(inp);
    const i = 4 * 9 + 4;
    expect(r.localU[13][i]).toBeGreaterThan(0);
    expect(r.localU[2][i]).toBeLessThan(0);
  });

  it("输出形状与摘要字段", () => {
    const inp = makeSyntheticInputs(12, 12);
    const r = run(inp);
    expect(r.temp).toHaveLength(HOURS);
    expect(r.temp[0]).toHaveLength(144);
    expect(r.summary.uhiPeak).not.toBeNull();
    expect(r.summary.hottest.temp).toBeGreaterThan(r.summary.coolest.temp);
    expect(r.summary.taRange).toBeCloseTo(12, 5);
    expect(r.classMean.water.some((v) => v !== null)).toBe(true); // 夹具有河
    expect(r.classMean.bare.every((v) => v === null)).toBe(true); // 无裸地
    const noImp = uniform(6, 6);
    noImp.factors.impervious.fill(0.05);
    expect(run(noImp).uhi.every((v) => v === null)).toBe(true); // 无高硬化格 → 无对照
  });

  it("不修改输入对象", () => {
    const inp = makeSyntheticInputs(12, 12);
    inp.meteo.sst = new Array(HOURS).fill(20);
    const before = JSON.stringify(inp);
    run(inp, { green_delta: 0.4, water_mult: 2, albedo_delta: 0.1, sst_delta: 2 });
    expect(JSON.stringify(inp)).toBe(before);
  });

  it("40×40 全量计算 < 200 ms", () => {
    const inp = makeSyntheticInputs(40, 40);
    inp.meteo.sst = new Array(HOURS).fill(20);
    run(inp); // 预热 JIT
    const t0 = performance.now();
    run(inp, { green_delta: 0.2 });
    const dt = performance.now() - t0;
    expect(dt).toBeLessThan(200);
  });
});
