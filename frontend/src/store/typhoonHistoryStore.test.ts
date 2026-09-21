import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../api/client", () => ({ default: { get: vi.fn() } }));
import apiClient from "../api/client";
import { useTyphoonHistoryStore as useStore } from "./typhoonHistoryStore";

const get = apiClient.get as unknown as ReturnType<typeof vi.fn>;
const item = (sid: string) => ({ sid, season: 2020 });
const deferred = () => { let res!: (v: any) => void; const p = new Promise((r) => { res = r; }); return { p, res }; };

beforeEach(() => { get.mockReset(); useStore.getState().reset(); });
afterEach(() => { vi.useRealTimers(); });

describe("typhoonHistoryStore", () => {
  it("search 带上过滤参数并去掉空值", async () => {
    get.mockResolvedValue({ data: { total: 1, items: [item("A")] } });
    useStore.getState().setQuery({ q: "hai", basin: "WP", year_from: undefined });
    await useStore.getState().search();
    expect(get).toHaveBeenCalledWith("/typhoons/history/search", { params: { sort: "intensity", q: "hai", basin: "WP", limit: 50, offset: 0 } });
    expect(useStore.getState().results).toHaveLength(1);
    expect(useStore.getState().total).toBe(1);
  });

  it("防抖：300ms 内多次调用只请求一次", async () => {
    vi.useFakeTimers();
    get.mockResolvedValue({ data: { total: 0, items: [] } });
    const s = useStore.getState();
    s.searchDebounced(); s.searchDebounced(); s.searchDebounced();
    await vi.advanceTimersByTimeAsync(299);
    expect(get).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("过期响应被丢弃", async () => {
    const d1 = deferred(), d2 = deferred();
    get.mockReturnValueOnce(d1.p).mockReturnValueOnce(d2.p);
    const p1 = useStore.getState().search();
    const p2 = useStore.getState().search();
    d2.res({ data: { total: 1, items: [item("NEW")] } });
    await p2;
    d1.res({ data: { total: 1, items: [item("OLD")] } });
    await p1;
    expect(useStore.getState().results[0].sid).toBe("NEW");
  });

  it("409 + local_data_missing -> missing，且不再请求 search", async () => {
    get.mockRejectedValue({ response: { status: 409, data: { detail: "历史台风数据库尚未下载", code: "local_data_missing" } } });
    await useStore.getState().search();
    expect(useStore.getState().missing).toBe(true);
    expect(useStore.getState().error).toBeNull();
    get.mockClear();
    await useStore.getState().search();
    expect(get).not.toHaveBeenCalled();
  });

  it("普通错误展示后端 detail", async () => {
    get.mockRejectedValue({ response: { status: 500, data: { detail: "库损坏" } } });
    await useStore.getState().search();
    expect(useStore.getState().error).toBe("库损坏");
    expect(useStore.getState().missing).toBe(false);
  });

  it("分页：loadMore 用 offset=已加载数并追加；已到底不请求", async () => {
    get.mockResolvedValueOnce({ data: { total: 3, items: [item("A"), item("B")] } });
    await useStore.getState().search();
    get.mockResolvedValueOnce({ data: { total: 3, items: [item("C")] } });
    await useStore.getState().loadMore();
    expect(get).toHaveBeenLastCalledWith("/typhoons/history/search", { params: { sort: "intensity", limit: 50, offset: 2 } });
    expect(useStore.getState().results.map((x) => x.sid)).toEqual(["A", "B", "C"]);
    get.mockClear();
    await useStore.getState().loadMore();
    expect(get).not.toHaveBeenCalled();
  });

  it("status.available=false -> missing；selectStorm/clearSelection", async () => {
    get.mockResolvedValueOnce({ data: { available: false, storms: 0, points: 0, from_year: null, to_year: null, built_at: null } });
    await useStore.getState().loadStatus();
    expect(useStore.getState().missing).toBe(true);
    useStore.getState().reset();
    get.mockResolvedValueOnce({ data: { sid: "X", points: [] } });
    await useStore.getState().selectStorm("X");
    expect(useStore.getState().selected?.sid).toBe("X");
    useStore.getState().clearSelection();
    expect(useStore.getState().selected).toBeNull();
  });
});
