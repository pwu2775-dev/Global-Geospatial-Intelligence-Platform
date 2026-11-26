import { describe, expect, it } from "vitest";
import {
  DASH,
  ageText,
  celsius,
  coord,
  degrees,
  feetToMeters,
  freshness,
  isMissing,
  kmh,
  knots,
  lat,
  lon,
  meters,
  ms,
  msToKmh,
  num,
  observedAt,
  orDash,
  withUnit,
} from "./entityFormat";

describe("orDash / isMissing", () => {
  it("数字 0 不算缺失，显示为 0", () => {
    expect(orDash(0)).toBe("0");
    expect(isMissing(0)).toBe(false);
    expect(num(0)).toBe("0");
    expect(meters(0)).toBe("0 m");
  });

  it("null / undefined / NaN / 空串算缺失", () => {
    expect(orDash(null)).toBe(DASH);
    expect(orDash(undefined)).toBe(DASH);
    expect(orDash(Number.NaN)).toBe(DASH);
    expect(orDash("")).toBe(DASH);
    expect(orDash("   ")).toBe(DASH);
    expect(orDash(Number.POSITIVE_INFINITY)).toBe(DASH);
  });

  it("非空字符串与 false 原样返回", () => {
    expect(orDash("ABC")).toBe("ABC");
    expect(orDash(false)).toBe("false");
  });
});

describe("num", () => {
  it("加千分位", () => {
    expect(num(1234567)).toBe("1,234,567");
    expect(num(10668, 0)).toBe("10,668");
  });

  it("按位数四舍五入并补零", () => {
    expect(num(3.14159, 2)).toBe("3.14");
    expect(num(2.5, 0)).toBe("3");
    expect(num(1, 3)).toBe("1.000");
  });

  it("缺失返回破折号", () => {
    expect(num(null, 2)).toBe(DASH);
    expect(num(Number.NaN)).toBe(DASH);
  });
});

describe("coord / lat / lon", () => {
  it("北纬东经", () => {
    expect(coord(31.2304, 121.4737)).toBe("31.2304° N, 121.4737° E");
  });

  it("南纬西经带正确方向后缀", () => {
    expect(lat(-33.8688)).toBe("33.8688° S");
    expect(lon(-58.3816)).toBe("58.3816° W");
    expect(coord(-33.8688, -58.3816)).toBe("33.8688° S, 58.3816° W");
  });

  it("0 度按 N / E 处理且不被当作缺失", () => {
    expect(lat(0)).toBe("0.0000° N");
    expect(lon(0)).toBe("0.0000° E");
  });

  it("任一分量缺失整体返回破折号", () => {
    expect(coord(31.2, null)).toBe(DASH);
    expect(coord(undefined, 121.4)).toBe(DASH);
  });

  it("支持自定义位数", () => {
    expect(lat(31.23456, 2)).toBe("31.23° N");
  });
});

describe("单位与空格规则", () => {
  it("普通单位带空格，角度符号紧贴", () => {
    expect(withUnit("12", "m")).toBe("12 m");
    expect(withUnit("45", "°")).toBe("45°");
    expect(degrees(270)).toBe("270°");
    expect(celsius(23.45)).toBe("23.5 °C");
    expect(knots(12)).toBe("12 kn");
    expect(kmh(88)).toBe("88 km/h");
    expect(ms(5.25)).toBe("5.3 m/s");
  });

  it("缺失时不追加单位", () => {
    expect(withUnit(DASH, "m")).toBe(DASH);
    expect(celsius(null)).toBe(DASH);
    expect(feetToMeters(undefined)).toBe(DASH);
    expect(msToKmh(Number.NaN)).toBe(DASH);
  });
});

describe("单位换算", () => {
  it("英尺转米", () => {
    expect(feetToMeters(1000)).toBe("305 m");
    expect(feetToMeters(35000)).toBe("10,668 m");
    expect(feetToMeters(1, 4)).toBe("0.3048 m");
    expect(feetToMeters(0)).toBe("0 m");
  });

  it("米每秒转千米每小时", () => {
    expect(msToKmh(10)).toBe("36 km/h");
    expect(msToKmh(1, 1)).toBe("3.6 km/h");
    expect(msToKmh(0)).toBe("0 km/h");
  });
});

describe("observedAt", () => {
  it("输出本地时区的固定格式", () => {
    const d = new Date(2026, 7, 23, 14, 5, 3);
    expect(observedAt(d)).toBe("2026-08-23 14:05:03");
    expect(observedAt(d.toISOString())).toBe("2026-08-23 14:05:03");
  });

  it("非法输入返回破折号且不抛异常", () => {
    expect(() => observedAt("not-a-date")).not.toThrow();
    expect(observedAt("not-a-date")).toBe(DASH);
    expect(observedAt(null)).toBe(DASH);
    expect(observedAt(undefined)).toBe(DASH);
    expect(observedAt("")).toBe(DASH);
    expect(observedAt(Number.NaN)).toBe(DASH);
  });
});

describe("ageText", () => {
  const now = new Date(2026, 7, 23, 12, 0, 0).getTime();
  const ago = (seconds: number) => new Date(now - seconds * 1000);

  it("十秒内显示刚刚", () => {
    expect(ageText(ago(3), now)).toBe("刚刚");
  });

  it("秒级", () => {
    expect(ageText(ago(42), now)).toBe("42 秒前");
  });

  it("分钟级", () => {
    expect(ageText(ago(5 * 60 + 30), now)).toBe("5 分钟前");
  });

  it("小时级", () => {
    expect(ageText(ago(3 * 3600), now)).toBe("3 小时前");
  });

  it("天级", () => {
    expect(ageText(ago(2 * 86400 + 100), now)).toBe("2 天前");
  });

  it("未来时间按刚刚处理", () => {
    expect(ageText(ago(-60), now)).toBe("刚刚");
  });

  it("英文和日文按传入语言切换，不改中文口径", () => {
    expect(ageText(ago(5 * 60 + 30), now, "en")).toBe("5 min ago");
    expect(ageText(ago(3), now, "ja")).toBe("たった今");
    expect(ageText(ago(2 * 86400), now, "ja")).toBe("2 日前");
  });

  it("非法输入返回破折号且不抛异常", () => {
    expect(() => ageText("garbage", now)).not.toThrow();
    expect(ageText("garbage", now)).toBe(DASH);
    expect(ageText(null, now)).toBe(DASH);
  });
});

describe("freshness", () => {
  const now = new Date(2026, 7, 23, 12, 0, 0).getTime();
  const ago = (seconds: number) => new Date(now - seconds * 1000);

  it("五分钟内为 live", () => {
    expect(freshness(ago(30), now)).toBe("live");
    expect(freshness(ago(300), now)).toBe("live");
  });

  it("五到三十分钟为 recent", () => {
    expect(freshness(ago(301), now)).toBe("recent");
    expect(freshness(ago(1800), now)).toBe("recent");
  });

  it("超过三十分钟为 stale", () => {
    expect(freshness(ago(1801), now)).toBe("stale");
    expect(freshness(ago(86400), now)).toBe("stale");
  });

  it("缺失或非法输入为 unknown", () => {
    expect(() => freshness("garbage", now)).not.toThrow();
    expect(freshness("garbage", now)).toBe("unknown");
    expect(freshness(null, now)).toBe("unknown");
    expect(freshness(undefined, now)).toBe("unknown");
    expect(freshness("", now)).toBe("unknown");
  });
});
