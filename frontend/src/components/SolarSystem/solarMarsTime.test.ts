import { describe, expect, it } from "vitest";
import { isDustSeason, marsDate, marsLs, marsSeason, marsYear, soyFromLs } from "./solarMarsTime";

const circ = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

// 锚点：各任务公布的着陆时刻与当时的 Ls / 火星年
describe("火星历（Allison & McEwen）", () => {
  it("着陆日的 Ls 与公布值一致", () => {
    expect(circ(marsLs(Date.UTC(2021, 1, 18, 20, 55)), 5.2)).toBeLessThan(1.5);   // 毅力号，Ls 5°
    expect(circ(marsLs(Date.UTC(2018, 10, 26, 19, 53)), 296)).toBeLessThan(1.5);  // 洞察号，Ls 296°
    expect(circ(marsLs(Date.UTC(2012, 7, 6, 5, 17)), 150.7)).toBeLessThan(1.5);   // 好奇号，Ls 151°
  });

  it("火星年：2018 年全球沙尘暴发生在 MY34，毅力号着陆在 MY36", () => {
    expect(marsDate(Date.UTC(2018, 5, 10)).my).toBe(34);
    expect(marsDate(Date.UTC(2021, 1, 18)).my).toBe(36);
    expect(marsDate(Date.UTC(2012, 7, 6)).my).toBe(31);
    expect(marsDate(Date.UTC(2001, 6, 1)).my).toBe(25);   // 2001 年全球沙尘暴
  });

  it("2018 年沙尘暴爆发时 Ls 在 180°–190° 附近", () => {
    const ls = marsLs(Date.UTC(2018, 4, 30));
    expect(ls).toBeGreaterThan(178);
    expect(ls).toBeLessThan(195);
  });

  it("火星年在 Ls 回绕处不差一年", () => {
    // MY34 的春分在 2017-05 初：前后几天火星年应分别是 33 与 34
    const start = Date.UTC(2017, 4, 5);
    expect(marsYear(start - 4 * 86_400_000)).toBe(33);
    expect(marsYear(start + 4 * 86_400_000)).toBe(34);
    // 连续两火星年的 Ls 单调回绕
    const a = marsLs(start - 86_400_000), b = marsLs(start + 86_400_000);
    expect(a).toBeGreaterThan(350);
    expect(b).toBeLessThan(10);
  });
});

describe("Ls → 火星日序号", () => {
  const table = Array.from({ length: 669 }, (_, i) => 0.25 + (359.7 * i) / 668); // 近似单调
  it("两端与中点", () => {
    expect(soyFromLs(0, table)).toBe(1);
    expect(soyFromLs(359.99, table)).toBe(669);
    expect(soyFromLs(180, table)).toBe(Math.round(((180 - 0.25) / 359.7) * 668) + 1);
  });
  it("取最近的一个", () => {
    expect(soyFromLs(table[99] + 0.01, table)).toBe(100);
    expect(soyFromLs(table[99] - 0.01, table)).toBe(100);
  });
  it("空表不崩", () => expect(soyFromLs(10, [])).toBe(1));
});

describe("季节", () => {
  it("北半球季节与沙尘季", () => {
    expect(marsSeason(10)).toBe("北半球春");
    expect(marsSeason(200)).toBe("北半球秋");
    expect(marsSeason(359.9)).toBe("北半球冬");
    expect(isDustSeason(179.9)).toBe(false);
    expect(isDustSeason(180)).toBe(true);
    expect(isDustSeason(10)).toBe(false);
  });
});
