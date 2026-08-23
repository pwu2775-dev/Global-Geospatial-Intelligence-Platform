import { describe, it, expect } from "vitest";
import { parseCoordinateQuery } from "./coordinateSearch";

describe("parseCoordinateQuery", () => {
  it("解析逗号分隔的十进制度", () => {
    const r = parseCoordinateQuery("31.2304, 121.4737");
    expect(r).not.toBeNull();
    expect(r!.lat).toBeCloseTo(31.2304, 6);
    expect(r!.lon).toBeCloseTo(121.4737, 6);
  });

  it("解析空格分隔的十进制度", () => {
    const r = parseCoordinateQuery("39.9042 116.4074");
    expect(r!.lat).toBeCloseTo(39.9042, 6);
    expect(r!.lon).toBeCloseTo(116.4074, 6);
  });

  it("解析带方向字母的十进制度", () => {
    const r = parseCoordinateQuery("31.23N, 121.47E");
    expect(r!.lat).toBeCloseTo(31.23, 4);
    expect(r!.lon).toBeCloseTo(121.47, 4);
  });

  it("S/W 方向字母产生负值", () => {
    const r = parseCoordinateQuery("33.86S, 151.21E");
    expect(r!.lat).toBeCloseTo(-33.86, 4);
    expect(r!.lon).toBeCloseTo(151.21, 4);
    const r2 = parseCoordinateQuery("40.71N, 74.01W");
    expect(r2!.lon).toBeCloseTo(-74.01, 4);
  });

  it("负号与方向字母同时给出以负号为准（不重复取反）", () => {
    const r = parseCoordinateQuery("-33.86, 151.21");
    expect(r!.lat).toBeCloseTo(-33.86, 4);
  });

  it("解析度分秒格式（含符号字符）", () => {
    const r = parseCoordinateQuery(`31°23'45"N 121°28'12"E`);
    expect(r).not.toBeNull();
    // 31 + 23/60 + 45/3600 = 31.39583...
    expect(r!.lat).toBeCloseTo(31.39583, 4);
    expect(r!.lon).toBeCloseTo(121.47, 3);
  });

  it("解析度分秒格式（纯空格分隔，无符号字符）", () => {
    const r = parseCoordinateQuery("31 23 45 N 121 28 12 E");
    expect(r).not.toBeNull();
    expect(r!.lat).toBeCloseTo(31.39583, 4);
  });

  it("度分秒的负度数产生负值", () => {
    const r = parseCoordinateQuery(`-31°23'45" 121°28'12"`);
    expect(r!.lat).toBeLessThan(0);
  });

  it("纬度超出 ±90 视为无效", () => {
    expect(parseCoordinateQuery("121.47, 31.23")).toBeNull();
  });

  it("经度超出 ±180 视为无效", () => {
    expect(parseCoordinateQuery("10, 200")).toBeNull();
  });

  it("普通地名文本不被误判为坐标", () => {
    expect(parseCoordinateQuery("北京")).toBeNull();
    expect(parseCoordinateQuery("London Heathrow Airport")).toBeNull();
    expect(parseCoordinateQuery("上海市浦东新区")).toBeNull();
  });

  it("含数字但不是坐标形状的文本不被误判", () => {
    expect(parseCoordinateQuery("Terminal 5, London")).toBeNull();
    expect(parseCoordinateQuery("310000邮编")).toBeNull();
  });

  it("空字符串与纯空白返回 null", () => {
    expect(parseCoordinateQuery("")).toBeNull();
    expect(parseCoordinateQuery("   ")).toBeNull();
  });

  it("原点 (0, 0) 是合法坐标", () => {
    const r = parseCoordinateQuery("0, 0");
    expect(r).not.toBeNull();
    expect(r!.lat).toBe(0);
    expect(r!.lon).toBe(0);
  });

  it("边界值 ±90/±180 合法", () => {
    expect(parseCoordinateQuery("90, 180")).not.toBeNull();
    expect(parseCoordinateQuery("-90, -180")).not.toBeNull();
  });
});
