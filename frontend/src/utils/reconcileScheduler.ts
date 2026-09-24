/**
 * 中央 reconcile 调度器。
 *
 * 背景：此前 29 个图层组件各自独立监听 map 的 "styledata"（部分还加了 "idle"）
 * 事件，每次触发都各自重跑一遍"图层是否存在"的判空。这两个事件本身高频——
 * 切底图、任意一个图层的增删、瓦片加载都会触发——29 个监听器叠加是不必要的
 * 开销；更关键的是，新增图层时很容易忘记补 idle 兜底：只监听 styledata 有
 * 竞态（开关的那一刻 isStyleLoaded() 恰好为 false 时静默失败，此后未必再有
 * styledata 补触发），此前就因为这个疏漏出过"图层要反复开关才显示"的 bug。
 *
 * 改为整个应用只挂一对 styledata/idle 监听器（无论注册了多少图层），各图层
 * 用 useReconcile() 注册自己的幂等回调；触发时用 rAF 合批——同一帧内接连
 * 触发多次的 styledata 事件只会让每个回调跑一次，而不是狂跑很多遍。
 *
 * 严格限定用途：回调必须是**纯结构性**的（按需 addLayer/removeLayer，
 * 不调用 setData/removeSource+addSource 之类的数据写入）。数据驱动的更新
 * 应由数据变化的 useEffect 直接触发，不该挂到 map 生命周期事件上——挂上去
 * 正是此前部分图层必须写"故意不加 idle"警告注释的原因：会形成
 * idle→回调→setData→(渲染新帧)→idle→… 的刷新死循环。
 */

import type maplibregl from "maplibre-gl";
import { isMapActive, registerMapDisposer } from "./mapLifecycle";

interface Registry {
  callbacks: Set<() => void>;
  scheduledFrame: number | null;
  disposed: boolean;
  onStyleData: () => void;
  onIdle: () => void;
  /** 自激循环检测：当前 1 秒窗口起点、窗口内执行次数、连续"过热"窗口数、是否已警告 */
  loop: { windowStart: number; runs: number; hotWindows: number; warned: boolean };
}

// 正常情况下 styledata/idle 只在交互、瓦片加载、图层开关时触发，每秒寥寥几次；
// 连续 3 个 1 秒窗口都 >= 30 次，基本可以断定某个回调在自己触发自己（见文件头注释）。
// 2026-09-24 真实事故：13 个图层在回调里无条件 setData/setPaintProperty，44 图层同开时
// 地图静止也以 ~35 次/秒重绘，用户体感"严重卡顿"——这个检测让下一次同类违约在开发时就可见。
const LOOP_RUNS_PER_SEC = 30;
const LOOP_HOT_WINDOWS = 3;

function trackLoop(reg: Registry) {
  const now = performance.now();
  const l = reg.loop;
  if (now - l.windowStart >= 1000) {
    l.hotWindows = l.runs >= LOOP_RUNS_PER_SEC ? l.hotWindows + 1 : 0;
    l.windowStart = now;
    l.runs = 0;
  }
  l.runs++;
  if (!l.warned && l.hotWindows >= LOOP_HOT_WINDOWS) {
    l.warned = true;
    console.warn(
      "[reconcileScheduler] reconcile 持续以帧率级频率重跑，疑似某个回调非幂等（在回调里无条件 setData/setPaintProperty/setLayoutProperty）。"
      + "推送数据请用 utils/mapSourceSync 的 syncGeoJSONData / setPaintIfChanged。",
    );
  }
}

const registries = new WeakMap<maplibregl.Map, Registry>();

function ensureRegistry(map: maplibregl.Map): Registry {
  let reg = registries.get(map);
  if (reg) return reg;

  const runAll = () => {
    reg!.scheduledFrame = null;
    if (reg!.disposed || !isMapActive(map)) return;
    trackLoop(reg!);
    for (const cb of reg!.callbacks) {
      try { cb(); } catch (e) { console.warn("[reconcileScheduler]", e); }
    }
  };
  const schedule = () => {
    if (reg!.disposed || !isMapActive(map) || reg!.scheduledFrame !== null) return;
    reg!.scheduledFrame = requestAnimationFrame(runAll);
  };

  reg = {
    callbacks: new Set(),
    scheduledFrame: null,
    disposed: false,
    onStyleData: schedule,
    onIdle: schedule,
    loop: { windowStart: performance.now(), runs: 0, hotWindows: 0, warned: false },
  };
  registries.set(map, reg);
  map.on("styledata", reg.onStyleData);
  map.on("idle", reg.onIdle);
  registerMapDisposer(map, () => {
    if (reg!.disposed) return;
    reg!.disposed = true;
    if (reg!.scheduledFrame !== null) {
      cancelAnimationFrame(reg!.scheduledFrame);
      reg!.scheduledFrame = null;
    }
    map.off("styledata", reg!.onStyleData);
    map.off("idle", reg!.onIdle);
    reg!.callbacks.clear();
    registries.delete(map);
  });
  return reg;
}

/**
 * 注册一个结构性 reconcile 回调：立即执行一次，此后每逢 map 的
 * styledata/idle 事件（rAF 合批）重新执行。返回取消注册函数。
 *
 * 回调必须幂等、不产生副作用式的数据写入——多次连续调用（包括同一帧内
 * 因合批而只跑一次、也包括横跨多帧的重复调用）结果必须一致。
 */
export function registerReconciler(map: maplibregl.Map, callback: () => void): () => void {
  if (!isMapActive(map)) return () => {};
  const reg = ensureRegistry(map);
  if (reg.disposed) return () => {};
  reg.callbacks.add(callback);
  // 与批处理路径同样保护：某一个图层的回调出错不该连带阻断其他图层的注册/挂载。
  try { callback(); } catch (e) { console.warn("[reconcileScheduler]", e); }
  return () => { reg.callbacks.delete(callback); };
}
