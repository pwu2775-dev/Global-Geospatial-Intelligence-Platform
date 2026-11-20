import { describe, expect, it } from "vitest";
import { installGestureCoalescing, isCameraBusy } from "./cameraGesture";

function fakeMap() {
  const log: string[] = [];
  const map = {
    fire(ev: string | { type: string }) { log.push(typeof ev === "string" ? ev : ev.type); return map; },
    isMoving: () => false,
  };
  return { map: map as any, log };
}
// 模拟 jumpTo 一帧发出的完整事件序列
const jump = (map: any) => { for (const t of ["movestart", "zoomstart", "move", "zoom", "zoomend", "moveend"]) map.fire({ type: t }); };

describe("自定义拖拽的相机事件合并", () => {
  it("手势中多帧 jumpTo 只发一次 start、逐帧 move 照发、结束时补发一次 end", () => {
    const { map, log } = fakeMap();
    const g = installGestureCoalescing(map);
    g.begin();
    jump(map); jump(map); jump(map);
    expect(log.filter((t) => t === "moveend")).toHaveLength(0);
    expect(log.filter((t) => t === "move")).toHaveLength(3);
    expect(log.filter((t) => t === "movestart")).toHaveLength(1);
    g.end();
    expect(log.slice(-2)).toEqual(["zoomend", "moveend"]);
    expect(log.filter((t) => t === "moveend")).toHaveLength(1);
  });

  it("手势外不干预（jumpTo/flyTo 的事件原样发出）", () => {
    const { map, log } = fakeMap();
    installGestureCoalescing(map);
    jump(map);
    expect(log).toEqual(["movestart", "zoomstart", "move", "zoom", "zoomend", "moveend"]);
  });

  it("isCameraBusy 在自定义拖拽中为真（map.isMoving() 此时为假）", () => {
    const { map } = fakeMap();
    const g = installGestureCoalescing(map);
    expect(isCameraBusy(map)).toBe(false);
    g.begin(); expect(isCameraBusy(map)).toBe(true);
    g.end(); expect(isCameraBusy(map)).toBe(false);
  });

  it("重复安装是幂等的，不会把 fire 包两层", () => {
    const { map, log } = fakeMap();
    const a = installGestureCoalescing(map), b = installGestureCoalescing(map);
    a.begin(); jump(map); b.end();
    expect(log.filter((t) => t === "moveend")).toHaveLength(1);
  });
});
