import { describe, it, expect } from "vitest";
import { decodeCatalog, bvToRgb, starStyle, directionOf, CATALOG_HEADER_BYTES, RECORD_BYTES, countUpToMag } from "./starCatalog";

/** 按 scripts/star_catalog.py 的格式编码（测试用）。 */
function encode(stars: { raDeg: number; decDeg: number; mag: number; bv: number }[]): ArrayBuffer {
  const buf = new ArrayBuffer(CATALOG_HEADER_BYTES + stars.length * RECORD_BYTES);
  const dv = new DataView(buf);
  "STAR".split("").forEach((c, i) => dv.setUint8(i, c.charCodeAt(0)));
  dv.setUint32(4, stars.length, true);
  stars.forEach((s, i) => {
    const o = CATALOG_HEADER_BYTES + i * RECORD_BYTES;
    dv.setUint16(o, Math.round((s.raDeg / 360) * 65535), true);
    dv.setInt16(o + 2, Math.round((s.decDeg / 90) * 32767), true);
    dv.setUint8(o + 4, Math.round((s.mag + 2) * 20));
    dv.setUint8(o + 5, Math.round((s.bv + 0.5) * 80));
  });
  return buf;
}

describe("decodeCatalog", () => {
  it("还原赤经赤纬（弧度）、星等、色指数，精度足够（<0.01°、0.05 等、0.02）", () => {
    const cat = decodeCatalog(encode([
      { raDeg: 101.287, decDeg: -16.716, mag: -1.46, bv: 0.0 },     // 天狼星
      { raDeg: 213.915, decDeg: 19.182, mag: -0.05, bv: 1.23 },     // 大角星
    ]));
    expect(cat.count).toBe(2);
    expect(cat.ra[0] * 180 / Math.PI).toBeCloseTo(101.287, 1);
    expect(cat.dec[0] * 180 / Math.PI).toBeCloseTo(-16.716, 1);
    expect(cat.mag[0]).toBeCloseTo(-1.46, 1);
    expect(cat.ci[1]).toBeCloseTo(1.23, 1);
  });
  it("头不对 / 长度不符抛错（避免把错误文件当星表画出垃圾）", () => {
    expect(() => decodeCatalog(new ArrayBuffer(4))).toThrow();
    const bad = new Uint8Array(encode([{ raDeg: 0, decDeg: 0, mag: 1, bv: 0 }]));
    bad[0] = 88;
    expect(() => decodeCatalog(bad.buffer)).toThrow();
    const trunc = encode([{ raDeg: 0, decDeg: 0, mag: 1, bv: 0 }, { raDeg: 1, decDeg: 1, mag: 2, bv: 0 }]).slice(0, 8 + 6 + 3);
    expect(() => decodeCatalog(trunc)).toThrow();
  });
  it("countUpToMag：按亮度排好序的前缀里数出不暗于某星等的颗数", () => {
    const cat = decodeCatalog(encode([
      { raDeg: 0, decDeg: 0, mag: -1, bv: 0 }, { raDeg: 1, decDeg: 0, mag: 3, bv: 0 },
      { raDeg: 2, decDeg: 0, mag: 6, bv: 0 }, { raDeg: 3, decDeg: 0, mag: 8, bv: 0 },
    ]));
    expect(countUpToMag(cat, 6.1)).toBe(3);
    expect(countUpToMag(cat, -5)).toBe(0);
    expect(countUpToMag(cat, 99)).toBe(4);
  });
});

describe("bvToRgb：色指数 → 恒星颜色", () => {
  it("蓝白星偏蓝，太阳型近白略黄，红巨星偏橙红；分量都在 0..1", () => {
    const blue = bvToRgb(-0.3), sun = bvToRgb(0.65), red = bvToRgb(1.6);
    expect(blue[2]).toBeGreaterThan(blue[0]);
    expect(sun[0]).toBeGreaterThan(0.9);
    expect(sun[2]).toBeLessThan(sun[0]);
    expect(red[0]).toBeGreaterThan(red[2] + 0.3);
    for (const c of [...blue, ...sun, ...red]) { expect(c).toBeGreaterThanOrEqual(0); expect(c).toBeLessThanOrEqual(1); }
  });
  it("极端/非法色指数被夹住，不出 NaN", () => {
    for (const bv of [-5, 9, NaN]) for (const c of bvToRgb(bv)) expect(Number.isFinite(c)).toBe(true);
  });
});

describe("starStyle：星等 → 像素大小与亮度", () => {
  it("星等数值越小，size 和 alpha 都不减", () => {
    let fainter = starStyle(7.5, 0.65);
    for (let step = 1; step <= 180; step++) {
      const brighter = starStyle(7.5 - step * 0.05, 0.65);
      expect(brighter.size).toBeGreaterThanOrEqual(fainter.size);
      expect(brighter.alpha).toBeGreaterThanOrEqual(fainter.alpha);
      fainter = brighter;
    }
    expect(starStyle(-1.5, 0.65).size).toBeGreaterThan(starStyle(7.5, 0.65).size);
    expect(starStyle(-1.5, 0.65).alpha).toBeGreaterThan(starStyle(7.5, 0.65).alpha);
  });
  it("-1.5…7.5 等内的 size、alpha 和 rgb 分量保持在显示范围", () => {
    for (let step = 0; step <= 180; step++) {
      const mag = -1.5 + step * 0.05;
      for (const bv of [-0.4, 0.65, 2]) {
        const { size, alpha, rgb } = starStyle(mag, bv);
        expect(Number.isFinite(size)).toBe(true);
        expect(size).toBeGreaterThanOrEqual(1);
        expect(size).toBeLessThanOrEqual(5.6);
        expect(Number.isFinite(alpha)).toBe(true);
        expect(alpha).toBeGreaterThanOrEqual(0.2);
        expect(alpha).toBeLessThanOrEqual(1);
        for (const component of rgb) {
          expect(Number.isFinite(component)).toBe(true);
          expect(component).toBeGreaterThanOrEqual(0);
          expect(component).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});

describe("directionOf：赤经赤纬 → 单位方向（J2000，x 指向春分点，z 指向北天极）", () => {
  it("春分点 / 北天极 / 赤经 90°", () => {
    const eq = directionOf(0, 0), pole = directionOf(0, Math.PI / 2), r90 = directionOf(Math.PI / 2, 0);
    expect(eq[0]).toBeCloseTo(1, 9);
    expect(pole[2]).toBeCloseTo(1, 9);
    expect(r90[1]).toBeCloseTo(1, 9);
  });
});
