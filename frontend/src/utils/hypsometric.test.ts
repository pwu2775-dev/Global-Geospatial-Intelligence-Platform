import { describe, expect, it } from "vitest";
import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { SCHEMES, colorReliefExpr, legendStops, type SchemeId } from "./hypsometric";

const ids = SCHEMES.map((s) => s.id);

describe("hypsometric", () => {
  it("3 套配色方案", () => {
    expect(ids.sort()).toEqual(["classic", "gray", "vivid"]);
  });

  it.each(["classic", "gray", "vivid"] as SchemeId[])("%s：表达式通过 MapLibre 样式规范校验（含/不含海底）", (id) => {
    for (const ocean of [true, false]) {
      const style = {
        version: 8,
        sources: { d: { type: "raster-dem", tiles: ["https://x/{z}/{x}/{y}.png"], encoding: "terrarium", tileSize: 256 } },
        layers: [{ id: "l", type: "color-relief", source: "d", paint: { "color-relief-color": colorReliefExpr(id, ocean), "color-relief-opacity": 0.6 } }],
      };
      expect(validateStyleMin(style as any).map((e: { message: string }) => e.message)).toEqual([]);
    }
  });

  it("插值节点的海拔严格递增（MapLibre 要求）", () => {
    for (const id of ids) for (const ocean of [true, false]) {
      const e = colorReliefExpr(id, ocean) as unknown[];
      const stops: number[] = [];
      for (let i = 3; i < e.length; i += 2) stops.push(e[i] as number);
      expect(stops.every((v, i) => i === 0 || v > stops[i - 1]), `${id}/${ocean}`).toBe(true);
    }
  });

  it("不含海底时 0 m 以下完全透明；含海底时有蓝色调", () => {
    const off = colorReliefExpr("classic", false) as unknown[];
    expect(String(off[4])).toMatch(/rgba\(.*,\s*0\)/);            // 第一个色标（最低海拔）透明
    const on = colorReliefExpr("classic", true) as unknown[];
    expect(String(on[4])).not.toMatch(/,\s*0\)$/);
  });

  it("图例：升序、含 0 m 与最高海拔标注", () => {
    const l = legendStops("classic", false);
    expect(l[0].elevation).toBeLessThanOrEqual(0);
    expect(l[l.length - 1].elevation).toBeGreaterThan(5000);
    expect(l.every((s, i) => i === 0 || s.elevation > l[i - 1].elevation)).toBe(true);
  });
});
