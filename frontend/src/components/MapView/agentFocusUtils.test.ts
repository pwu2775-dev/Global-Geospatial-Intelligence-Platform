import { describe, expect, it } from "vitest";
import { focusUnavailableMessage, shouldAutoFollow, splitAgentAnnotations, readFocusMessage } from "./agentFocusUtils";

describe("Agent 标注 GeoJSON 转换", () => {
  it("将聚焦响应中的点、线、面标注分流为独立图层数据", () => {
    const layers = splitAgentAnnotations({
      type: "FeatureCollection",
      features: [
        { type: "Feature", geometry: { type: "Point", coordinates: [116.4, 39.9] }, properties: { title: "点" } },
        { type: "Feature", geometry: { type: "LineString", coordinates: [[116.4, 39.9], [117.1, 40.2]] }, properties: { title: "线" } },
        { type: "Feature", geometry: { type: "Polygon", coordinates: [[[116, 39], [117, 39], [117, 40], [116, 39]]] }, properties: { title: "面" } },
      ],
    });

    expect(layers.points.features).toHaveLength(1);
    expect(layers.lines.features).toHaveLength(1);
    expect(layers.polygons.features).toHaveLength(1);
    expect(layers.points.features[0].properties).toMatchObject({ title: "点" });
  });

  it("忽略空值、非 GeoJSON 及非法要素，不让整个图层崩掉", () => {
    expect(splitAgentAnnotations(null)).toEqual({
      points: { type: "FeatureCollection", features: [] },
      lines: { type: "FeatureCollection", features: [] },
      polygons: { type: "FeatureCollection", features: [] },
    });

    const layers = splitAgentAnnotations({
      type: "FeatureCollection",
      features: [
        null,
        { type: "Feature", geometry: { type: "Point", coordinates: ["坏", 39.9] } },
        { type: "Feature", geometry: { type: "LineString", coordinates: [[116.4, 39.9]] } },
        { type: "Feature", geometry: { type: "Polygon", coordinates: [[[116, 39], [117, 39], [117, 40]]] } },
      ],
    });

    expect(layers.points.features).toHaveLength(0);
    expect(layers.lines.features).toHaveLength(0);
    expect(layers.polygons.features).toHaveLength(0);
  });
});

describe("Agent 聚焦状态展示", () => {
  it("通道不可用时优先显示后端原因，不误报为没有聚焦", () => {
    expect(focusUnavailableMessage(false, "聚焦通道不可用：Redis 未连接"))
      .toBe("聚焦通道不可用：Redis 未连接");
    expect(focusUnavailableMessage(false)).toBe("聚焦通道不可用");
    expect(focusUnavailableMessage(true, "忽略此消息")).toBeNull();
  });

  it("仅在开启自动跟随且存在可定位区域时移动视角", () => {
    expect(shouldAutoFollow(true, { bbox: [100, 20, 110, 30] })).toBe(true);
    expect(shouldAutoFollow(true, { center: [105, 25] })).toBe(true);
    expect(shouldAutoFollow(false, { bbox: [100, 20, 110, 30] })).toBe(false);
    expect(shouldAutoFollow(true, {})).toBe(false);
  });
});

describe("readFocusMessage", () => {
  it("认得 HTTP 那种 {focus:{...}} 包装", () => {
    const f = readFocusMessage(JSON.stringify({ focus: { bbox: [1, 2, 3, 4] } }));
    expect(f && f.bbox).toEqual([1, 2, 3, 4]);
  });

  it("也认得 Redis 频道推来的裸聚焦对象", () => {
    // 后端 PUBLISH 的就是裸对象；只认包装形态会把推送整帧丢掉，
    // 表现为"Agent 推了新聚焦、地图纹丝不动"且无任何报错。
    const f = readFocusMessage(JSON.stringify({ bbox: [1, 2, 3, 4], zoom: 11, note: "x" }));
    expect(f && f.bbox).toEqual([1, 2, 3, 4]);
    expect(f && f.zoom).toBe(11);
  });

  it("忽略首包等控制帧", () => {
    expect(readFocusMessage(JSON.stringify({ type: "connected", channel: "mcp:focus" }))).toBeUndefined();
  });

  it("区分“聚焦已清空”(null) 与“这帧不是聚焦”(undefined)", () => {
    expect(readFocusMessage(JSON.stringify({ focus: null }))).toBeNull();
    expect(readFocusMessage(JSON.stringify({ hello: 1 }))).toBeUndefined();
  });

  it("非 JSON 不抛异常", () => {
    expect(readFocusMessage("not json")).toBeUndefined();
  });
});
