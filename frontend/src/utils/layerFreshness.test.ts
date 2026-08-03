/**
 * layerFreshness 的分类断言。
 *
 * 这份清单是手工核对后端实现方式（是否为硬编码常量列表）得出的，
 * 分类本身不会被 tsc/构建发现错误——错了的后果是某个静态设施图层
 * 被当作实时数据展示，用户毫无察觉。故用测试把清单锁定下来，
 * 日后再添加同类图层时也有据可依。
 */

import { describe, it, expect } from "vitest";
import { STATIC_LAYERS, freshnessOf, STATIC_POPUP_NOTE } from "./layerFreshness";

describe("freshnessOf", () => {
  it("硬编码设施清单类图层判定为 static", () => {
    const expected = [
      "energy-wind", "energy-solar", "energy-thermal",
      "research-polar", "research-radio", "research-observatory",
      "strategic-oil", "strategic-offshore", "strategic-special",
      "strategic-nuclear", "strategic-datacenters",
      "mil-bases", "mil-nuclear",
      "space-launch",
      "routes-chokepoints",
      "conflict-zones",
    ];
    for (const id of expected) expect(freshnessOf(id)).toBe("static");
  });

  it("其余图层（含未知 id）默认判定为 realtime", () => {
    const realtime = [
      "aircraft", "ships", "space-satellites", "osint-quakes",
      "weather-cyclones", "mil-aircraft", "conflict-frontlines",
      "conflict-events", "osint-humanitarian", "osint-outbreaks",
      "some-future-layer-not-yet-registered",
    ];
    for (const id of realtime) expect(freshnessOf(id)).toBe("realtime");
  });

  it("刻意排除参考/底图类数据——不存在被误判为实时的风险", () => {
    // 行政边界、FIR 空域、航线网络：没有人会预期"国界实时更新"
    for (const id of ["admin-countries", "admin-provinces", "infrastructure-airspace", "routes-air"]) {
      expect(freshnessOf(id)).toBe("realtime");
    }
  });

  it("直连上游实时 API 的信源不应被误列为静态", () => {
    // ACLED/ReliefWeb/WHO 每次请求都打上游、无长 TTL 缓存，是真实的实时情报
    for (const id of ["conflict-events", "osint-humanitarian", "osint-outbreaks"]) {
      expect(freshnessOf(id)).toBe("realtime");
    }
  });
});

describe("STATIC_LAYERS / STATIC_POPUP_NOTE", () => {
  it("是不可变引用（Set 本身可 mutate，但导出类型应提示只读）", () => {
    expect(STATIC_LAYERS.has("mil-bases")).toBe(true);
    expect(STATIC_LAYERS.has("aircraft")).toBe(false);
  });

  it("弹窗提示片段可安全拼进以 </div> 收尾的模板", () => {
    expect(STATIC_POPUP_NOTE.trim().startsWith("<div")).toBe(true);
    expect(STATIC_POPUP_NOTE).not.toContain("</html>");
  });
});
