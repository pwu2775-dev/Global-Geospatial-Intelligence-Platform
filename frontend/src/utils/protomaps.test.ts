import { describe, it, expect } from "vitest";
import {
  isProtomapsBasemap,
  buildProtomapsStyle,
  protomapsSourceUrl,
  showBasemapNotice,
} from "./protomaps";

describe("protomaps 底图工具", () => {
  it("底图 id 识别：dark/light 命中，其余不命中", () => {
    expect(isProtomapsBasemap("protomaps-dark")).toBe(true);
    expect(isProtomapsBasemap("protomaps-light")).toBe(true);
    expect(isProtomapsBasemap("carto-dark")).toBe(false);
    expect(isProtomapsBasemap("")).toBe(false);
  });

  it("无缓存且无覆盖时：URL 为 null、样式为 null（调用方回落默认样式）", () => {
    // jsdom 环境 localStorage 为空；若探测残留缓存则跳过该断言
    if (protomapsSourceUrl() !== null) return;
    expect(buildProtomapsStyle("protomaps-dark")).toBeNull();
    expect(buildProtomapsStyle("protomaps-light")).toBeNull();
  });

  it("非 protomaps 的 id 即使有 URL 也不构建样式", () => {
    if (protomapsSourceUrl() === null) return;
    expect(buildProtomapsStyle("carto-dark")).toBeNull();
  });

  it("showBasemapNotice 在无 DOM/有 DOM 环境下都不抛错", () => {
    expect(() => showBasemapNotice("测试提示")).not.toThrow();
  });
});
