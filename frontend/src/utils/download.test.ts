// @vitest-environment jsdom

/**
 * downloadBlob 的时序回归：此前 OverpassPanel / PlotPanel / RoutePanel / simUi
 * 等处各自实现 Blob + a.download + click + **同步** revoke —— Chrome 下可用，
 * Firefox 对惰性解析的 blob URL 同步 revoke 有下载失败风险。统一工具保证
 * revoke 发生在 click 之后、且延迟执行。
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { downloadBlob } from "./download";

describe("downloadBlob", () => {
  const createObjectURL = vi.spyOn(URL, "createObjectURL");
  const revokeObjectURL = vi.spyOn(URL, "revokeObjectURL");
  const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

  beforeEach(() => {
    createObjectURL.mockClear().mockReturnValue("blob:mock");
    revokeObjectURL.mockClear();
    anchorClick.mockClear();
    vi.useFakeTimers();
  });
  afterEach(() => { vi.useRealTimers(); });

  it("建 URL、设置 download 文件名、点击；revoke 发生在 click 之后且延迟执行", () => {
    const blob = new Blob(["data"], { type: "application/json" });
    downloadBlob(blob, "export.json");

    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(anchorClick).toHaveBeenCalledTimes(1);
    // <a> 点击后即被移除，属性从 spy 记录的 this 上取
    const a = anchorClick.mock.instances[0] as HTMLAnchorElement;
    expect(a.getAttribute("download")).toBe("export.json");
    expect(a.getAttribute("href")).toBe("blob:mock");
    // 同步阶段只 click，不 revoke（Firefox 下同步 revoke 可能下载失败）
    expect(revokeObjectURL).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1000);
    expect(revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock");
  });

  it("点击用的 <a> 用完即移除，不残留在 body", () => {
    downloadBlob(new Blob(["x"]), "x.bin");
    expect(document.querySelector("a")).toBeNull();
  });
});
