import { describe, expect, it } from "vitest";
import {
  bowShockR, bowShockStandoff, dipoleAxisIcrf, dipoleFieldLine, dynamicPressure, footprintMlat, geoExposures, magnetoAt, magnetoSeries,
  plasmapauseL, shue, shueR,
} from "./magnetosphere";

describe("magnetosphere", () => {
  it("动压：n = 5 cm⁻³、v = 400 km/s 约 1.34 nPa", () => {
    expect(dynamicPressure(5, 400)).toBeCloseTo(1.338, 3);
  });

  it("Shue 1998：Dp = 2 nPa、Bz = 0 时 r0 ≈ 10.25 Re、α ≈ 0.590；强压缩时进入 GEO 以内", () => {
    const m = shue(2, 0);
    expect(m.r0).toBeCloseTo(10.25, 1);
    expect(m.alpha).toBeCloseTo(0.5896, 3);
    expect(shueR(m, 0)).toBeCloseTo(m.r0, 9);
    expect(shueR(m, Math.PI / 2)).toBeCloseTo(m.r0 * 2 ** m.alpha, 9);    // 晨昏侧更宽
    expect(shue(30, -30).r0).toBeLessThan(6.62);                          // 加农暴量级：压入 GEO
  });

  it("弓激波在磁层顶外约 1.29 倍；圆锥曲线日下点一致", () => {
    expect(bowShockStandoff(10) / 10).toBeCloseTo(1.29, 2);
    expect(bowShockR(13, 0)).toBeCloseTo(13, 9);
    expect(bowShockR(13, Math.PI * 0.95)).toBeNull();
  });

  it("等离子体层顶与足点纬度", () => {
    expect(plasmapauseL(0)).toBeCloseTo(5.6, 9);
    expect(plasmapauseL(9)).toBeCloseTo(1.46 < 1.5 ? 1.5 : 1.46, 2);
    expect(footprintMlat(4)).toBeCloseTo(60, 6);
    expect(footprintMlat(1)).toBe(0);
  });

  it("偶极场线两端落在地表（r = 1），赤道处 r = L", () => {
    const line = dipoleFieldLine(4, 0, 41);
    const r = (p: number[]) => Math.hypot(p[0], p[1], p[2]);
    expect(r(line[0])).toBeCloseTo(1, 9);
    expect(r(line[40])).toBeCloseTo(1, 9);
    expect(r(line[20])).toBeCloseTo(4, 9);
  });

  it("磁轴相对地球自转轴约倾斜 9°", () => {
    const a = dipoleAxisIcrf(Date.UTC(2024, 4, 10));
    expect(Math.acos(a[2]) * 180 / Math.PI).toBeCloseTo(9.2, 1);
  });

  it("序列：24 小时最大 Kp、GEO 暴露时段合并", () => {
    const h = (k: number) => new Date(Date.UTC(2024, 4, 10, k)).toISOString().replace(".000", "");
    const rows = [
      { time: h(0), speed: 400, density: 5, bz: 0, kp: 2 },
      { time: h(1), speed: 900, density: 40, bz: -40, kp: 9 },
      { time: h(2), speed: 900, density: 40, bz: -40, kp: null },
      { time: h(3), speed: 450, density: 5, bz: 2, kp: 3 },
    ];
    const s = magnetoSeries(rows);
    expect(s[2].kpMax24).toBe(9);
    expect(s[3].kpMax24).toBe(9);
    expect(s[3].lpp).toBeCloseTo(1.5, 6);
    const ex = geoExposures(s);
    expect(ex).toHaveLength(1);
    expect(ex[0].end - ex[0].start).toBe(3_600_000);
    expect(magnetoAt(s, Date.UTC(2024, 4, 10, 1, 20))!.geoExposed).toBe(true);
    expect(magnetoAt(s, Date.UTC(2024, 4, 11))).toBeNull();
  });
});
