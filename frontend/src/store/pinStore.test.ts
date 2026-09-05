/** @vitest-environment jsdom */

import { beforeEach, describe, expect, it } from "vitest";
import { PIN_LAYER_ID, usePinStore } from "./pinStore";
import { useMapStore } from "./mapStore";

describe("pinStore", () => {
  beforeEach(() => {
    usePinStore.setState({ pins: [] });
    useMapStore.getState().setActiveLayers(["aircraft"]);
  });

  it("添加图钉时坐标原样保留，未指定标签则按序号生成默认标签", () => {
    const p1 = usePinStore.getState().addPin(116.4074, 39.9042);
    const p2 = usePinStore.getState().addPin(121.4737, 31.2304);
    expect(p1.lon).toBe(116.4074);
    expect(p1.lat).toBe(39.9042);
    expect(p1.label).toBe("图钉 1");
    expect(p2.label).toBe("图钉 2");
    expect(usePinStore.getState().pins).toHaveLength(2);
  });

  it("传入自定义标签时使用自定义标签（去除首尾空白）", () => {
    const p = usePinStore.getState().addPin(0, 0, "  测试点位  ");
    expect(p.label).toBe("测试点位");
  });

  it("每个图钉的 id 唯一", () => {
    const p1 = usePinStore.getState().addPin(0, 0);
    const p2 = usePinStore.getState().addPin(0, 0);
    expect(p1.id).not.toBe(p2.id);
  });

  it("removePin 只删除指定 id，其余图钉不受影响", () => {
    const p1 = usePinStore.getState().addPin(1, 1);
    const p2 = usePinStore.getState().addPin(2, 2);
    usePinStore.getState().removePin(p1.id);
    const remaining = usePinStore.getState().pins;
    expect(remaining).toHaveLength(1);
    expect(remaining[0].id).toBe(p2.id);
  });

  it("renamePin 只更新标签，坐标不变", () => {
    const p = usePinStore.getState().addPin(3, 4, "旧名");
    usePinStore.getState().renamePin(p.id, "新名");
    const updated = usePinStore.getState().pins.find((x) => x.id === p.id)!;
    expect(updated.label).toBe("新名");
    expect(updated.lon).toBe(3);
    expect(updated.lat).toBe(4);
  });

  it("添加图钉时自动激活 user-pins 图层（跟 reconStore 对 osint-recon 图层的处理一致）", () => {
    expect(useMapStore.getState().activeLayerIds.has(PIN_LAYER_ID)).toBe(false);
    usePinStore.getState().addPin(0, 0);
    expect(useMapStore.getState().activeLayerIds.has(PIN_LAYER_ID)).toBe(true);
  });

  it("图层已经开着时不改变其余已开图层的集合（只是补上这一个 id）", () => {
    useMapStore.getState().setActiveLayers(["aircraft", "ships"]);
    usePinStore.getState().addPin(0, 0);
    const active = useMapStore.getState().activeLayerIds;
    expect(active.has("aircraft")).toBe(true);
    expect(active.has("ships")).toBe(true);
    expect(active.has(PIN_LAYER_ID)).toBe(true);
  });

  it("clearPins 清空全部图钉", () => {
    usePinStore.getState().addPin(0, 0);
    usePinStore.getState().addPin(1, 1);
    usePinStore.getState().clearPins();
    expect(usePinStore.getState().pins).toHaveLength(0);
  });
});
