/** @vitest-environment jsdom */

/**
 * 航空气象两个图层的「登记完整性」测试。
 *
 * 新增图层最容易漏的正是登记环节：漏了 LayerPanel 的 LAYER_ZH，图层面板会静默回退显示
 * 英文 id；漏了图例，用户只能看到颜色却不知道代表什么。这两处都不会报错，只会悄悄降级，
 * 所以单独用测试钉住。
 */

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import LegendBar from "./LegendBar";
import { LAYER_ZH } from "./LayerPanel";
import { useMapStore } from "../../store/mapStore";

const IDS = ["weather-aviation-metar", "weather-aviation-sigmet"] as const;

describe("航空气象图层的登记", () => {
  afterEach(() => {
    cleanup();
    useMapStore.setState({ activeLayerIds: new Set<string>() });
  });

  it("图层面板登记了中文名与说明，不是回退成图层 id", () => {
    for (const id of IDS) {
      const meta = LAYER_ZH[id];
      expect(meta, `${id} 未登记到 LayerPanel 的 LAYER_ZH`).toBeTruthy();
      expect(meta.name).not.toBe(id);
      expect(meta.desc.length).toBeGreaterThan(10);
    }
  });

  it("说明里如实写出聚合方与「不自行推算」，不把 AWC 说成原始签发方", () => {
    expect(LAYER_ZH["weather-aviation-metar"].desc).toContain("不自行推算");
    expect(LAYER_ZH["weather-aviation-sigmet"].desc).toContain("FIR");
  });

  it("图层 id 用 weather- 前缀，才会落进图层面板既有的「气象图层」分组", () => {
    for (const id of IDS) expect(id.startsWith("weather-")).toBe(true);
  });

  it("打开图层后图例给出四档飞行类别与危险区类型", () => {
    useMapStore.setState({ activeLayerIds: new Set<string>(IDS) });
    render(<LegendBar />);
    expect(screen.getByText(/机场实测飞行类别/)).toBeTruthy();
    expect(screen.getByText(/VFR 目视飞行/)).toBeTruthy();
    expect(screen.getByText(/LIFR 低于仪表标准/)).toBeTruthy();
    expect(screen.getByText(/SIGMET 危险区/)).toBeTruthy();
    expect(screen.getByText(/火山灰 VA/)).toBeTruthy();
    expect(screen.getByText(/热带气旋 TC/)).toBeTruthy();
  });

  it("两个图层都关闭时，这两段图例不出现", () => {
    useMapStore.setState({ activeLayerIds: new Set<string>() });
    render(<LegendBar />);
    expect(screen.queryByText(/机场实测飞行类别/)).toBeNull();
    expect(screen.queryByText(/SIGMET 危险区/)).toBeNull();
  });
});
