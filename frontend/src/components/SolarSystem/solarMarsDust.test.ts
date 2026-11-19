import { describe, expect, it } from "vitest";
import { DUST_STOPS, decodeDustMap, dustColor, dustLevel, dustPickKey, makeMapCache, pickDustSource, sampleGrid, type DustMap, type DustMapRaw } from "./solarMarsDust";

function raw(tau: number[], nx: number, ny: number, extra: Partial<DustMapRaw> = {}): DustMapRaw {
  const bytes = new Uint8Array(tau.length * 2);
  tau.forEach((v, i) => { const q = Math.round(v * 1000); bytes[i * 2] = q & 255; bytes[i * 2 + 1] = q >> 8; });
  return { my: 34, soy: 10, ls: 12.3, nx, ny, lon0: -180, lat0: -88.5, dlon: 3, dlat: 3, scale: 1000, tau: btoa(String.fromCharCode(...bytes)), rel: null, max_tau: Math.max(...tau), ...extra };
}

describe("沙尘图解码", () => {
  it("uint16 小端还原成 τ", () => {
    const m = decodeDustMap(raw([0.5, 1.234, 6.5, 0], 2, 2));
    expect(Array.from(m.tau).map(v => +v.toFixed(3))).toEqual([0.5, 1.234, 6.5, 0]);
    expect(m.rel).toBeNull();
    expect(m.my).toBe(34);
  });
  it("可靠度 uint8 → 0–1", () => {
    const m = decodeDustMap(raw([1, 1], 2, 1, { rel: btoa(String.fromCharCode(0, 255)) }));
    expect(m.rel![0]).toBe(0);
    expect(m.rel![1]).toBe(1);
  });
});

describe("网格采样", () => {
  const grid = { nx: 4, ny: 2, lon0: -180, lat0: -90, dlon: 90, dlat: 180 };
  const g = Float32Array.from([1, 2, 3, 4, 11, 12, 13, 14]);
  it("格点与中点", () => {
    expect(sampleGrid(g, grid, -90, -180)).toBe(1);
    expect(sampleGrid(g, grid, 90, -90)).toBe(12);
    expect(sampleGrid(g, grid, 0, -135)).toBeCloseTo((1 + 2 + 11 + 12) / 4, 6);
  });
  it("经度循环：最后一列与第一列之间插值，360° 等于 0°", () => {
    expect(sampleGrid(g, grid, -90, 90 + 45)).toBeCloseTo((4 + 1) / 2, 6);
    expect(sampleGrid(g, grid, -90, 180)).toBeCloseTo(sampleGrid(g, grid, -90, -180), 6);
  });
  it("纬度自北向南（dlat 为负）时同样正确", () => {
    const north = { nx: 2, ny: 3, lon0: 0, lat0: 60, dlon: 180, dlat: -60 };
    const v = Float32Array.from([1, 1, 2, 2, 3, 3]);          // 北 → 南：1、2、3
    expect(sampleGrid(v, north, 60, 0)).toBe(1);
    expect(sampleGrid(v, north, 0, 0)).toBe(2);
    expect(sampleGrid(v, north, -30, 0)).toBeCloseTo(2.5, 6);
    expect(sampleGrid(v, north, -90, 0)).toBe(3);           // 比最南一行更靠南 → 夹在末行
  });
  it("纬度夹在首末行", () => {
    expect(sampleGrid(g, grid, -90.0, 0)).toBe(sampleGrid(g, grid, -100, 0));
  });
});

describe("色标", () => {
  it("清澈透明、随 τ 单调变深变不透明", () => {
    expect(dustColor(0.1)[3]).toBe(0);
    let prevAlpha = -1;
    for (const t of [0.4, 0.8, 1.5, 2.5, 4, 8]) { const a = dustColor(t)[3]; expect(a).toBeGreaterThan(prevAlpha); prevAlpha = a; }
    expect(dustColor(99)).toEqual(DUST_STOPS[DUST_STOPS.length - 1].rgba);
  });
  it("分级文字", () => {
    expect(dustLevel(0.2)).toBe("清澈");
    expect(dustLevel(1)).toBe("偏浑浊");
    expect(dustLevel(9)).toBe("强沙尘暴 / 全球级");
  });
});

describe("数据源选择", () => {
  const meta = { my_range: [24, 36] as [number, number], ls: Array.from({ length: 669 }, (_, i) => 0.25 + (359.7 * i) / 668) };
  it("覆盖期内自动用观测重建，MY 与火星日取自模拟时刻", () => {
    const p = pickDustSource(Date.UTC(2018, 6, 1), "auto", meta);
    expect(p.kind).toBe("obs");
    expect(p.my).toBe(34);
    expect(p.soy).toBeGreaterThan(300);
    expect(dustPickKey(p)).toMatch(/^my34-\d+$/);
  });
  it("2023 年以后与 1998 年以前没有观测，自动回落到气候平均", () => {
    expect(pickDustSource(Date.UTC(2026, 10, 19), "auto", meta)).toMatchObject({ kind: "scenario", scenario: "clim" });
    expect(pickDustSource(Date.UTC(1990, 0, 1), "auto", meta)).toMatchObject({ kind: "scenario", scenario: "clim" });
  });
  it("手动选情景时覆盖期内也用情景", () => {
    expect(pickDustSource(Date.UTC(2018, 6, 1), "warm", meta)).toMatchObject({ kind: "scenario", scenario: "warm" });
  });
});

describe("地图缓存", () => {
  it("超出上限丢最久未用的，读取会刷新顺序", () => {
    const c = makeMapCache(2), m = {} as DustMap;
    c.set("a", m); c.set("b", m); c.get("a"); c.set("c", m);
    expect(c.get("a")).toBe(m); expect(c.get("b")).toBeUndefined(); expect(c.size()).toBe(2);
  });
});
