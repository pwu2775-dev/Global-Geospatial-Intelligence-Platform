import { describe, expect, it, vi } from "vitest";
import { pushIfChanged, restoreDesktopSettings, snapshot } from "./desktopSettingsSync";

function mem(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v); },
    map: m,
  };
}
const res = (body: unknown, ok = true) => Promise.resolve({ ok, json: () => Promise.resolve(body) } as Response);

describe("桌面版设置备份", () => {
  it("本地没有 ggip- 设置时从备份恢复全部条目", async () => {
    const s = mem();
    const f = vi.fn(() => res({ enabled: true, entries: { "ggip-appearance": "{}", "ggip-first-run-notice": "1", other: "x" } }));
    const r = await restoreDesktopSettings(f as any, s);
    expect(r).toEqual({ enabled: true, restored: 3 });
    expect(s.getItem("ggip-appearance")).toBe("{}");
  });

  it("本地已有设置时不覆盖", async () => {
    const s = mem({ "ggip-locale": "en" });
    const r = await restoreDesktopSettings((() => res({ enabled: true, entries: { "ggip-locale": "ja" } })) as any, s);
    expect(r).toEqual({ enabled: true, restored: 0 });
    expect(s.getItem("ggip-locale")).toBe("en");
  });

  it("非桌面模式、接口失败、网络异常都不恢复也不启用同步", async () => {
    const s = mem();
    expect(await restoreDesktopSettings((() => res({ enabled: false })) as any, s)).toEqual({ enabled: false, restored: 0 });
    expect(await restoreDesktopSettings((() => res({}, false)) as any, s)).toEqual({ enabled: false, restored: 0 });
    expect(await restoreDesktopSettings((() => Promise.reject(new Error("x"))) as any, s)).toEqual({ enabled: false, restored: 0 });
    expect(s.length).toBe(0);
  });

  it("内容没变不重复上传，变了才上传", async () => {
    const s = mem({ "ggip-a": "1" });
    const f = vi.fn(() => Promise.resolve({ ok: true } as Response));
    const last = await pushIfChanged(null, f as any, s);
    expect(f).toHaveBeenCalledTimes(1);
    expect(JSON.parse((f.mock.calls[0] as any)[1].body)).toEqual({ entries: { "ggip-a": "1" } });
    await pushIfChanged(last, f as any, s);
    expect(f).toHaveBeenCalledTimes(1);
    s.setItem("ggip-a", "2");
    await pushIfChanged(last, f as any, s);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("上传失败时保留上次状态以便重试", async () => {
    const s = mem({ "ggip-a": "1" });
    expect(await pushIfChanged(null, (() => Promise.resolve({ ok: false } as Response)) as any, s)).toBeNull();
    expect(snapshot(s)).toEqual({ "ggip-a": "1" });
  });
});
