import { describe, it, expect } from "vitest";
import { requirementNotices, LAYER_REQUIREMENTS } from "./layerRequirements";

// 本机 .env 可能真的配了密钥，所以密钥探测一律显式注入，
// 否则同一份测试在配了/没配密钥的机器上结论相反。
const noKeys = () => false;
const allKeys = () => true;

describe("requirementNotices", () => {
  it("未登记的图层不产生任何提示", () => {
    expect(requirementNotices("admin-countries", 3, "mercator", noKeys)).toEqual([]);
  });

  it("配置了密钥的图层不再提示密钥缺失", () => {
    const n = requirementNotices("terrain-contours", 12, "mercator", allKeys);
    expect(n).toEqual([]);
  });

  it("缩放不足时给出 blocked 提示并带上当前缩放", () => {
    const n = requirementNotices("infrastructure-buildings", 12, "mercator", noKeys);
    expect(n).toHaveLength(1);
    expect(n[0].level).toBe("blocked");
    expect(n[0].text).toContain("15");
    expect(n[0].text).toContain("12.0");
  });

  it("缩放达标后不再提示缩放", () => {
    expect(requirementNotices("infrastructure-buildings", 15, "mercator", noKeys)).toEqual([]);
  });

  it("缩放边界取「低于则提示」，等于阈值即放行", () => {
    expect(requirementNotices("grid-mgrs", 6.9, "mercator", noKeys)).toHaveLength(1);
    expect(requirementNotices("grid-mgrs", 7, "mercator", noKeys)).toHaveLength(0);
  });

  it("缺少硬依赖密钥时标为 blocked", () => {
    const n = requirementNotices("terrain-contours", 12, "mercator", noKeys);
    const blocked = n.filter((x) => x.level === "blocked");
    expect(blocked.some((x) => x.text.includes("VITE_MAPTILER_API_KEY"))).toBe(true);
  });

  it("同一图层可同时给出密钥与缩放两条提示", () => {
    // terrain-contours 既需要 MapTiler 密钥，又需要放大到 9 级
    expect(requirementNotices("terrain-contours", 3, "mercator", noKeys)).toHaveLength(2);
  });

  it("缺少软依赖密钥时只标为 degraded，不算不可用", () => {
    const n = requirementNotices("weather-temperature", 5, "mercator", noKeys);
    expect(n).toHaveLength(1);
    expect(n[0].level).toBe("degraded");
  });

  it("服务端凭据依赖恒为 degraded（前端无法探测是否已配置）", () => {
    const n = requirementNotices("conflict-events", 5, "mercator", noKeys);
    expect(n).toHaveLength(1);
    expect(n[0].level).toBe("degraded");
    expect(n[0].text).toContain("ACLED");
  });

  it("TomTom 交通图层在服务端未配置凭据时给出 degraded 提示", () => {
    for (const id of ["road-congestion", "road-incidents"]) {
      const n = requirementNotices(id, 12, "mercator", noKeys);
      expect(n).toHaveLength(1);
      expect(n[0].level).toBe("degraded");
      expect(n[0].text).toContain("TOMTOM_API_KEY");
    }
  });

  it("Transitland 公交图层在服务端未配置凭据时给出 degraded 提示", () => {
    for (const id of ["transit-network", "transit-vehicles"]) {
      const n = requirementNotices(id, 12, "mercator", noKeys);
      expect(n).toHaveLength(1);
      expect(n[0].level).toBe("degraded");
      expect(n[0].text).toContain("TRANSITLAND_API_KEY");
    }
  });

  it("红绿灯图层在 14 级以下给出 blocked 提示", () => {
    const n = requirementNotices("road-signals", 13.9, "mercator", noKeys);
    expect(n).toHaveLength(1);
    expect(n[0].level).toBe("blocked");
    expect(n[0].text).toContain("14");
  });

  it("平面投影下三维图层是 degraded 而非 blocked（存在 2D 回退）", () => {
    const n = requirementNotices("space-satellites", 5, "mercator", noKeys);
    expect(n).toHaveLength(1);
    expect(n[0].level).toBe("degraded");
  });

  it("英文提示不再使用中文句式", () => {
    const n = requirementNotices("infrastructure-buildings", 12, "mercator", noKeys, "en");
    expect(n[0].text).toBe("Zoom in past level 15 to load (now 12.0)");
    const cred = requirementNotices("conflict-events", 5, "mercator", noKeys, "ja");
    expect(cred[0].text).toContain("ACLED 認証情報");
  });

  it("球面投影下三维图层无提示", () => {
    expect(requirementNotices("space-satellites", 5, "globe", noKeys)).toEqual([]);
    expect(requirementNotices("aircraft", 5, "globe", noKeys)).toEqual([]);
  });

  it("登记表里的 minZoom 均为合法缩放级别", () => {
    for (const [id, req] of Object.entries(LAYER_REQUIREMENTS)) {
      if (req.minZoom != null) {
        expect(req.minZoom, id).toBeGreaterThan(0);
        expect(req.minZoom, id).toBeLessThanOrEqual(24);
      }
    }
  });
});

describe("面板重渲染闸门（OPT-002）", () => {
  it("分档只在跨越 minZoom 阈值时变化", async () => {
    const { requirementZoomBucket } = await import("./layerRequirements");
    expect(requirementZoomBucket(9.2)).toBe(requirementZoomBucket(9.9));
    expect(requirementZoomBucket(9.99)).toBeLessThan(requirementZoomBucket(10));
  });
  it("提示读数：已满足时为 Infinity（不随缩放变化），未满足时与显示精度一致且判定不变", async () => {
    const { requirementDisplayZoom, requirementNotices } = await import("./layerRequirements");
    expect(requirementDisplayZoom("grid-mgrs", 8)).toBe(Infinity);
    expect(requirementDisplayZoom("grid-mgrs", 8.7)).toBe(Infinity);
    expect(requirementDisplayZoom("grid-mgrs", 6.96)).toBe(6.9);
    expect(requirementNotices("grid-mgrs", requirementDisplayZoom("grid-mgrs", 6.96), "globe")[0].text).toContain("6.9");
    expect(requirementNotices("grid-mgrs", requirementDisplayZoom("grid-mgrs", 7), "globe")).toHaveLength(0);
  });
});
