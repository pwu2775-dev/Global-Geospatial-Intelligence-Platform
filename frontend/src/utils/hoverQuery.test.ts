import { describe, expect, it, vi } from "vitest";
import { createHoverQuery, groupHoverLayers } from "./hoverQuery";

function scheduler() {
  let id = 0;
  const pending = new Map<number, () => void>();
  return {
    request: (fn: () => void) => { pending.set(++id, fn); return id; },
    cancel: (key: number) => { pending.delete(key); },
    tick: () => { const jobs = [...pending.values()]; pending.clear(); jobs.forEach(fn => fn()); },
    get size() { return pending.size; },
  };
}

describe("hoverQuery", () => {
  it("按源分组，跳过已移除/隐藏图层，保留各源内顺序", () => {
    const layers: any = { a: { source: "x" }, b: { source: "y" }, c: { source: "x" }, d: { source: "z", visibility: "none" } };
    expect(groupHoverLayers(["a", "b", "c", "d", "missing"], id => layers[id])).toEqual([["a", "c"], ["b"]]);
  });

  it("悬停查询分帧执行，命中即停止，避免一次扫描所有数据源", () => {
    const s = scheduler(), query = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true), done = vi.fn();
    const h = createHoverQuery(query, done, s);
    h.request({ x: 3, y: 5 }, [["a"], ["b"], ["c"]]);
    expect(query).not.toHaveBeenCalled();
    s.tick();
    expect(query).toHaveBeenCalledTimes(1);
    expect(done).not.toHaveBeenCalled();
    s.tick();
    expect(done).toHaveBeenCalledWith(true);
    expect(s.size).toBe(0);
    expect(query).toHaveBeenCalledTimes(2);
  });

  it("新位置取消旧队列，只报告最新位置，查询使用复制的坐标", () => {
    const s = scheduler(), query = vi.fn(() => false), done = vi.fn();
    const h = createHoverQuery(query, done, s);
    h.request({ x: 1, y: 1 }, [["a"], ["b"]]);
    s.tick();
    const p = { x: 2, y: 2 };
    h.request(p, [["c"]]);
    p.x = 100;
    s.tick();
    expect(query).toHaveBeenLastCalledWith({ x: 2, y: 2 }, ["c"]);
    expect(query).toHaveBeenCalledTimes(2);
    expect(done).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalledWith(false);
  });

  it("拖动/离开/卸载取消后不再查询或改指针；空队列直接返回未命中", () => {
    const s = scheduler(), query = vi.fn(() => false), done = vi.fn();
    const h = createHoverQuery(query, done, s);
    h.request({ x: 1, y: 1 }, [["a"]]);
    h.cancel();
    s.tick();
    expect(query).not.toHaveBeenCalled();
    expect(done).not.toHaveBeenCalled();
    h.request({ x: 2, y: 3 }, []);
    expect(done).toHaveBeenCalledWith(false);
  });
});
