import { describe, it, expect } from "vitest";
import { resultTypeLabel, highlightMatches } from "./searchResultFormat";

describe("resultTypeLabel", () => {
  it("按 place_type 归类", () => {
    expect(resultTypeLabel("city", null)).toBe("聚居地");
    expect(resultTypeLabel("country", null)).toBe("国家");
    expect(resultTypeLabel("aerodrome", null)).toBe("机场");
    expect(resultTypeLabel("river", null)).toBe("水域");
  });

  it("place_type 未知时退回 category 首段", () => {
    expect(resultTypeLabel("unknown_type_xyz", "water/river")).toBe("水域");
  });

  it("都无法识别时兜底为地点", () => {
    expect(resultTypeLabel(null, null)).toBe("地点");
    expect(resultTypeLabel("some_obscure_osm_type", "shop/bakery")).toBe("地点");
  });
});

describe("highlightMatches", () => {
  it("单词命中拆出匹配片段", () => {
    const segs = highlightMatches("Shanghai Pudong Airport", "shanghai");
    expect(segs.some((s) => s.matched && s.text.toLowerCase() === "shanghai")).toBe(true);
    expect(segs.filter((s) => s.matched)).toHaveLength(1);
  });

  it("大小写不敏感", () => {
    const segs = highlightMatches("Beijing", "BEIJING");
    expect(segs.every((s) => s.matched)).toBe(true);
  });

  it("多词查询各自高亮", () => {
    const segs = highlightMatches("Shanghai Pudong International Airport", "shanghai airport");
    const matched = segs.filter((s) => s.matched).map((s) => s.text);
    expect(matched).toContain("Shanghai");
    expect(matched).toContain("Airport");
  });

  it("拼回原文不丢字符", () => {
    const text = "北京市朝阳区";
    const segs = highlightMatches(text, "朝阳");
    expect(segs.map((s) => s.text).join("")).toBe(text);
  });

  it("查询里的正则特殊字符不炸", () => {
    expect(() => highlightMatches("A (B) C", "(B)")).not.toThrow();
    const segs = highlightMatches("A (B) C", "(B)");
    expect(segs.map((s) => s.text).join("")).toBe("A (B) C");
  });

  it("空查询词返回整段不高亮", () => {
    const segs = highlightMatches("Beijing", "");
    expect(segs).toEqual([{ text: "Beijing", matched: false }]);
  });

  it("未命中时返回整段不高亮", () => {
    const segs = highlightMatches("Beijing", "xyz");
    expect(segs).toEqual([{ text: "Beijing", matched: false }]);
  });
});
