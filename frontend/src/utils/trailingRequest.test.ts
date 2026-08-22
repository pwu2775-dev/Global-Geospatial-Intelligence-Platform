import { describe, expect, it, vi } from "vitest";
import { TrailingRequest } from "./trailingRequest";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => { resolve = r; });
  return { promise, resolve };
}

describe("TrailingRequest", () => {
  it("运行中多次触发只补发一次最后状态", async () => {
    const first = deferred();
    const task = vi.fn()
      .mockImplementationOnce(() => first.promise)
      .mockResolvedValue(undefined);
    const request = new TrailingRequest(task);

    const running = request.trigger();
    request.trigger();
    request.trigger();
    expect(task).toHaveBeenCalledTimes(1);

    first.resolve();
    await running;
    expect(task).toHaveBeenCalledTimes(2);
  });

  it("dispose 后不再启动或补发任务", async () => {
    const first = deferred();
    const task = vi.fn().mockImplementation(() => first.promise);
    const request = new TrailingRequest(task);
    const running = request.trigger();
    request.trigger();
    request.dispose();
    first.resolve();
    await running;

    await request.trigger();
    expect(task).toHaveBeenCalledTimes(1);
  });
});
