import { describe, it, expect } from "vitest";
import { WebMercatorTilingScheme } from "cesium";
import {
  decodeTerrarium, resampleHeights, tileUrl, createTerrariumTerrainProvider, TERRARIUM_URL,
  defaultTileUrl, MAPTERHORN_GLOBAL_MAX_LEVEL, MAX_CONCURRENT,
} from "./terrariumTerrain";

const px = (...p: number[][]) => new Uint8ClampedArray(p.flatMap(([r, g, b]) => [r, g, b, 255]));

describe("decodeTerrarium", () => {
  it("R=128,G=0,B=0 -> 0 m（海平面）", () => {
    expect(decodeTerrarium(px([128, 0, 0]), 1, 1)[0]).toBe(0);
  });
  it("海平面以下：R=127,G=255,B=0 -> -1 m；R=0,G=0,B=0 -> -32768 m", () => {
    const h = decodeTerrarium(px([127, 255, 0], [0, 0, 0]), 2, 1);
    expect(h[0]).toBe(-1);
    expect(h[1]).toBe(-32768);
  });
  it("陆地：R=128,G=100,B=128 -> 100.5 m；R=136,G=0,B=0 -> 2048 m", () => {
    const h = decodeTerrarium(px([128, 100, 128], [136, 0, 0]), 2, 1);
    expect(h[0]).toBeCloseTo(100.5, 5);
    expect(h[1]).toBe(2048);
  });
  it("数据长度不足 -> 抛错", () => {
    expect(() => decodeTerrarium(new Uint8ClampedArray(4), 2, 2)).toThrow();
  });
});

describe("resampleHeights", () => {
  // 2x2 源：[[0,10],[20,30]]（第 0 行在北）
  const src = new Float32Array([0, 10, 20, 30]);

  it("输出尺寸 = outSize^2", () => {
    expect(resampleHeights(src, 2, 2, 65).length).toBe(65 * 65);
  });
  it("四个角点精确等于源图四角像素", () => {
    const o = resampleHeights(src, 2, 2, 5);
    expect(o[0]).toBe(0);            // 西北
    expect(o[4]).toBe(10);           // 东北
    expect(o[20]).toBe(20);          // 西南
    expect(o[24]).toBe(30);          // 东南
  });
  it("奇数 outSize 的中点 = 四像素平均", () => {
    expect(resampleHeights(src, 2, 2, 3)[4]).toBeCloseTo(15, 5);
  });
  it("边中点线性：上边中点 = 5，左边中点 = 10", () => {
    const o = resampleHeights(src, 2, 2, 3);
    expect(o[1]).toBeCloseTo(5, 5);
    expect(o[3]).toBeCloseTo(10, 5);
  });
  it("256 源偶数边长：中心样本 = 中间两像素平均（几何中点在像素边界上）", () => {
    const big = new Float32Array(256 * 256);
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) big[y * 256 + x] = x; // 随列线性增
    const o = resampleHeights(big, 256, 256, 65);
    expect(o[32]).toBeCloseTo(127.5, 4);      // 第 0 行中点
    expect(o[0]).toBe(0);
    expect(o[64]).toBe(255);
  });
  it("NaN/Infinity 源值按 0 处理，输出全为有限数", () => {
    const bad = new Float32Array([NaN, Infinity, -Infinity, 8]);
    const o = resampleHeights(bad, 2, 2, 5);
    expect(Array.from(o).every(Number.isFinite)).toBe(true);
    expect(o[24]).toBe(8);
  });
  it("非法参数抛错", () => {
    expect(() => resampleHeights(src, 2, 2, 1)).toThrow();
    expect(() => resampleHeights(src, 4, 4, 5)).toThrow();
  });
});

describe("Cesium 瓦片坐标与 XYZ 一致", () => {
  it("WebMercatorTilingScheme：y=0 在北，z=1 的 (0,0) 为西北象限", () => {
    const s = new WebMercatorTilingScheme();
    expect(s.getNumberOfXTilesAtLevel(0)).toBe(1);
    expect(s.getNumberOfYTilesAtLevel(0)).toBe(1);
    const nw = s.tileXYToRectangle(0, 0, 1);
    const sw = s.tileXYToRectangle(0, 1, 1);
    expect(nw.north).toBeGreaterThan(sw.north);   // y 小 = 更北
    expect(nw.west).toBeCloseTo(-Math.PI, 6);
    expect(nw.east).toBeCloseTo(0, 6);
    expect(nw.south).toBeCloseTo(0, 6);           // 赤道
  });
});

describe("createTerrariumTerrainProvider", () => {
  const flat = () => Promise.resolve({ rgba: px([128, 0, 0], [128, 0, 0], [128, 0, 0], [128, 0, 0]), width: 2, height: 2 });

  it("tileUrl 替换 {z}/{x}/{y}", () => {
    expect(tileUrl(TERRARIUM_URL, 910, 403, 10)).toBe("https://elevation-tiles-prod.s3.amazonaws.com/terrarium/10/910/403.png");
  });
  it("默认源：z≤12 用 Mapterhorn（全球覆盖、Cloudflare CDN，实测单瓦片 ~400ms），z13 用 AWS（~650ms）", () => {
    expect(defaultTileUrl(4, 3, 2)).toBe("https://tiles.mapterhorn.com/2/4/3.webp");
    expect(defaultTileUrl(1, 1, MAPTERHORN_GLOBAL_MAX_LEVEL)).toContain("tiles.mapterhorn.com/12/");
    expect(defaultTileUrl(1, 1, 13)).toBe("https://elevation-tiles-prod.s3.amazonaws.com/terrarium/13/1/1.png");
  });
  it("在途上限足以撑满一屏：单瓦片 ~0.4–0.7s，8 个并发每秒只能取 ~12 张，全球视角要几十张", () => {
    expect(MAX_CONCURRENT).toBeGreaterThanOrEqual(16);
  });
  it("请求回调使用 (level,x,y) 对应的 URL，返回 samples^2 高度", async () => {
    const urls: string[] = [];
    const p = createTerrariumTerrainProvider({ samples: 5, load: (u) => { urls.push(u); return flat(); } });
    const data = await p.requestTileGeometry(3, 2, 4);
    expect(urls[0]).toBe("https://tiles.mapterhorn.com/4/3/2.webp");
    const p2 = createTerrariumTerrainProvider({ samples: 5, urlTemplate: TERRARIUM_URL, load: (u) => { urls.push(u); return flat(); } });
    await p2.requestTileGeometry(3, 2, 4);
    expect(urls[1]).toContain("terrarium/4/3/2.png");   // 显式模板优先
    expect(data).toBeDefined();
    expect(p.hasWaterMask).toBe(false);
  });
  it("404（load 返回 null）-> 平地，不抛错", async () => {
    const p = createTerrariumTerrainProvider({ samples: 5, load: () => Promise.resolve(null) });
    await expect(p.requestTileGeometry(0, 0, 1)).resolves.toBeDefined();
  });
  it("网络错误 -> promise 拒绝（Cesium 据此用父级上采样）", async () => {
    const p = createTerrariumTerrainProvider({ samples: 5, load: () => Promise.reject(new Error("net")) });
    await expect(p.requestTileGeometry(0, 0, 1)).rejects.toThrow("net");
  });
  it("并发达上限返回 undefined（稍后重试），完成后恢复", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const p = createTerrariumTerrainProvider({
      samples: 5, maxConcurrent: 1, load: async () => { await gate; return flat(); },
    });
    const first = p.requestTileGeometry(0, 0, 1);
    expect(first).toBeDefined();
    expect(p.requestTileGeometry(1, 0, 1)).toBeUndefined();
    release();
    await first;
    expect(p.requestTileGeometry(1, 0, 1)).toBeDefined();
  });
  it("超过 maxLevel 声明无数据", () => {
    const p = createTerrariumTerrainProvider({ maxLevel: 13 });
    expect(p.getTileDataAvailable(0, 0, 13)).toBe(true);
    expect(p.getTileDataAvailable(0, 0, 14)).toBe(false);
  });
});
