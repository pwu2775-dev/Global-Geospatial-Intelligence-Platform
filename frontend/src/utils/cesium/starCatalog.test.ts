import { describe, it, expect } from "vitest";
import { decodeCatalog, bvToRgb, starStyle, glowGrid, directionOf, CATALOG_HEADER_BYTES, RECORD_BYTES, countUpToMag } from "./starCatalog";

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
  it("越亮越大、越不透明，单调；暗星仍有 1px 以上和可见的透明度", () => {
    let prevS = Infinity, prevA = Infinity;
    for (let mag = -1.5; mag <= 7.5; mag += 0.5) {
      const s = starStyle(mag, 0.65);
      expect(s.size).toBeLessThanOrEqual(prevS);
      expect(s.alpha).toBeLessThanOrEqual(prevA);
      prevS = s.size; prevA = s.alpha;
    }
    const faint = starStyle(7.5, 0.65), bright = starStyle(-1.4, 0);
    expect(faint.size).toBeGreaterThanOrEqual(1);
    expect(faint.alpha).toBeGreaterThan(0.1);
    expect(bright.size).toBeGreaterThan(4);
    expect(bright.alpha).toBe(1);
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

describe("glowGrid：用星表自身的密度算出银河弥散光（不用图片）", () => {
  it("星集中在赤道带 → 赤道行比极区行亮；归一化到 0..1", () => {
    const stars = [];
    for (let i = 0; i < 400; i++) stars.push({ raDeg: (i * 37) % 360, decDeg: ((i % 7) - 3) * 1.0, mag: 6 + (i % 5) * 0.4, bv: 0.5 });
    for (let i = 0; i < 20; i++) stars.push({ raDeg: i * 18, decDeg: 80, mag: 8, bv: 0.5 });
    const g = glowGrid(decodeCatalog(encode(stars)), 36, 18);
    expect(g.length).toBe(36 * 18);
    const rowSum = (r: number) => { let s = 0; for (let x = 0; x < 36; x++) s += g[r * 36 + x]; return s; };
    expect(rowSum(8) + rowSum(9)).toBeGreaterThan(rowSum(0) + rowSum(1));
    expect(Math.max(...g)).toBeLessThanOrEqual(1);
    expect(Math.min(...g)).toBeGreaterThanOrEqual(0);
  });
  it("一颗孤立的亮星不会形成光斑，而一片暗星会", () => {
    const stars = [{ raDeg: 90, decDeg: 0, mag: -1.4, bv: 0 }];            // 天狼星式的亮星：只画成点
    for (let i = 0; i < 300; i++) stars.push({ raDeg: 200 + (i % 20), decDeg: -5 + (i % 10), mag: 7, bv: 0.6 });
    const g = glowGrid(decodeCatalog(encode(stars)), 72, 36);
    const at = (raDeg: number, decDeg: number) => g[Math.floor((90 - decDeg) / 5) * 72 + Math.floor(raDeg / 5)];
    expect(at(90, 0)).toBe(0);
    expect(at(205, 0)).toBeGreaterThan(0.5);
  });
  it("空星表不产生 NaN", () => {
    const g = glowGrid(decodeCatalog(encode([])), 8, 4);
    expect(Array.from(g).every((v) => v === 0)).toBe(true);
  });
});
