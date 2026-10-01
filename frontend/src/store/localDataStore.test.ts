import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("../api/client", () => ({
  default: { get: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));
import apiClient from "../api/client";
import { useLocalDataStore } from "./localDataStore";
import type { LocalDataset } from "../utils/globalClimate/types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = apiClient as unknown as { get: any; post: any; delete: any };

const ds = (o: Partial<LocalDataset> = {}): LocalDataset => ({
  id: "co2", name: "CO2", group: "climate", kind: "file", key_source: null,
  description: "", source_name: "NOAA", source_url: "https://x",
  license_note: "", exists: false, size_bytes: null, fetched_at: null, records: null,
  update_available: null, last_checked_at: null, state: "absent", approx_download_mb: 1, ...o,
});
const prog = (o: object) => ({
  data: { id: "co2", state: "downloading", phase: "download", bytes_done: 0, bytes_total: null, fraction: null, message: null, error: null, ...o },
});

beforeEach(() => {
  vi.useFakeTimers();
  api.get.mockReset(); api.post.mockReset(); api.delete.mockReset();
  useLocalDataStore.getState().reset();
});
afterEach(() => { useLocalDataStore.getState().reset(); vi.useRealTimers(); });

describe("localDataStore", () => {
  it("load 成功写入 datasets", async () => {
    api.get.mockResolvedValueOnce({ data: { datasets: [ds()] } });
    await useLocalDataStore.getState().load();
    expect(useLocalDataStore.getState().datasets).toHaveLength(1);
    expect(useLocalDataStore.getState().error).toBeNull();
  });

  it("load 失败展示后端 detail", async () => {
    api.get.mockRejectedValueOnce({ response: { data: { detail: "磁盘不可写" } } });
    await useLocalDataStore.getState().load();
    expect(useLocalDataStore.getState().error).toBe("磁盘不可写");
  });

  it("download 每秒轮询，离开 downloading 后停止并刷新", async () => {
    api.get.mockResolvedValueOnce({ data: { datasets: [ds()] } });
    await useLocalDataStore.getState().load();
    api.post.mockResolvedValueOnce({ data: { id: "co2", state: "downloading" } });
    await useLocalDataStore.getState().download("co2");
    expect(useLocalDataStore.getState().datasets[0].state).toBe("downloading");

    api.get.mockResolvedValueOnce(prog({ bytes_done: 5, bytes_total: 10, fraction: 0.5 }));
    await vi.advanceTimersByTimeAsync(1000);
    expect(useLocalDataStore.getState().progress.co2.fraction).toBe(0.5);

    api.get
      .mockResolvedValueOnce(prog({ state: "ready", phase: null, fraction: 1 }))
      .mockResolvedValueOnce({ data: { datasets: [ds({ exists: true, state: "ready" })] } });
    await vi.advanceTimersByTimeAsync(1000);
    expect(useLocalDataStore.getState().datasets[0].state).toBe("ready");
    const calls = api.get.mock.calls.length;
    await vi.advanceTimersByTimeAsync(5000);
    expect(api.get.mock.calls.length).toBe(calls); // 已停止
  });

  it("重复 download 不会重复 POST", async () => {
    api.post.mockResolvedValue({ data: {} });
    api.get.mockResolvedValue(prog({}));
    await useLocalDataStore.getState().download("co2");
    await useLocalDataStore.getState().download("co2");
    expect(api.post).toHaveBeenCalledTimes(1);
  });

  it("download 失败记录 itemError", async () => {
    api.post.mockRejectedValueOnce({ response: { data: { detail: "上游不可达" } } });
    await useLocalDataStore.getState().download("co2");
    expect(useLocalDataStore.getState().itemError.co2).toBe("上游不可达");
  });

  it("check 结果为 null 时保持 null 并记录检查时间", async () => {
    api.get.mockResolvedValueOnce({ data: { datasets: [ds({ exists: true, state: "ready" })] } });
    await useLocalDataStore.getState().load();
    api.post.mockResolvedValueOnce({ data: { id: "co2", update_available: null, reason: "不可达", checked_at: "2026-09-21T00:00:00Z" } });
    await useLocalDataStore.getState().check("co2");
    const d = useLocalDataStore.getState().datasets[0];
    expect(d.update_available).toBeNull();
    expect(d.last_checked_at).toBe("2026-09-21T00:00:00Z");
    expect(useLocalDataStore.getState().checking.co2).toBe(false);
  });

  it("remove 用返回值更新条目", async () => {
    api.get.mockResolvedValueOnce({ data: { datasets: [ds({ exists: true, state: "ready" })] } });
    await useLocalDataStore.getState().load();
    api.delete.mockResolvedValueOnce({ data: ds({ exists: false, state: "absent" }) });
    await useLocalDataStore.getState().remove("co2");
    expect(useLocalDataStore.getState().datasets[0].exists).toBe(false);
  });
});
