import { describe, it, expect } from "vitest";
import { analyzeRain, adminKm, cumulativeKm, mergeWaters, flowChain, kindZh, type Coord3 } from "./rainAnalysis";

// 沿赤道向东，每 0.01°≈1.11 km，高程线性下降
const line = (n: number, drop: (i: number) => number): Coord3[] => Array.from({ length: n }, (_, i) => [i * 0.01, 0, drop(i)] as Coord3);

describe("rainAnalysis", () => {
  it("累计里程与直线距离；直线路径曲折度≈1", () => {
    const c = line(11, (i) => 1000 - i * 50);
    const a = analyzeRain(c)!;
    expect(a.totalKm).toBeCloseTo(11.12, 1);
    expect(a.sinuosity).toBeCloseTo(1, 2);
    expect(a.dropM).toBe(500);
    expect(a.avgSlopePct).toBeCloseTo(4.5, 0);
  });

  it("坡度分级占比合计为 1，陡坡被识别", () => {
    // 前半段每 1.11 km 降 300 m（27%），后半段几乎平
    const c = line(21, (i) => (i < 10 ? 2000 - i * 300 : -1000 + (i - 10) * 0));
    const a = analyzeRain(c)!;
    expect(a.slopeClasses.reduce((s, x) => s + x.share, 0)).toBeCloseTo(1, 5);
    expect(a.slopeClasses[0].share).toBeGreaterThan(0.4);
    expect(a.slopeClasses[3].share).toBeGreaterThan(0.3);
    expect(a.maxSlope!.pct).toBeGreaterThan(20);
  });

  it("海拔带占比合计为 1，且高程从高到低依次落入各带", () => {
    const a = analyzeRain(line(21, (i) => 1500 - i * 75))!;
    expect(a.bands.reduce((s, x) => s + x.share, 0)).toBeCloseTo(1, 5);
    expect(a.bands[0].share).toBeGreaterThan(0.2);
    expect(a.bands[3].share).toBeGreaterThan(0);
  });

  it("上坡（穿越洼地）按 0 坡度处理，不出现负坡", () => {
    const a = analyzeRain(line(6, (i) => [10, 8, 12, 9, 5, 0][i]))!;
    expect(a.slopeClasses.every((s) => s.km >= 0)).toBe(true);
  });

  it("点数不足返回 null", () => { expect(analyzeRain([[0, 0, 1]])).toBeNull(); });

  it("adminKm 取最近路径点的里程", () => {
    const c = line(11, () => 10);
    const cum = cumulativeKm(c);
    const r = adminKm([{ name: "A", lon: 0.0, lat: 0 }, { name: "B", lon: 0.1, lat: 0.001 }], c, cum);
    expect(r[0].km).toBe(0);
    expect(r[1].km).toBeCloseTo(cum[10], 3);
  });

  it("mergeWaters 合并同名并按起点排序；flowChain 连接", () => {
    const m = mergeWaters([
      { name: "乙", kind: "river", from_km: 5, to_km: 6 },
      { name: "甲", kind: "stream", from_km: 1, to_km: 2 },
      { name: "乙", kind: "river", from_km: 8, to_km: 9 },
    ]);
    expect(m).toEqual([{ name: "甲", kind: "stream", from_km: 1, to_km: 2 }, { name: "乙", kind: "river", from_km: 5, to_km: 9 }]);
    expect(flowChain(m)).toBe("甲 → 乙");
    expect(kindZh("reservoir")).toBe("水库");
    expect(kindZh("x")).toBe("水系");
  });
});
