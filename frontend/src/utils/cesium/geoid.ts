/**
 * EGM96 大地水准面起伏 N(经度, 纬度)，单位米。椭球高 = 海拔 + N。
 *
 * 为什么需要：Terrarium 地形和 ADS-B 气压高度都是"海拔"（相对大地水准面），而 Cesium 的地球、
 * 3D Tiles（PLATEAU 等）用的是 WGS84 椭球高。两者差的就是 N：东京约 +37 m、印度南端约 -98 m。
 * 不换算时地形整体偏低 N，PLATEAU 建筑看起来就悬空（用户实测东京建筑悬空）。
 *
 * 数据：public/geoid/egm96-30m.i16，由 scripts/geoid_grid.py 从 PROJ 的 us_nga_egm96_15.tif 生成：
 * 0.5° 点栅格 720x361、int16 小端、单位 0.1 m，第 0 行北纬 90°，第 0 列西经 180°。
 */

export const GEOID_W = 720;
export const GEOID_H = 361;
const STEP = 0.5;
export const GEOID_URL = "/geoid/egm96-30m.i16";

export type Geoid = (lon: number, lat: number) => number;

export function createGeoid(grid: Int16Array): Geoid {
  if (grid.length !== GEOID_W * GEOID_H) throw new Error(`geoid: 长度 ${grid.length} 不是 ${GEOID_W}x${GEOID_H}`);
  const at = (c: number, r: number) => grid[r * GEOID_W + (((c % GEOID_W) + GEOID_W) % GEOID_W)] / 10;
  return (lon, lat) => {
    const x = (((lon + 180) % 360) + 360) % 360 / STEP;
    const y = Math.min(GEOID_H - 1, Math.max(0, (90 - lat) / STEP));
    const c0 = Math.floor(x), r0 = Math.min(Math.floor(y), GEOID_H - 2);
    const fx = x - c0, fy = y - r0;
    const top = at(c0, r0) * (1 - fx) + at(c0 + 1, r0) * fx;
    const bot = at(c0, r0 + 1) * (1 - fx) + at(c0 + 1, r0 + 1) * fx;
    return top * (1 - fy) + bot * fy;
  };
}

let cached: Promise<Geoid> | null = null;

/** 加载一次并缓存；失败时退化为 N=0（不阻断地形），下次调用会重试。 */
export function loadGeoid(): Promise<Geoid> {
  if (!cached) {
    cached = fetch(GEOID_URL)
      .then((r) => { if (!r.ok) throw new Error(`geoid ${r.status}`); return r.arrayBuffer(); })
      .then((b) => createGeoid(new Int16Array(b)))
      .catch((e) => {
        console.warn("大地水准面数据加载失败，按 N=0 处理（地形与建筑可能有几十米高差）:", e);
        cached = null;
        return () => 0;
      });
  }
  return cached;
}
