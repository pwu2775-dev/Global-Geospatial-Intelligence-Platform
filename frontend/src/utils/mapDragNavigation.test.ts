/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { installMapDragNavigation } from "./mapDragNavigation";

function fixture(inTool = false) {
  const canvas = document.createElement("canvas");
  document.body.appendChild(canvas);
  const camera = { zoom: 10, bearing: 5, pitch: 20 };
  const map = {
    getCanvas: () => canvas,
    getZoom: () => camera.zoom,
    getBearing: () => camera.bearing,
    getPitch: () => camera.pitch,
    getMinZoom: () => 1,
    getMaxZoom: () => 24,
    getMaxPitch: () => 85,
    stop: vi.fn(),
    jumpTo: vi.fn((next) => Object.assign(camera, next)),
  };
  const jobs = new Map<number, () => void>();
  let id = 0;
  const scheduler = {
    request: (fn: () => void) => { jobs.set(++id, fn); return id; },
    cancel: (key: number) => { jobs.delete(key); },
  };
  const active = vi.fn();
  const dispose = installMapDragNavigation(map, () => inTool, active, scheduler);
  const down = (button: number) => canvas.dispatchEvent(new MouseEvent("mousedown", { button, clientX: 100, clientY: 100, bubbles: true }));
  const move = (x: number, y: number) => window.dispatchEvent(new MouseEvent("mousemove", { clientX: x, clientY: y }));
  const tick = () => { const all = [...jobs.values()]; jobs.clear(); all.forEach(fn => fn()); };
  return { map, canvas, camera, active, jobs, down, move, tick, cleanup: () => { dispose(); canvas.remove(); } };
}

describe("map drag navigation", () => {
  it("中键高速移动合成每帧一次原子更新，保留全部位移", () => {
    const f = fixture();
    try {
      f.down(1);
      for (let i = 1; i <= 12; i++) f.move(100 + i, 100 - i);
      expect(f.map.jumpTo).not.toHaveBeenCalled();
      expect(f.jobs.size).toBe(1);
      f.tick();
      expect(f.map.jumpTo).toHaveBeenCalledTimes(1);
      expect(f.camera.bearing).toBeCloseTo(9.8);
      expect(f.camera.pitch).toBeCloseTo(24.8);
      expect(f.active).toHaveBeenCalledWith(true);
    } finally { f.cleanup(); }
  });

  it("右拖缩放按帧合批，松手立即提交最后位置并结束手势", () => {
    const f = fixture();
    try {
      f.down(2);
      f.move(100, 110);
      f.move(100, 120);
      window.dispatchEvent(new MouseEvent("mouseup", { button: 2 }));
      expect(f.map.jumpTo).toHaveBeenCalledTimes(1);
      expect(f.camera.zoom).toBeCloseTo(9.78);
      expect(f.jobs.size).toBe(0);
      expect(f.active.mock.calls).toEqual([[true], [false]]);
      f.tick();
      expect(f.map.jumpTo).toHaveBeenCalledTimes(1);
    } finally { f.cleanup(); }
  });

  it("触及俯仰边界后反向移动立即生效，不累计超限余量", () => {
    const f = fixture();
    try {
      f.down(1);
      f.move(100, -1000);
      f.move(100, -990);
      f.tick();
      expect(f.camera.pitch).toBe(81);
    } finally { f.cleanup(); }
  });

  it("失焦结束手势，卸载取消待提交帧，之后移动不会改相机", () => {
    const f = fixture();
    f.down(1);
    f.move(120, 90);
    window.dispatchEvent(new Event("blur"));
    expect(f.active).toHaveBeenLastCalledWith(false);
    f.map.jumpTo.mockClear();
    f.move(140, 70);
    f.tick();
    expect(f.map.jumpTo).not.toHaveBeenCalled();
    f.down(1);
    f.move(160, 60);
    f.cleanup();
    f.tick();
    expect(f.map.jumpTo).not.toHaveBeenCalled();
  });

  it("测量/框选工具的右键保留给工具，左键仍交给原生平移", () => {
    const f = fixture(true);
    try {
      f.down(2);
      f.move(130, 90);
      f.down(0);
      f.move(150, 70);
      f.tick();
      expect(f.map.jumpTo).not.toHaveBeenCalled();
      expect(f.active).not.toHaveBeenCalled();
    } finally { f.cleanup(); }
  });
});
