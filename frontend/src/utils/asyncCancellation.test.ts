import { describe, expect, it } from "vitest";
import { resolveUnlessCancelled } from "./asyncCancellation";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

describe("resolveUnlessCancelled", () => {
  it("异步模块返回前已取消时丢弃结果", async () => {
    const pending = deferred<string>();
    let cancelled = false;
    const result = resolveUnlessCancelled(pending.promise, () => cancelled);
    cancelled = true;
    pending.resolve("module");

    await expect(result).resolves.toBeNull();
  });

  it("未取消时返回原结果", async () => {
    await expect(resolveUnlessCancelled(Promise.resolve("module"), () => false)).resolves.toBe("module");
  });
});
