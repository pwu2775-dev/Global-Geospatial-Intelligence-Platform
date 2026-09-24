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
 * 缓存条目按带抖动的 TTL 逐个刷新：DEM 瓦片是流式加载的，刚开地形时查到的 0 不能一直沿用。
 */

import type maplibregl from "maplibre-gl";

// 48px：地图级缩放下同格内高程差对屏幕位置的影响肉眼不可见；24px 时平移中每帧仍有上百次
// 缓存未命中（粒子不断跨格），每次 DEM 采样 ~94µs，实测占平移帧 ~20ms。
const CELL_PX = 48;
// 按条目过期（8–14s 随机）而不是整表定时清空：整表清空会让数百次 DEM 采样挤在同一帧里造成卡顿尖峰。
const TTL_MIN_MS = 8000;
const TTL_JITTER_MS = 6000;

// 每帧（每次 frameProjector 调用）DEM 采样预算：倾斜视角下粒子在地理坐标上移动很快、不断跨入新格，
// 无预算时实测 205 次/帧 × ~200µs = 40ms。预算内先补精细格，另留少量给粗格（8 倍格距）；
// 预算用尽时用粗格高程顶上（最坏偏几个像素），精细格在后续帧逐步补齐。
const FINE_SAMPLES = 12;
const COARSE_SAMPLES = 4;
export const DEM_SAMPLES_PER_FRAME = FINE_SAMPLES + COARSE_SAMPLES;
const COARSE_FACTOR = 8;

interface Level { value: Map<number, number>; expiry: Map<number, number> }
interface CacheState { fine: Level; coarse: Level; zoomKey: number }
const newLevel = (): Level => ({ value: new Map(), expiry: new Map() });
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
  if (!st || st.zoomKey !== zoomKey) {
    st = { fine: newLevel(), coarse: newLevel(), zoomKey };
    states.set(map, st);
  }
  const { fine, coarse } = st;
  // 512px 瓦片：当前缩放级别下 CELL_PX 像素对应的经度跨度（纬度方向同用此格距，足够平滑）
  const cellDeg = (360 / (512 * 2 ** zoomKey)) * CELL_PX;
  let fineBudget = FINE_SAMPLES, coarseBudget = COARSE_SAMPLES;

  const keyOf = (ll: LL, deg: number) =>
    (Math.round(ll.lng / deg) + 4e6) * 1e7 + (Math.round(ll.lat / deg) + 4e6);
  const fresh = (lv: Level, key: number) => lv.value.has(key) && now <= lv.expiry.get(key)!;
  const store = (lv: Level, key: number, e: number) => {
    lv.value.set(key, e);
    lv.expiry.set(key, now + TTL_MIN_MS + Math.random() * TTL_JITTER_MS);
  };

  const cached = (ll: LL, sample: () => number) => {
    const fk = keyOf(ll, cellDeg);
    if (fresh(fine, fk)) return fine.value.get(fk)!;
    const ck = keyOf(ll, cellDeg * COARSE_FACTOR);
    if (fineBudget > 0) {
      fineBudget--;
      const e = sample();
      store(fine, fk, e);
      if (!fresh(coarse, ck)) store(coarse, ck, e);
      return e;
    }
    if (fresh(coarse, ck)) return coarse.value.get(ck)!;
    if (coarseBudget > 0) {
      coarseBudget--;
      const e = sample();
      store(coarse, ck, e);
      return e;
    }
    // 预算全部用尽：宁可用过期旧值也不退回 0（退回 0 会让山区轨迹瞬间掉到海平面）
    return fine.value.get(fk) ?? coarse.value.get(ck) ?? 0;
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
