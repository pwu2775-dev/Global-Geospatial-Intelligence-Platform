import { describe, it, expect } from "vitest";
import { GeographicTilingScheme } from "cesium";
import {
  decodeTerrarium, tileUrl, createTerrariumTerrainProvider, TERRARIUM_URL,
  defaultTileUrl, MAPTERHORN_GLOBAL_MAX_LEVEL, MAX_CONCURRENT,
  geoTileRect, mercatorZoomFor, mercatorLocate, sampleTile, polarBlend,
  tilesForGeoTile, heightsForGeoTile, POLE_HEIGHT_NORTH, POLE_HEIGHT_SOUTH, MERCATOR_MAX_LAT, GEO_MAX_LEVEL, TERRARIUM_MAX_LEVEL,
  type HeightTile,
} from "./terrariumTerrain";

const px = (...p: number[][]) => new Uint8ClampedArray(p.flatMap(([r, g, b]) => [r, g, b, 255]));
const constTile = (h: number, size = 4): HeightTile => ({ heights: new Float32Array(size * size).fill(h), size });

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

describe("经纬度瓦片（覆盖两极，Mercator 方案到 ±85.05° 为止会在两极留洞）", () => {
  it("geoTileRect 与 Cesium GeographicTilingScheme 一致：level 0 为 2x1，y=0 在北", () => {
    const s = new GeographicTilingScheme();
    for (const [x, y, l] of [[0, 0, 0], [1, 0, 0], [3, 2, 4], [40, 7, 5]]) {
      const r = s.tileXYToRectangle(x, y, l);
      const g = geoTileRect(x, y, l);
      const deg = 180 / Math.PI;
      expect(g.west).toBeCloseTo(r.west * deg, 9);
      expect(g.east).toBeCloseTo(r.east * deg, 9);
      expect(g.north).toBeCloseTo(r.north * deg, 9);
      expect(g.south).toBeCloseTo(r.south * deg, 9);
    }
  });

  it("mercatorZoomFor：赤道取 level+1（经度跨度相同），高纬按 1/cos 降级，避免一张瓦片要取十几行 Mercator 瓦片", () => {
    expect(mercatorZoomFor(4, 0, 13)).toBe(5);
    expect(mercatorZoomFor(4, 62, 13)).toBe(4);      // 1/cos62≈2.13 → 降 1 级
    expect(mercatorZoomFor(4, -80, 13)).toBe(3);     // 1/cos80≈5.76 → 降 2 级
    expect(mercatorZoomFor(12, 0, 13)).toBe(13);
    expect(mercatorZoomFor(20, 0, 13)).toBe(13);     // 不超过数据最深级
    expect(mercatorZoomFor(0, 89.9, 13)).toBe(0);    // 不低于 0
  });

  it("mercatorLocate：经纬度 -> Mercator 瓦片号 + 瓦片内比例（0..1，y 向南）", () => {
    expect(mercatorLocate(-180, 0, 1)).toMatchObject({ tx: 0, ty: 1, fx: 0, fy: 0 });
    const p = mercatorLocate(90, 0, 1);
    expect(p.tx).toBe(1);
    expect(p.fx).toBeCloseTo(0.5, 9);
    // 越过 Mercator 边界的纬度夹到边界：最北一行的顶边
    expect(mercatorLocate(10, 89, 3)).toMatchObject({ ty: 0 });
    expect(mercatorLocate(10, 89, 3).fy).toBeCloseTo(0, 6);
    expect(mercatorLocate(10, -89, 3)).toMatchObject({ ty: 7 });
    expect(mercatorLocate(10, -89, 3).fy).toBeCloseTo(1, 6);
    // 东边界 180° 不越界
    expect(mercatorLocate(180, 0, 2).tx).toBe(3);
  });

  it("sampleTile 双线性：像素中心在 (i+0.5)/size，边缘夹紧", () => {
    const t: HeightTile = { heights: new Float32Array([0, 10, 20, 30]), size: 2 };
    expect(sampleTile(t, 0.5, 0.5)).toBeCloseTo(15, 6);
    expect(sampleTile(t, 0, 0)).toBe(0);
    expect(sampleTile(t, 1, 1)).toBe(30);
    expect(sampleTile(t, 0.5, 0)).toBeCloseTo(5, 6);
    expect(sampleTile({ heights: new Float32Array([NaN, 1, 1, 1]), size: 2 }, 0, 0)).toBe(0);
  });

  it("polarBlend：Mercator 范围内不变；越界后线性过渡到极点高程（北极海平面、南极冰盖）", () => {
    expect(polarBlend(123, 80)).toBe(123);
    expect(polarBlend(123, MERCATOR_MAX_LAT)).toBeCloseTo(123, 6);
    expect(polarBlend(123, 90)).toBe(POLE_HEIGHT_NORTH);
    expect(polarBlend(123, -90)).toBe(POLE_HEIGHT_SOUTH);
    const mid = (90 + MERCATOR_MAX_LAT) / 2;
    expect(polarBlend(100, -mid)).toBeCloseTo((100 + POLE_HEIGHT_SOUTH) / 2, 6);
  });

  it("tilesForGeoTile：需要的 Mercator 瓦片少（赤道 ≤2，极区也 ≤4），且都在合法范围内", () => {
    const eq = tilesForGeoTile(32, 15, 5, 65, 13);   // 赤道附近
    expect(eq.length).toBeGreaterThan(0);
    expect(eq.length).toBeLessThanOrEqual(2);
    const polar = tilesForGeoTile(0, 0, 5, 65, 13);   // 北极
    expect(polar.length).toBeLessThanOrEqual(4);
    for (const t of [...eq, ...polar]) {
      const n = 2 ** t.z;
      expect(t.x).toBeGreaterThanOrEqual(0); expect(t.x).toBeLessThan(n);
      expect(t.y).toBeGreaterThanOrEqual(0); expect(t.y).toBeLessThan(n);
    }
  });

  it("heightsForGeoTile：常数源 -> 常数高度；北极行（第 0 行）收敛到同一极点高程，不会一圈参差", () => {
    const eq = heightsForGeoTile(32, 15, 5, 9, 13, () => constTile(500));
    expect(eq.length).toBe(81);
    expect(Array.from(eq).every((h) => h === 500)).toBe(true);
    const north = heightsForGeoTile(0, 0, 5, 9, 13, () => constTile(500));
    for (let i = 0; i < 9; i++) expect(north[i]).toBe(POLE_HEIGHT_NORTH);
    // 缺失的源瓦片（404/未取到）按 0 处理
    const miss = heightsForGeoTile(32, 15, 5, 5, 13, () => null);
    expect(Array.from(miss).every((h) => h === 0)).toBe(true);
  });

  it("加上大地水准面起伏：Terrarium 是海拔，Cesium 要椭球高（否则 PLATEAU 等椭球高建筑悬空）", () => {
    const seen: [number, number][] = [];
    const h = heightsForGeoTile(32, 15, 5, 3, 13, () => constTile(500), (lon, lat) => { seen.push([lon, lat]); return 37; });
    expect(Array.from(h).every((v) => v === 537)).toBe(true);
    // 起伏按每个样点自己的经纬度取：瓦片西北角 (0°, 5.625°)
    expect(seen[0][0]).toBeCloseTo(0, 9);
    expect(seen[0][1]).toBeCloseTo(5.625, 9);
  });

  it("provider 等大地水准面就绪后再出高度，并把 N 加进去", async () => {
    const flat0 = () => Promise.resolve({ rgba: px([128, 0, 0], [128, 0, 0], [128, 0, 0], [128, 0, 0]), width: 2, height: 2 });
    let calls = 0;
    const p = createTerrariumTerrainProvider({ samples: 5, load: flat0, geoid: () => Promise.resolve(() => { calls++; return 37; }) });
    const data = await p.requestTileGeometry(32, 15, 5);
    expect(data).toBeDefined();
    expect(calls).toBe(25);   // 5x5 个样点各取一次 N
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
  it("用经纬度瓦片方案（覆盖两极）", () => {
    expect(createTerrariumTerrainProvider().tilingScheme).toBeInstanceOf(GeographicTilingScheme);
  });
  it("请求回调按 tilesForGeoTile 取源瓦片，返回 samples^2 高度；显式模板优先", async () => {
    const urls: string[] = [];
    const p = createTerrariumTerrainProvider({ samples: 5, load: (u) => { urls.push(u); return flat(); } });
    const data = await p.requestTileGeometry(32, 15, 5);
    const need = tilesForGeoTile(32, 15, 5, 5, 13).map((t) => defaultTileUrl(t.x, t.y, t.z));
    expect(urls.sort()).toEqual(need.sort());
    expect(data).toBeDefined();
    const urls2: string[] = [];
    const p2 = createTerrariumTerrainProvider({ samples: 5, urlTemplate: TERRARIUM_URL, load: (u) => { urls2.push(u); return flat(); } });
    await p2.requestTileGeometry(32, 15, 5);
    expect(urls2.every((u) => u.includes("terrarium/"))).toBe(true);
  });
  it("同一源瓦片被相邻请求复用（缓存），不重复下载", async () => {
    let n = 0;
    const p = createTerrariumTerrainProvider({ samples: 5, load: () => { n++; return flat(); } });
    await p.requestTileGeometry(32, 15, 5);
    const first = n;
    await p.requestTileGeometry(32, 15, 5);
    expect(n).toBe(first);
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
  it("超过最深级别声明无数据（经纬度 level L 对应 Mercator z=L+1，数据到 z13）", () => {
    const p = createTerrariumTerrainProvider();
    // 源数据封顶在 Mapterhorn z12（AWS z13 在东京有高达 90 m 的噪声，实测相邻像素差 42 m，draped 影像会"融化"）；
    // 经纬度网格再细两级，从 z12 源图双线性取样，网格更密但不引入噪声
    expect(TERRARIUM_MAX_LEVEL).toBe(12);
    expect(GEO_MAX_LEVEL).toBe(13);
    expect(p.getTileDataAvailable(0, 0, 13)).toBe(true);
    expect(p.getTileDataAvailable(0, 0, 14)).toBe(false);
  });
  it("任何经纬度级别取的源瓦片都不超过 z12（不再用 AWS 的噪声级别）", () => {
    const need = tilesForGeoTile(7000, 2800, GEO_MAX_LEVEL, 65, TERRARIUM_MAX_LEVEL);
    expect(need.length).toBeGreaterThan(0);
    for (const t of need) expect(t.z).toBeLessThanOrEqual(12);
  });
});
