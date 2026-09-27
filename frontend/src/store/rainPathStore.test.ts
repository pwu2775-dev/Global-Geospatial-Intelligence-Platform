import { describe, it, expect, vi, beforeEach } from "vitest";
import { useRainPathStore, uniqueRivers, readNdjson, progressPct, RAINPATH_LAYER_ID, type RainProgress } from "./rainPathStore";
import { useMapStore } from "./mapStore";

const enc = new TextEncoder();
/** 用给定的字符串片段模拟一个流式 Response。 */
function streamResp(chunks: string[], ok = true) {
  let i = 0;
  return {
    ok, status: ok ? 200 : 500,
    body: { getReader: () => ({ read: async () => (i < chunks.length ? { done: false, value: enc.encode(chunks[i++]) } : { done: true, value: undefined }) }) },
  };
}
const ev = (o: unknown) => JSON.stringify(o) + "\n";
const R = { coords: [[1, 2, 10], [1.1, 2, 0]], length_km: 5, start_elev_m: 10, end_elev_m: 0, drop_m: 10, steps: 9, pits_crossed: 0, stop: "sea", stop_text: "x", start: { lon: 1, lat: 2, elev_m: 10 }, dem: { source: "s", zoom: 12, tiles: 1 }, caveat: "c" };

beforeEach(() => {
  vi.restoreAllMocks();
  useRainPathStore.getState().clear();
  useMapStore.setState({ activeLayerIds: new Set() });
});

describe("readNdjson", () => {
  it("跨块拼接半行、忽略空行与损坏行", async () => {
    const out: unknown[] = [];
    const r = streamResp(['{"a":1}\n{"b"', ':2}\n\nnot json\n{"c":3}']);
    await readNdjson(r.body.getReader(), (e) => out.push(e));
    expect(out).toEqual([{ a: 1 }, { b: 2 }, { c: 3 }]);
  });
});

describe("progressPct", () => {
  const base: RainProgress = { stage: "trace", steps: 0, tiles: 0, km: 0, elev: null, startElev: null, waterDone: false, adminDone: 0, adminTotal: 0, traceDone: false, text: "", frac: null };
  it("追踪阶段按已下降高程比例递增且有上限", () => {
    const a = progressPct({ ...base, startElev: 1000, elev: 1000 });
    const b = progressPct({ ...base, startElev: 1000, elev: 500 });
    const c = progressPct({ ...base, startElev: 1000, elev: -20 });
    expect(a).toBeLessThan(b); expect(b).toBeLessThan(c); expect(c).toBeLessThanOrEqual(65);
  });
  it("低海拔起点退化为按步数估算", () => {
    expect(progressPct({ ...base, startElev: 3, elev: 1, steps: 1500 })).toBeGreaterThan(5);
  });
  it("追踪完成后由水体/行政区完成度推进，done=100", () => {
    const t = { ...base, traceDone: true, stage: "rivers" as const };
    expect(progressPct(t)).toBe(67);
    expect(progressPct({ ...t, waterDone: true, adminDone: 3, adminTotal: 6 })).toBeCloseTo(90.5, 1);
    expect(progressPct({ ...t, stage: "done" })).toBe(100);
  });
});

describe("rainPathStore.request", () => {
  it("进度→部分路径→结果→上下文，并自动打开图层与面板", async () => {
    const seen: number[] = [];
    const unsub = useRainPathStore.subscribe((s) => { if (s.progress) seen.push(s.progress.km); });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(streamResp([
      ev({ type: "progress", stage: "dem", text: "dem" }),
      ev({ type: "progress", stage: "trace", steps: 250, tiles: 2, km: 3, elev: 500, start_elev: 1000, coords: [[1, 2, 1000], [1.05, 2, 500]] }),
      ev(R).replace('{"coords"', '{"type":"result","coords"'),
      ev({ type: "progress", stage: "rivers", done: true }),
      ev({ type: "progress", stage: "admin", done_n: 2, total: 4, text: "反查" }),
      ev({ type: "context", rivers: [{ name: "甲河", kind: "river", from_km: 0, to_km: 2 }], waters: [], admin: [], notes: [] }),
    ])));
    await useRainPathStore.getState().request(1, 2);
    unsub();
    const s = useRainPathStore.getState();
    expect(s.result?.length_km).toBe(5);
    expect(s.partial).toBeNull();
    expect(s.context?.rivers[0].name).toBe("甲河");
    expect(s.progress?.stage).toBe("done");
    expect(s.loading).toBe(false); expect(s.ctxLoading).toBe(false);
    expect(s.panelOpen).toBe(true);
    expect(seen).toContain(3);
    expect(useMapStore.getState().activeLayerIds.has(RAINPATH_LAYER_ID)).toBe(true);
  });

  it("error 事件写入 error 并清除进度", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(streamResp([ev({ type: "error", error: "DEM 瓦片获取失败" })])));
    await useRainPathStore.getState().request(1, 2);
    const s = useRainPathStore.getState();
    expect(s.error).toBe("DEM 瓦片获取失败"); expect(s.progress).toBeNull(); expect(s.result).toBeNull();
  });

  it("流提前结束（没有 result）报连接中断", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(streamResp([ev({ type: "progress", stage: "dem" })])));
    await useRainPathStore.getState().request(1, 2);
    expect(useRainPathStore.getState().error).toContain("中断");
  });

  it("有 result 但缺 context 时给出说明", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(streamResp([ev(R).replace('{"coords"', '{"type":"result","coords"')])));
    await useRainPathStore.getState().request(1, 2);
    expect(useRainPathStore.getState().context?.notes[0]).toContain("中断");
  });

  it("HTTP 失败写入 error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(streamResp([], false)));
    await useRainPathStore.getState().request(1, 2);
    expect(useRainPathStore.getState().error).toContain("HTTP 500");
  });

  it("过期请求的事件被丢弃", async () => {
    let releaseFirst: () => void = () => {};
    const slow = {
      ok: true, status: 200,
      body: { getReader: () => { let n = 0; return { read: () => new Promise((res) => {
        if (n++ === 0) releaseFirst = () => res({ done: false, value: enc.encode(ev(R).replace('{"coords"', '{"type":"result","coords"')) });
        else res({ done: true, value: undefined });
      }) }; } },
    };
    const fast = streamResp([ev({ ...R, length_km: 99 }).replace('{"coords"', '{"type":"result","coords"'), ev({ type: "context", rivers: [], waters: [], admin: [], notes: [] })]);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(slow).mockResolvedValueOnce(fast));
    const p1 = useRainPathStore.getState().request(1, 2);
    await Promise.resolve();
    await useRainPathStore.getState().request(3, 4);
    releaseFirst();
    await p1;
    expect(useRainPathStore.getState().result?.length_km).toBe(99);
  });

  it("uniqueRivers 保留首次出现顺序", () => {
    const r = [{ name: "A", kind: "", from_km: 0, to_km: 1 }, { name: "B", kind: "", from_km: 1, to_km: 2 }, { name: "A", kind: "", from_km: 2, to_km: 3 }];
    expect(uniqueRivers(r).map((x) => x.name)).toEqual(["A", "B"]);
  });
});

describe("progressPct 使用后端 frac", () => {
  const b: RainProgress = { stage: "trace", steps: 5, tiles: 1, km: 3, elev: null, startElev: 6, waterDone: false, adminDone: 0, adminTotal: 0, traceDone: false, text: "", frac: 0.5 };
  it("有 frac 时按 frac 推算（河道段没有高程）", () => {
    expect(progressPct(b)).toBeCloseTo(35, 5);
    expect(progressPct({ ...b, frac: 5 })).toBeLessThanOrEqual(65);
  });
});
