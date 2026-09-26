/** @vitest-environment jsdom */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../api/client", () => ({ default: { get: vi.fn() } }));
import apiClient from "../api/client";
import { useTaiwanAdizStore, MAX_SPAN_DAYS } from "./taiwanAdizStore";

const get = apiClient.get as unknown as ReturnType<typeof vi.fn>;
const META = { min_date: "2026-09-01", max_date: "2026-09-10", days: [], attribution: "MND", derivative_note: "d", caveat: "schematic", positional_uncertainty_km: 60, source_url: "u", producer: "p", producer_url: "pu" };

beforeEach(() => {
  get.mockReset();
  useTaiwanAdizStore.setState({ meta: null, reference: null, activity: null, loading: false, error: null, mode: "day", start: null, end: null });
});

describe("taiwanAdizStore", () => {
  it("loadMeta 默认选中最新一天", async () => {
    get.mockResolvedValueOnce({ data: META });
    await useTaiwanAdizStore.getState().loadMeta();
    const s = useTaiwanAdizStore.getState();
    expect([s.start, s.end]).toEqual(["2026-09-10", "2026-09-10"]);
  });

  it("前后一天不越过数据范围", async () => {
    get.mockResolvedValueOnce({ data: META });
    await useTaiwanAdizStore.getState().loadMeta();
    useTaiwanAdizStore.getState().shiftDay(+1);
    expect(useTaiwanAdizStore.getState().start).toBe("2026-09-10");
    useTaiwanAdizStore.getState().shiftDay(-3);
    expect(useTaiwanAdizStore.getState().start).toBe("2026-09-07");
    useTaiwanAdizStore.getState().setDay("2020-01-01");
    expect(useTaiwanAdizStore.getState().start).toBe("2026-09-01");
  });

  it("setRange 自动纠正颠倒顺序并夹到数据范围；超长区间收拢到上限", async () => {
    get.mockResolvedValueOnce({ data: { ...META, min_date: "2024-09-01" } });
    await useTaiwanAdizStore.getState().loadMeta();
    useTaiwanAdizStore.getState().setRange("2026-09-08", "2026-09-03");
    expect([useTaiwanAdizStore.getState().start, useTaiwanAdizStore.getState().end]).toEqual(["2026-09-03", "2026-09-08"]);
    useTaiwanAdizStore.getState().setRange("2024-09-01", "2026-09-10");
    const s = useTaiwanAdizStore.getState();
    expect((Date.parse(s.end!) - Date.parse(s.start!)) / 86400000 + 1).toBe(MAX_SPAN_DAYS);
  });

  it("单日模式请求 start=end；区间模式带 end", async () => {
    get.mockResolvedValueOnce({ data: META });
    await useTaiwanAdizStore.getState().loadMeta();
    get.mockResolvedValue({ data: { type: "FeatureCollection", features: [] } });
    await useTaiwanAdizStore.getState().loadActivity();
    expect(get).toHaveBeenLastCalledWith("/osint/taiwan-adiz/activity", { params: { start: "2026-09-10", end: "2026-09-10" } });
    useTaiwanAdizStore.getState().setMode("range");
    useTaiwanAdizStore.getState().setRange("2026-09-01", "2026-09-05");
    await useTaiwanAdizStore.getState().loadActivity();
    expect(get).toHaveBeenLastCalledWith("/osint/taiwan-adiz/activity", { params: { start: "2026-09-01", end: "2026-09-05" } });
  });

  it("过期响应被丢弃：先发的慢请求不会覆盖后发的结果", async () => {
    get.mockResolvedValueOnce({ data: META });
    await useTaiwanAdizStore.getState().loadMeta();
    let resolveSlow!: (v: any) => void;
    get.mockImplementationOnce(() => new Promise((r) => { resolveSlow = r; }));
    const slow = useTaiwanAdizStore.getState().loadActivity();
    get.mockResolvedValueOnce({ data: { type: "FeatureCollection", features: [], tag: "fast" } });
    await useTaiwanAdizStore.getState().loadActivity();
    resolveSlow({ data: { type: "FeatureCollection", features: [], tag: "slow" } });
    await slow;
    expect((useTaiwanAdizStore.getState().activity as any).tag).toBe("fast");
  });

  it("加载失败写入 error 且不清空已有数据", async () => {
    get.mockResolvedValueOnce({ data: META });
    await useTaiwanAdizStore.getState().loadMeta();
    get.mockRejectedValueOnce({ response: { data: { error: "数据源不可用: x" } } });
    await useTaiwanAdizStore.getState().loadActivity();
    expect(useTaiwanAdizStore.getState().error).toContain("数据源不可用");
    expect(useTaiwanAdizStore.getState().loading).toBe(false);
  });
});
