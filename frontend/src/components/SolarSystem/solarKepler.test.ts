import { describe, expect, it } from "vitest";
import { AU_KM, elementOrbitAu, elementOrbitLocalAu, elementPositionAu, jdFromMs, solveElliptic, solveHyperbolic, type OrbitElements } from "./solarKepler";
import { elementBodiesFromCatalog, shortName } from "./solarElementBodies";
import { galacticOf, raDecToUnit } from "./solarSky";
import { describeSeparation } from "./SolarTools";
import { formatLightTime, missionDays, rangeAt, rangeFromSamples, voyagerBasis } from "./VoyagerHero";

// JPL SBDB 的谷神星根数（历元 JD 2461200.5），与后端快照一致。
const CERES: OrbitElements = { frame: "ECLIPJ2000", center: 10, epoch_jd: 2461200.5, e: 0.07969229514816586, q_au: 2.545159361382861,
  i: 10.58802780183462, om: 80.24862682043221, w: 73.29421453021587, tp_jd: 2461599.841466614, period_days: 1679.853119758983 };
const IO: OrbitElements = { frame: "ICRF", center: 599, epoch_jd: 2461406.5, e: 0.004, i: 25.5, om: 358.1, a_km: 421_800, varpi: 233.4, l0: 120, n_deg_day: 203.4889 };

describe("开普勒传播", () => {
  it("开普勒方程的解满足原方程（椭圆与双曲线）", () => {
    for (const [m, e] of [[0.3, 0.1], [2.9, 0.7], [-1.2, 0.97], [6.1, 0.3]] as const) {
      const ecc = solveElliptic(m, e);
      const wrapped = Math.atan2(Math.sin(m), Math.cos(m));
      expect(ecc - e * Math.sin(ecc)).toBeCloseTo(wrapped, 9);
    }
    for (const [m, e] of [[0.5, 1.2], [-40, 6.1], [300, 3.3]] as const) {
      const h = solveHyperbolic(m, e);
      expect(e * Math.sinh(h) - h).toBeCloseTo(m, 6);
    }
  });

  it("UTC 毫秒换算儒略日", () => {
    expect(jdFromMs(Date.UTC(2000, 0, 1, 12))).toBeCloseTo(2451545.0, 6);
  });

  it("谷神星在近日点时刻的日心距等于 q，且始终落在 [q, Q] 之间", () => {
    const peri = elementPositionAu(CERES, CERES.tp_jd!)!;
    expect(Math.hypot(...peri)).toBeCloseTo(CERES.q_au!, 6);
    const aphelion = (CERES.q_au! * (1 + CERES.e)) / (1 - CERES.e);
    for (let d = 0; d < 1700; d += 97) {
      const r = Math.hypot(...elementPositionAu(CERES, CERES.epoch_jd + d)!);
      expect(r).toBeGreaterThanOrEqual(CERES.q_au! - 1e-6);
      expect(r).toBeLessThanOrEqual(aphelion + 1e-6);
    }
  });

  it("一个周期后回到原位；黄道系结果已转到赤道系", () => {
    const a = elementPositionAu(CERES, CERES.epoch_jd)!;
    const b = elementPositionAu(CERES, CERES.epoch_jd + CERES.period_days!)!;
    for (let k = 0; k < 3; k++) expect(b[k]).toBeCloseTo(a[k], 4);
    // 倾角 10.6° 的轨道在黄道系里 |z| 不超过 r·sin(i)≈0.55 AU；转到赤道系后会超过它。
    let maxZ = 0;
    for (let d = 0; d < 1680; d += 20) maxZ = Math.max(maxZ, Math.abs(elementPositionAu(CERES, CERES.epoch_jd + d)![2]));
    expect(maxZ).toBeGreaterThan(0.6);
  });

  it("卫星平根数：轨道半径接近半长轴，一个周期转回原位", () => {
    const p0 = elementPositionAu(IO, IO.epoch_jd)!;
    expect(Math.hypot(...p0) * AU_KM).toBeGreaterThan(IO.a_km! * 0.99);
    expect(Math.hypot(...p0) * AU_KM).toBeLessThan(IO.a_km! * 1.01);
    const p1 = elementPositionAu(IO, IO.epoch_jd + 360 / IO.n_deg_day!)!;
    for (let k = 0; k < 3; k++) expect(p1[k] * AU_KM).toBeCloseTo(p0[k] * AU_KM, 0);
  });

  it("双曲线天体：近日点距离正确，轨道弧不超出给定范围", () => {
    const atlas: OrbitElements = { frame: "ECLIPJ2000", center: 10, epoch_jd: 2461340.5, e: 6.123467394525528, q_au: 1.351998619400212,
      i: 175.24, om: 323.03, w: 128.8, tp_jd: 2460977.941795881 };
    expect(Math.hypot(...elementPositionAu(atlas, atlas.tp_jd!)!)).toBeCloseTo(atlas.q_au!, 6);
    const arc = elementOrbitAu(atlas, 64, 90);
    expect(arc.length).toBe(65);
    expect(Math.max(...arc.map(p => Math.hypot(...p)))).toBeLessThanOrEqual(90.01);
  });

  it("椭圆轨道折线首尾闭合；根数不完整时返回空", () => {
    const ring = elementOrbitAu(CERES, 128);
    for (let k = 0; k < 3; k++) expect(ring[0][k]).toBeCloseTo(ring[ring.length - 1][k], 9);
    const broken = { frame: "ECLIPJ2000", center: 10, epoch_jd: 0, e: 0.1, i: 0, om: 0 } as OrbitElements;
    expect(elementPositionAu(broken, 0)).toBeNull();
    expect(elementOrbitAu(broken)).toEqual([]);
  });
});

describe("目录 → 根数目标", () => {
  it("只收带根数的数字 id 条目，日心目标排在卫星之前", () => {
    const bodies = elementBodiesFromCatalog([
      { id: 501, name: "木卫一 Io", type: "moon", parent_id: 599, elements: IO },
      { id: "cassini", name: "卡西尼号", type: "spacecraft" },
      { id: 399, name: "地球", type: "planet" },
      { id: 2000001, name: "谷神星 Ceres", type: "dwarf", elements: CERES, radius_km: 469.7 },
    ]);
    expect(bodies.map(b => b.id)).toEqual([2000001, 501]);
    expect(bodies[1].parentId).toBe(599);
    expect(bodies[0].name).toBe("谷神星");
  });
  it("短名保留纯外文与编号名称", () => {
    expect(shortName("木卫二 Europa")).toBe("木卫二");
    expect(shortName("2I/Borisov")).toBe("2I/Borisov");
    expect(shortName("67P/丘留莫夫–格拉西缅科")).toBe("67P/丘留莫夫–格拉西缅科");
  });
});

describe("天球与读数", () => {
  it("银心方向银纬为零，北银极银纬 90°", () => {
    const gc = galacticOf(...raDecToUnit(266.40499, -28.93617));
    expect(gc.b).toBeCloseTo(0, 3);
    expect(gc.toCenter).toBeCloseTo(0, 5);
    expect(galacticOf(...raDecToUnit(192.85948, 27.12825)).b).toBeCloseTo(Math.PI / 2, 5);
  });
  it("测距读数按量级选择单位", () => {
    expect(describeSeparation(384_400).km).toContain("384,400");
    expect(describeSeparation(384_400).light).toBe("1.28 秒");
    expect(describeSeparation(AU_KM).au).toBe("1.0000 AU");
    expect(describeSeparation(AU_KM).light).toBe("8 分 19 秒");
  });
  it("旅行者距离按径向速率线性推进，光行时格式稳定", () => {
    const range = rangeFromSamples(21_000_000_000, 21_000_000_000 + 3600 * 15, 0, 3_600_000);
    expect(range.rateKmS).toBeCloseTo(15, 9);
    expect(rangeAt(range, 10_000)).toBeCloseTo(21_000_000_150, 3);
    expect(formatLightTime(299_792.458 * 3723)).toBe("1 小时 02 分 03 秒");
    expect(missionDays("1977-08-20", Date.UTC(1977, 7, 21, 12))).toBe(1);
  });
  it("旅行者画面里天线背对航向：开口方向与星尘掠过方向一致（向左、朝镜头）", () => {
    for (const t of [0, 3.7, 20]) {
      const { x, y, z } = voyagerBasis(t);
      expect(y[0]).toBeLessThan(-0.45);
      expect(y[2]).toBeLessThan(0);
      // 正交单位基
      for (const v of [x, y, z]) expect(Math.hypot(...v)).toBeCloseTo(1, 6);
      expect(x[0] * y[0] + x[1] * y[1] + x[2] * y[2]).toBeCloseTo(0, 6);
      expect(z[0] * y[0] + z[1] * y[1] + z[2] * y[2]).toBeCloseTo(0, 6);
    }
  });
});

describe("elementOrbitLocalAu", () => {
  const eris: OrbitElements = { frame: "ECLIPJ2000", center: 10, epoch_jd: 2461000.5, e: 0.438, i: 44, om: 36, q_au: 38.2, w: 151, tp_jd: 2545000 };
  const dist = (p: number[], path: number[][]) => {
    let best = Infinity;
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1];
      const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
      const t = Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / ((ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2) || 1)));
      best = Math.min(best, Math.hypot(a[0] + ab[0] * t - p[0], a[1] + ab[1] * t - p[1], a[2] + ab[2] * t - p[2]));
    }
    return best;
  };
  it("当前位置落在局部加密折线上（误差远小于整圈均匀取样）", () => {
    const jd = 2461346.5;
    const p = elementPositionAu(eris, jd)!;
    const local = elementOrbitLocalAu(eris, jd)!;
    const uniform = elementOrbitAu(eris, 3000);
    expect(dist(p, local) * 1e8).toBeLessThan(1);          // < 1 场景单位
    expect(dist(p, local)).toBeLessThanOrEqual(dist(p, uniform));
  });
  it("卫星平根数不走局部轨道", () => {
    expect(elementOrbitLocalAu({ ...eris, a_km: 1e6, l0: 1, n_deg_day: 10 }, 2461346.5)).toBeNull();
  });
});
