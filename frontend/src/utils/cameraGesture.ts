/**
 * 自定义拖拽手势（右键缩放 / 中键俯仰旋转，见 mapDragNavigation）的事件合并。
 *
 * 问题（OPT-002）：自定义拖拽每帧调用一次 jumpTo，而 jumpTo 每次都会完整发出
 * movestart → move → moveend（以及 zoom/rotate/pitch 的 start/end）。于是拖拽期间：
 *   - 所有监听 moveend 的图层每帧都重新拉数据（船舶、气象网格、粒子网格……），主线程和网络被打满；
 *   - map.isMoving() 在帧与帧之间为 false，粒子画布按"静止"降到约 30Hz 重画，跟不上底图。
 * 原生左键平移只在手势开始/结束各发一次 start/end——这里让自定义拖拽与之一致：
 *   手势中每种 *start 只放行第一次，*end 全部暂扣，手势结束时按 zoomend/rotateend/pitchend/moveend
 *   顺序各补发一次；逐帧的 move/zoom/rotate/pitch 照常发出（叠加层跟随相机不受影响）。
 *
 * 不覆盖 map.isMoving()：那会让 MapLibre 在拖拽中限流栅格瓦片请求（ImageRequest throttle），
 * 用户要求加载观感不能变差。应用代码用 isCameraBusy(map) 判断"相机正被操作"。
 */
import type maplibregl from "maplibre-gl";

const START = new Set(["movestart", "zoomstart", "rotatestart", "pitchstart"]);
const END_ORDER = ["zoomend", "rotateend", "pitchend", "moveend"];
const END = new Set(END_ORDER);

interface GestureState { active: boolean; started: Set<string>; ended: Set<string> }
const states = new WeakMap<object, GestureState>();

type Fire = (event: unknown, props?: unknown) => unknown;
const typeOf = (event: unknown) => (typeof event === "string" ? event : (event as { type?: string } | null)?.type ?? "");

/** 安装在 map 实例上（幂等），返回手势开始/结束的控制函数。 */
export function installGestureCoalescing(map: maplibregl.Map) {
  const m = map as unknown as { fire: Fire };
  let st = states.get(map);
  if (!st) {
    const s: GestureState = { active: false, started: new Set(), ended: new Set() };
    st = s;
    states.set(map, s);
    const orig = m.fire.bind(map) as Fire;
    m.fire = (event, props) => {
      if (s.active) {
        const t = typeOf(event);
        if (START.has(t)) { if (s.started.has(t)) return map; s.started.add(t); }
        else if (END.has(t)) { s.ended.add(t); return map; }
      }
      return orig(event, props);
    };
    (m as unknown as { __ggipFireOrig: Fire }).__ggipFireOrig = orig;
  }
  const s = st;
  return {
    begin() { s.active = true; s.started.clear(); s.ended.clear(); },
    end() {
      if (!s.active) return;
      s.active = false;
      const orig = (m as unknown as { __ggipFireOrig: Fire }).__ggipFireOrig;
      for (const t of END_ORDER) if (s.ended.has(t)) orig(t);
      s.started.clear(); s.ended.clear();
    },
  };
}

/** 相机正被操作：原生手势/动画（isMoving）或自定义右键/中键拖拽进行中。 */
export function isCameraBusy(map: maplibregl.Map): boolean {
  return !!states.get(map)?.active || map.isMoving();
}
