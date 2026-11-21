import { describe, expect, it } from "vitest";
import { decodeGravity, divergingColor, nearestFeature, symmetricRange } from "./solarGravity";
import type { FeatureName } from "./solarSurfaceOverlay";

const f = (name: string, lat: number, lon: number, diameterKm: number): FeatureName => ({ name, zh: "", kind: "m" as never, lat, lon, diameterKm });

describe("solarGravity", () => {
  it("int16 小端解码与缩放（含负值）", () => {
    const bytes = new Int16Array([1234, -567, 0, 32000]);
    const b64 = btoa(String.fromCharCode(...new Uint8Array(bytes.buffer)));
    const g = decodeGravity({ data: b64, scale: 10, nx: 2, ny: 2 } as never);
    expect(Array.from(g.values)).toEqual([123.4, -56.7, 0, 3200].map((v) => Math.fround(v)));
  });

  it("对称色标范围取 2%/98% 分位绝对值较大者；零点近白且半透明", () => {
    expect(symmetricRange({ p02: -300, p98: 500 })).toBe(500);
    const [r, g, b, a] = divergingColor(0);
    expect(Math.min(r, g, b)).toBeGreaterThan(240);
    expect(a).toBeLessThan(0.3);
    expect(divergingColor(1)[0]).toBeGreaterThan(divergingColor(1)[2]);
    expect(divergingColor(-1)[2]).toBeGreaterThan(divergingColor(-1)[0]);
  });

  it("点落在大地物内部时取该大地物，而不是旁边更近的小地物", () => {
    const names = [f("Olympus Mons", 18.65, -133.8, 600), f("Olympus Rupes", 18.4, -134.4, 30)];
    expect(nearestFeature(names, 18, -133, 3389.5)!.feature.name).toBe("Olympus Mons");
    expect(nearestFeature([], 0, 0, 1)).toBeNull();
    // 远处的巨型月海不因半径大而胜过附近的小坑
    const moon = [f("Oceanus Procellarum", 20, -57, 2568), f("Cockcroft", 31, -163, 93)];
    expect(nearestFeature(moon, 22, -138, 1737.4)!.feature.name).toBe("Cockcroft");
  });
});
