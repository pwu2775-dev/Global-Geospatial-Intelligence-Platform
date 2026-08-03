import { describe, it, expect } from "vitest";
import { layerMatchesQuery } from "./layerSearch";

const layer = { id: "conflict-zones", name: "Conflict Zones", description: "static/semi-static tension zones" };

describe("layerMatchesQuery", () => {
  it("空查询词一律匹配（未搜索时显示全部图层）", () => {
    expect(layerMatchesQuery(layer, "冲突区", "全球冲突/紧张区", "冲突态势", "")).toBe(true);
    expect(layerMatchesQuery(layer, "冲突区", "全球冲突/紧张区", "冲突态势", "   ")).toBe(true);
  });

  it("命中中文名", () => {
    expect(layerMatchesQuery(layer, "冲突区", undefined, undefined, "冲突")).toBe(true);
  });

  it("命中中文说明", () => {
    expect(layerMatchesQuery(layer, undefined, "全球冲突/紧张区·公开OSINT汇编", undefined, "osint")).toBe(true);
  });

  it("命中所属分组中文名——即便图层自身名称/说明都不含该词", () => {
    expect(layerMatchesQuery(layer, "海底光缆", "全球海缆路由", "战略设施", "战略")).toBe(true);
  });

  it("命中图层 id 本身（供熟悉内部命名的用户直接搜）", () => {
    expect(layerMatchesQuery(layer, "冲突区", undefined, undefined, "conflict-zones")).toBe(true);
  });

  it("命中原始英文名与描述", () => {
    expect(layerMatchesQuery(layer, undefined, undefined, undefined, "tension")).toBe(true);
    expect(layerMatchesQuery(layer, undefined, undefined, undefined, "Conflict Zones")).toBe(true);
  });

  it("大小写不敏感", () => {
    expect(layerMatchesQuery(layer, undefined, undefined, undefined, "CONFLICT")).toBe(true);
    expect(layerMatchesQuery(layer, undefined, undefined, undefined, "conflict")).toBe(true);
  });

  it("中文字符不受 toLowerCase 影响，正常参与匹配", () => {
    expect(layerMatchesQuery(layer, "冲突区", undefined, undefined, "冲突区")).toBe(true);
  });

  it("完全不沾边的词不匹配", () => {
    expect(layerMatchesQuery(layer, "冲突区", "全球冲突/紧张区", "冲突态势", "航天发射场")).toBe(false);
  });

  it("undefined 的中文字段不会导致误报或抛错", () => {
    expect(() => layerMatchesQuery(layer, undefined, undefined, undefined, "随便什么")).not.toThrow();
    expect(layerMatchesQuery(layer, undefined, undefined, undefined, "随便什么")).toBe(false);
  });

  it("查询词两侧空白会被裁剪", () => {
    expect(layerMatchesQuery(layer, "冲突区", undefined, undefined, "  冲突  ")).toBe(true);
  });
});
