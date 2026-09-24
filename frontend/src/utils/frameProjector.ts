/**
 * 粒子画布（风场/洋流/海浪）专用的逐帧投影器：贴地语义与 map.project() 完全一致，但开着
 * 三维地形时不再对每个点都查一次 DEM。
 *
 * 背景（2026-09-24 实测）：开着三维地形时 map.project() 每次约 58µs（关地形约 0.16µs，差 366 倍），
 * 慢在 terrain.getElevationForLngLat 的 DEM 采样，不在投影矩阵运算。风场 2400 粒子×8 轨迹点
 * ≈1.9 万次/帧 → 单帧 ~1.1s，加上洋流 ~0.67s、海浪 ~0.46s，全图层同开时主线程被 ~2.2s 的长任务
 * 连续占满，整个页面几乎冻结。
 *
 * 做法：把高程按屏幕约 CELL_PX 像素一格缓存（按当前整数缩放级别换算经纬度格距），投影时给
 * MapLibre 自己的 transform.locationToScreenPoint 传一个"带缓存的 terrain 代理"——投影数学仍走
 * 原生实现（平面/三维地球都对），贴地效果不变，只是同一格内的点共用一次 DEM 采样。
 * 缓存 TTL 秒级刷新：DEM 瓦片是流式加载的，刚开地形时查到的 0 不能一直沿用。
 */

import type maplibregl from "maplibre-gl";

const CELL_PX = 24;
const TTL_MS = 3000;

interface CacheState { cache: Map<number, number>; stamp: number; zoomKey: number }
let states = new WeakMap<object, CacheState>();

/** 仅供测试：清空跨帧缓存。 */
export function _resetFrameProjectorCache() { states = new WeakMap(); }

type LL = { lng: number; lat: number };

export function frameProjector(map: maplibregl.Map): (lng: number, lat: number) => { x: number; y: number } {
  const m = map as any;
  const terrain = m.style && m.terrain;
  const transform = m.transform;
  if (!terrain || !transform?.locationToScreenPoint) {
    return (lng, lat) => map.project([lng, lat]);
  }

  const now = performance.now();
  const zoomKey = Math.floor(map.getZoom());
  let st = states.get(map);
  if (!st || now - st.stamp > TTL_MS || st.zoomKey !== zoomKey) {
    st = { cache: new Map(), stamp: now, zoomKey };
    states.set(map, st);
  }
  const cache = st.cache;
  // 512px 瓦片：当前缩放级别下 CELL_PX 像素对应的经度跨度（纬度方向同用此格距，足够平滑）
  const cellDeg = (360 / (512 * 2 ** zoomKey)) * CELL_PX;

  const cached = (ll: LL, sample: () => number) => {
    const ix = Math.round(ll.lng / cellDeg) + 4e6;
    const iy = Math.round(ll.lat / cellDeg) + 4e6;
    const key = ix * 1e7 + iy;
    let e = cache.get(key);
    if (e === undefined) { e = sample(); cache.set(key, e); }
    return e;
  };
  const proxy = {
    getElevationForLngLat: (ll: LL, tr: unknown) => cached(ll, () => terrain.getElevationForLngLat(ll, tr)),
    getElevationForLngLatZoom: (ll: LL, z: number) => cached(ll, () => terrain.getElevationForLngLatZoom(ll, z)),
  };
  // 必须是真正的 LngLat 实例：MapLibre 内部会调 lnglat.wrap()，普通对象会抛错
  // （而画布逐点 try/catch 会把异常吞掉，表现为"修了但毫无改善、粒子也不画了"）。
  // 从 map 自身取构造器，避免这里额外 import maplibre-gl 运行时。
  const LngLatCtor = map.getCenter().constructor as new (lng: number, lat: number) => LL;
  return (lng, lat) => transform.locationToScreenPoint(new LngLatCtor(lng, lat), proxy);
}
