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

// 每条缓存一个 [高程, 过期时刻] 对：一次 Map.get 完成"是否新鲜 + 取值"（此前 has/get/get 三次查表，
// 50+ 图层平移时 fresh/cached 自耗时合计 ~5%）
type Entry = [number, number];
interface Level { m: Map<number, Entry> }
interface CacheState { fine: Level; coarse: Level; zoomKey: number }
const newLevel = (): Level => ({ m: new Map() });
let states = new WeakMap<object, CacheState>();

/** 仅供测试：清空跨帧缓存。 */
export function _resetFrameProjectorCache() { states = new WeakMap(); }

type LL = { lng: number; lat: number };
export type ScreenXY = { x: number; y: number };

const EARTH_RADIUS = 6371008.8; // 与 MapLibre earthRadius 相同
const DEG = Math.PI / 180;

/**
 * 内联投影（OPT-002）：直接用当前相机的投影矩阵算屏幕坐标，数学与 MapLibre 的
 * locationToScreenPoint 逐项一致（见 node_modules/maplibre-gl 的 VerticalPerspectiveTransform /
 * MercatorTransform），但不分配 LngLat / MercatorCoordinate / 展开数组 / Point 对象。
 * 50+ 图层平移时 locationToScreenPoint 链（含对象分配与 GC）占主线程 ~25%。
 * 拿不到所需的内部矩阵（MapLibre 升级改名等）时返回 null，调用方退回原生实现。
 */
type Inline = (lng: number, lat: number, elev: number, out: ScreenXY) => void;
function inlineProjector(transform: any): { project: Inline; globe: boolean; tileZoom: number; ct: any } | null {
  const ct = transform.currentTransform ?? transform;
  const gm: ArrayLike<number> | undefined = ct._globeViewProjMatrixNoCorrection;
  const w: number = ct.width, h: number = ct.height;
  if (gm && gm.length === 16 && typeof ct._projectSurfacePointToScreen === "function") {
    const m0 = gm[0], m1 = gm[1], m3 = gm[3], m4 = gm[4], m5 = gm[5], m7 = gm[7];
    const m8 = gm[8], m9 = gm[9], m11 = gm[11], m12 = gm[12], m13 = gm[13], m15 = gm[15];
    return {
      globe: true, ct, tileZoom: ct._helper?._tileZoom,
      project: (lng, lat, elev, out) => {
        const lr = lng * DEG, ar = lat * DEG;
        const s = 1 + elev / EARTH_RADIUS;
        const cl = Math.cos(ar) * s;
        const x = Math.sin(lr) * cl, y = Math.sin(ar) * s, z = Math.cos(lr) * cl;
        // gl-matrix 列主序：out[i] = m[i]x + m[4+i]y + m[8+i]z + m[12+i]
        const cw = m3 * x + m7 * y + m11 * z + m15;
        out.x = (((m0 * x + m4 * y + m8 * z + m12) / cw) * 0.5 + 0.5) * w;
        out.y = ((-(m1 * x + m5 * y + m9 * z + m13) / cw) * 0.5 + 0.5) * h;
      },
    };
  }
  const pm3: ArrayLike<number> | undefined = ct._pixelMatrix3D;
  const pm: ArrayLike<number> | undefined = ct._pixelMatrix;
  const ws: number = ct.worldSize;
  if (pm3 && pm && pm3.length === 16 && pm.length === 16 && Number.isFinite(ws) && typeof ct.coordinatePoint === "function") {
    const mk = (m: ArrayLike<number>) => {
      const m0 = m[0], m1 = m[1], m3 = m[3], m4 = m[4], m5 = m[5], m7 = m[7];
      const m8 = m[8], m9 = m[9], m11 = m[11], m12 = m[12], m13 = m[13], m15 = m[15];
      return (mx: number, my: number, e: number, out: ScreenXY) => {
        const pw = m3 * mx + m7 * my + m11 * e + m15;
        out.x = (m0 * mx + m4 * my + m8 * e + m12) / pw;
        out.y = (m1 * mx + m5 * my + m9 * e + m13) / pw;
      };
    };
    const with3D = mk(pm3), flat = mk(pm);
    return {
      globe: false, ct, tileZoom: NaN,
      project: (lng, lat, elev, out) => {
        const mx = ((180 + lng) / 360) * ws;
        const my = ((180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) / 360) * ws;
        // 与原生一致：有地形用 _pixelMatrix3D（高程单位为米），无地形用 _pixelMatrix、高程 0
        (Number.isNaN(elev) ? flat : with3D)(mx, my, Number.isNaN(elev) ? 0 : elev, out);
      },
    };
  }
  return null;
}

/**
 * 返回本帧的投影函数。注意：为免每点分配对象，快路径返回的是**同一个复用对象**，
 * 调用方必须在下一次调用前读完 x/y（粒子画布逐点立即读取，满足此约束）。
 */
export function frameProjector(map: maplibregl.Map): (lng: number, lat: number) => ScreenXY {
  const m = map as any;
  const terrain = m.style && m.terrain;
  const transform = m.transform;
  const out: ScreenXY = { x: 0, y: 0 };
  const inl = transform ? inlineProjector(transform) : null;
  if (!terrain || !transform?.locationToScreenPoint) {
    if (inl) return (lng, lat) => { inl.project(lng, lat, inl.globe ? 0 : NaN, out); return out; };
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
  const coarseDeg = cellDeg * COARSE_FACTOR;
  let fineBudget = FINE_SAMPLES, coarseBudget = COARSE_SAMPLES;

  const keyOf = (lng: number, lat: number, deg: number) =>
    (Math.round(lng / deg) + 4e6) * 1e7 + (Math.round(lat / deg) + 4e6);
  const store = (lv: Level, key: number, e: number) => {
    lv.m.set(key, [e, now + TTL_MIN_MS + Math.random() * TTL_JITTER_MS]);
  };

  const cachedElev = (lng: number, lat: number, sample: () => number) => {
    const fk = keyOf(lng, lat, cellDeg);
    const fe = fine.m.get(fk);
    if (fe && now <= fe[1]) return fe[0];
    const ck = keyOf(lng, lat, coarseDeg);
    const ce = coarse.m.get(ck);
    const coarseFresh = !!ce && now <= ce[1];
    if (fineBudget > 0) {
      fineBudget--;
      const e = sample();
      store(fine, fk, e);
      if (!coarseFresh) store(coarse, ck, e);
      return e;
    }
    if (coarseFresh) return ce![0];
    if (coarseBudget > 0) {
      coarseBudget--;
      const e = sample();
      store(coarse, ck, e);
      return e;
    }
    // 预算全部用尽：宁可用过期旧值也不退回 0（退回 0 会让山区轨迹瞬间掉到海平面）
    return fe?.[0] ?? ce?.[0] ?? 0;
  };
  // 必须是真正的 LngLat 实例：MapLibre 内部会调 lnglat.wrap()，普通对象会抛错
  // （而画布逐点 try/catch 会把异常吞掉，表现为"修了但毫无改善、粒子也不画了"）。
  // 从 map 自身取构造器，避免这里额外 import maplibre-gl 运行时。只在缓存未命中时才构造。
  const LngLatCtor = map.getCenter().constructor as new (lng: number, lat: number) => LL;

  if (inl) {
    // 高程取法与原生 locationToScreenPoint 一致：三维地球按 tileZoom 取、平面按 covering tiles 取
    const sampleAt = inl.globe && Number.isFinite(inl.tileZoom)
      ? (lng: number, lat: number) => terrain.getElevationForLngLatZoom(new LngLatCtor(lng, lat), inl.tileZoom)
      : (lng: number, lat: number) => terrain.getElevationForLngLat(new LngLatCtor(lng, lat), inl.ct);
    return (lng, lat) => {
      const e = cachedElev(lng, lat, () => sampleAt(lng, lat));
      inl.project(lng, lat, e, out);
      return out;
    };
  }

  const proxy = {
    getElevationForLngLat: (ll: LL, tr: unknown) => cachedElev(ll.lng, ll.lat, () => terrain.getElevationForLngLat(ll, tr)),
    getElevationForLngLatZoom: (ll: LL, z: number) => cachedElev(ll.lng, ll.lat, () => terrain.getElevationForLngLatZoom(ll, z)),
  };
  return (lng, lat) => transform.locationToScreenPoint(new LngLatCtor(lng, lat), proxy);
}
