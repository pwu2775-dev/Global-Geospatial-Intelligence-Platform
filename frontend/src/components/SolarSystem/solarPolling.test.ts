import { afterEach, expect, it, vi } from "vitest";
import { startSolarPolling } from "./solarPolling";

afterEach(() => vi.useRealTimers());

it("慢请求超过采样周期仍可完成，且不会叠加请求", async () => {
  vi.useFakeTimers();
  let resolve!: () => void;
  const task = vi.fn((_signal: AbortSignal) => new Promise<void>(r => { resolve = r; }));
  const stop = startSolarPolling(task, 900);
  await vi.advanceTimersByTimeAsync(5000);
  expect(task).toHaveBeenCalledTimes(1);
  expect(task.mock.calls[0][0].aborted).toBe(false);
  resolve();
  await vi.advanceTimersByTimeAsync(899);
  expect(task).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(task).toHaveBeenCalledTimes(2);
  stop();
  expect(task.mock.calls[1][0].aborted).toBe(true);
  resolve();
  await vi.advanceTimersByTimeAsync(5000);
  expect(task).toHaveBeenCalledTimes(2);
});

it("单次失败后继续轮询；暂停模式仅请求一次", async () => {
  vi.useFakeTimers();
  const task = vi.fn(async (_signal: AbortSignal) => { throw new Error("offline"); });
  const stop = startSolarPolling(task, 900);
  await vi.advanceTimersByTimeAsync(900);
  expect(task).toHaveBeenCalledTimes(2);
  stop();
  task.mockClear();
  const once = startSolarPolling(task, null);
  await vi.advanceTimersByTimeAsync(5000);
  expect(task).toHaveBeenCalledTimes(1);
  once();
});
