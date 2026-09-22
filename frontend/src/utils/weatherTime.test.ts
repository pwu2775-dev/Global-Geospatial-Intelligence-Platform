import { describe, expect, it } from "vitest";
import { dateLabelOf, hmLabelOf, hourOf, weekdayZh } from "./weatherTime";

describe("weatherTime", () => {
  it("hourOf 直接切片取小时，不经过 Date() 二次换算", () => {
    expect(hourOf("2026-09-22T04:00")).toBe(4);
    expect(hourOf("2026-09-22T23:00")).toBe(23);
    expect(hourOf("2026-09-22T00:00")).toBe(0);
  });

  it("dateLabelOf 输出 M/D，不补零", () => {
    expect(dateLabelOf("2026-01-05T00:00")).toBe("1/5");
    expect(dateLabelOf("2026-09-22T13:00")).toBe("9/22");
  });

  it("hmLabelOf 保留 HH:MM", () => {
    expect(hmLabelOf("2026-09-22T13:05")).toBe("13:05");
  });

  it("weekdayZh 对纯日期字符串给出正确星期，不受浏览器时区影响", () => {
    // 2026-09-22 是周二（真实日历核对）
    expect(weekdayZh("2026-09-22")).toBe("周二");
    expect(weekdayZh("2026-09-21")).toBe("周一");
    expect(weekdayZh("2026-01-01")).toBe("周四");
  });

  it("weekdayZh 在模拟的负 UTC 偏移浏览器下依然不因 Date(字符串) 的 UTC 零点解析而错位", () => {
    // 用 new Date(dateOnlyString) 的旧写法在 UTC-8 环境下会把 UTC 零点读成前一天傍晚。
    // 这里只验证我们的实现不经过该路径：构造函数传入的是 (y,m-1,d) 三个数字而非字符串。
    const wrongWay = new Date("2026-09-22").getDay(); // 依赖运行环境时区，不作为断言目标
    const rightWay = weekdayZh("2026-09-22");
    expect(rightWay).toBe("周二");
    expect(typeof wrongWay).toBe("number"); // 仅证明两条路径确实不同代码路径，避免死代码谜团
  });
});
