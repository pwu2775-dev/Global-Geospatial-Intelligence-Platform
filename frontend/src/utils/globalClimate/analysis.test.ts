import { describe, expect, it } from "vitest";
import {
  baselineByDay, dayLabel, decimalYear, deviationFrom, emissionShare, lastValidIndex, linearTrend,
  rankInHistory, summarizeToday, toMegatonFactor, trendOverLastYears,
} from "./analysis";

describe("linearTrend", () => {
  it("完美直线：斜率 2、截距 1、R²=1", () => {
    const t = linearTrend([0, 1, 2, 3], [1, 3, 5, 7])!;
    expect(t.slopePerYear).toBeCloseTo(2, 10);
    expect(t.slopePerDecade).toBeCloseTo(20, 10);
    expect(t.intercept).toBeCloseTo(1, 10);
    expect(t.r2).toBeCloseTo(1, 10);
    expect(t.n).toBe(4);
  });
  it("手算含噪例：x=[1,2,3,4] y=[2,3,5,4] -> 斜率 0.8、截距 1.5、R²=0.64", () => {
    // mx=2.5 my=3.5 sxx=5 sxy=4 syy=5 -> b=0.8 a=1.5 r2=16/25
    const t = linearTrend([1, 2, 3, 4], [2, 3, 5, 4])!;
    expect(t.slopePerYear).toBeCloseTo(0.8, 10);
    expect(t.intercept).toBeCloseTo(1.5, 10);
    expect(t.r2).toBeCloseTo(0.64, 10);
  });
  it("样本不足 / x 全相同 -> null；忽略非有限值", () => {
    expect(linearTrend([1], [1])).toBeNull();
    expect(linearTrend([2, 2], [1, 3])).toBeNull();
    expect(linearTrend([0, 1, 2], [0, NaN, 2])!.n).toBe(2);
  });
  it("y 恒定 -> R²=0", () => {
    expect(linearTrend([0, 1, 2], [5, 5, 5])!.r2).toBe(0);
  });
});

describe("decimalYear / trendOverLastYears", () => {
  it("解析月与年", () => {
    expect(decimalYear("2020-07")).toBeCloseTo(2020 + 6.5 / 12, 10); // 7 月中点
    expect(decimalYear("2020")).toBeCloseTo(2020.5, 10);
    expect(decimalYear("abc")).toBeNaN();
  });
  it("月序列近 1 年窗口，每月 +0.1 -> 1.2/年", () => {
    const pts = Array.from({ length: 24 }, (_, i) => ({
      t: `${2024 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`, v: i * 0.1,
    }));
    const w = trendOverLastYears(pts, 1)!;
    expect(w.slopePerYear).toBeCloseTo(1.2, 8);
    expect(w.toLabel).toBe("2025-12");
    expect(w.r2).toBeCloseTo(1, 8);
  });
  it("年序列近 3 年 = 最后 3 个点", () => {
    const pts = [{ t: "2020", v: 0 }, { t: "2021", v: 1 }, { t: "2022", v: 2 }, { t: "2023", v: 4 }, { t: "2024", v: 6 }];
    const w = trendOverLastYears(pts, 3)!;
    // 点 (2022,2)(2023,4)(2024,6) -> 斜率 2
    expect(w.n).toBe(3);
    expect(w.fromLabel).toBe("2022");
    expect(w.slopePerYear).toBeCloseTo(2, 10);
    expect(w.slopePerDecade).toBeCloseTo(20, 10);
  });
  it("末尾 null 被跳过；有效点不足 -> null", () => {
    expect(trendOverLastYears([{ t: "2020", v: 1 }, { t: "2021", v: null }], 5)).toBeNull();
    const w = trendOverLastYears([{ t: "2020", v: 1 }, { t: "2021", v: 3 }, { t: "2022", v: null }], 5)!;
    expect(w.toLabel).toBe("2021");
  });
});

describe("rankInHistory", () => {
  it("[1,2,3,4] 中的 3.5：第 2 高、第 4 低、百分位 70", () => {
    const r = rankInHistory(3.5, [1, 2, 3, 4])!;
    expect(r.rankHigh).toBe(2);
    expect(r.rankLow).toBe(4);
    expect(r.total).toBe(5);
    expect(r.percentile).toBeCloseTo(70, 10);
  });
  it("最高值：第 1 高，百分位 = 90（4/5 之上 + 自身半格）", () => {
    const r = rankInHistory(10, [1, 2, 3, 4])!;
    expect(r.rankHigh).toBe(1);
    expect(r.percentile).toBeCloseTo(90, 10); // (4 + 0 + .5)/5
  });
  it("并列：高名次取靠前", () => {
    const r = rankInHistory(3, [3, 3, 1])!;
    expect(r.rankHigh).toBe(1);
    expect(r.rankLow).toBe(2);
    expect(r.percentile).toBeCloseTo(((1 + 1 + 0.5) / 4) * 100, 10);
  });
  it("空历史或当前值非法 -> null", () => {
    expect(rankInHistory(1, [])).toBeNull();
    expect(rankInHistory(NaN, [1])).toBeNull();
    expect(rankInHistory(1, [null, undefined])).toBeNull();
  });
});

describe("deviationFrom / emissionShare / toMegatonFactor", () => {
  it("偏差与缺失", () => {
    expect(deviationFrom(21.5, 20)).toBeCloseTo(1.5, 10);
    expect(deviationFrom(null, 1)).toBeNull();
    expect(deviationFrom(1, null)).toBeNull();
  });
  it("占比：1000 / 4000 = 25%；总量为 0/缺失 -> null", () => {
    expect(emissionShare(1000, 4000)).toBeCloseTo(25, 10);
    expect(emissionShare(1, 0)).toBeNull();
    expect(emissionShare(1, null)).toBeNull();
  });
  it("单位换算", () => {
    expect(toMegatonFactor("Gt CO₂")).toBe(1000);
    expect(toMegatonFactor("Mt CO₂")).toBe(1);
    expect(toMegatonFactor("百万吨")).toBe(1);
    expect(toMegatonFactor("ppm")).toBeNull();
  });
});

const YEARS = [
  { year: 1991, values: [10, 20, 30] },
  { year: 1992, values: [12, 22, null] },
  { year: 2000, values: [14, 24, 34] },
  { year: 2019, values: [11, 21, 31] },
  { year: 2021, values: [99, 99, 99] }, // 基线期之外
  { year: 2025, values: [13, 30, null] }, // 最近一年，最后有效日 = 下标 1
];

describe("baselineByDay", () => {
  it("1991-2020 逐日均值 / 极值，忽略 null 与区间外年份", () => {
    const b = baselineByDay(YEARS, 1991, 2020, 3);
    expect(b.yearsUsed).toBe(4);
    // 第 0 日：10,12,14,11 -> 均值 11.75
    expect(b.mean[0]).toBeCloseTo(11.75, 10);
    expect(b.min[0]).toBe(10);
    expect(b.max[0]).toBe(14);
    // 第 2 日：30,34,31（1992 为 null）-> 均值 31.6667
    expect(b.mean[2]).toBeCloseTo(95 / 3, 10);
  });
  it("某日无有效值 -> null", () => {
    expect(baselineByDay([{ year: 2000, values: [null] }], 1991, 2020, 1).mean[0]).toBeNull();
  });
});

describe("summarizeToday", () => {
  it("以最近一年最后有效日为「今天」，同日比较其余年份", () => {
    expect(lastValidIndex([1, 2, null])).toBe(1);
    const s = summarizeToday(YEARS)!;
    expect(s.year).toBe(2025);
    expect(s.dayIndex).toBe(1);
    expect(s.value).toBe(30);
    // 同日其他年份：20,22,24,21,99 -> 只有 99 更高
    expect(s.compared).toBe(5);
    expect(s.rank!.rankHigh).toBe(2);
    expect(s.rank!.total).toBe(6);
    expect(s.highest).toEqual({ year: 2021, value: 99 });
    expect(s.lowest).toEqual({ year: 1991, value: 20 });
    // 基线第 1 日：20,22,24,21 -> 21.75；偏差 8.25
    expect(s.baseline).toBeCloseTo(21.75, 10);
    expect(s.deviation).toBeCloseTo(8.25, 10);
  });
  it("最近一年全空时退回上一有值年；无任何数据 -> null", () => {
    const s = summarizeToday([{ year: 2000, values: [1, 2] }, { year: 2001, values: [null, null] }])!;
    expect(s.year).toBe(2000);
    expect(summarizeToday([])).toBeNull();
  });
});

describe("dayLabel", () => {
  it("闰年历 366 格换算月日", () => {
    expect(dayLabel(0)).toBe("1 月 1 日");
    expect(dayLabel(31)).toBe("2 月 1 日");
    expect(dayLabel(59)).toBe("2 月 29 日");
    expect(dayLabel(60)).toBe("3 月 1 日");
    expect(dayLabel(365)).toBe("12 月 31 日");
  });
});
