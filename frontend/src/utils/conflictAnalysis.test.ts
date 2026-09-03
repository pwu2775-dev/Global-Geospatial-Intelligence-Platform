import { describe, expect, it } from "vitest";
import { computeCpaTcpa, findConvergingPairs, type ConflictTarget } from "./conflictAnalysis";

const target = (id: string, lat: number, lon: number, speedMs: number, courseDeg: number): ConflictTarget => ({
  id, label: id, lat, lon, speedMs, courseDeg,
});

describe("computeCpaTcpa", () => {
  it("finds CPA=0 and correct TCPA for a head-on collision course", () => {
    // B 位于 A 正东 2000m，两者相向而行，各 10 m/s → 100s 后在原点相撞
    const a = target("A", 0, 0, 10, 90);           // 向东
    const b = target("B", 0, 2000 / 111320, 10, 270); // 向西，朝 A 而来

    const result = computeCpaTcpa(a, b);

    expect(result).not.toBeNull();
    expect(result!.cpaMeters).toBeCloseTo(0, 1);
    expect(result!.tcpaSeconds).toBeCloseTo(100, 1);
  });

  it("returns tcpaSeconds=null and CPA=当前距离 for parallel same-course-same-speed targets", () => {
    // 相对速度为零：两者始终保持当前间距同步移动
    const a = target("A", 0, 0, 10, 0);
    const b = target("B", 0, 500 / 111320, 10, 0);

    const result = computeCpaTcpa(a, b);

    expect(result!.tcpaSeconds).toBeNull();
    expect(result!.cpaMeters).toBeCloseTo(500, 1);
  });

  it("returns a negative TCPA when targets are already diverging", () => {
    // A 向东远离、B 在 A 正西 1000m 处向西远离 —— 50s 前刚好擦肩而过，现在正在拉开
    const a = target("A", 0, 0, 10, 90);
    const b = target("B", 0, -1000 / 111320, 10, 270);

    const result = computeCpaTcpa(a, b);

    expect(result!.tcpaSeconds).toBeCloseTo(-50, 1);
  });

  it("returns null when speed or course is missing/non-finite", () => {
    const a = target("A", 0, 0, NaN, 90);
    const b = target("B", 0, 0.01, 10, 270);
    expect(computeCpaTcpa(a, b)).toBeNull();
  });
});

describe("findConvergingPairs", () => {
  it("keeps only pairs converging within the CPA/TCPA thresholds, sorted by CPA ascending", () => {
    const collision = [
      target("A", 0, 0, 10, 90),
      target("B", 0, 2000 / 111320, 10, 270),
    ];
    const parallel = target("C", 0, 5000 / 111320, 10, 0); // 与任何人都不收敛
    const targets = [...collision, parallel];

    const pairs = findConvergingPairs(targets, { maxCpaMeters: 200, maxTcpaSeconds: 600 });

    expect(pairs).toHaveLength(1);
    expect([pairs[0].a.id, pairs[0].b.id].sort()).toEqual(["A", "B"]);
    expect(pairs[0].cpaMeters).toBeCloseTo(0, 1);
  });

  it("excludes already-diverging pairs (negative TCPA) even if CPA is small", () => {
    const targets = [
      target("A", 0, 0, 10, 90),
      target("B", 0, -1000 / 111320, 10, 270),
    ];

    const pairs = findConvergingPairs(targets, { maxCpaMeters: 200, maxTcpaSeconds: 600 });

    expect(pairs).toHaveLength(0);
  });

  it("respects the output limit while still finding the closest pairs first", () => {
    // 三组各自独立的收敛目标对，彼此相距很远，CPA 依次增大
    const targets: ConflictTarget[] = [];
    const offsets = [1000, 3000, 6000]; // 三组收敛间距递增 → CPA 递增
    offsets.forEach((offset, i) => {
      const baseLon = i * 0.5; // 组间彼此拉开，避免互相干扰
      targets.push(target(`A${i}`, 0, baseLon, 10, 90));
      targets.push(target(`B${i}`, 0, baseLon + offset / 111320, 10, 270));
    });

    const pairs = findConvergingPairs(targets, { maxCpaMeters: 50, maxTcpaSeconds: 600, limit: 2 });

    // CPA 对三组都约等于 0（对称迎头相撞几何一致），此时按 TCPA 次序区分：
    // 间距最小的一组最先相遇，理应排在最前面。
    expect(pairs).toHaveLength(2);
    expect(pairs[0].tcpaSeconds).toBeCloseTo(50, 1);
    expect(pairs[1].tcpaSeconds).toBeCloseTo(150, 1);
  });
});
