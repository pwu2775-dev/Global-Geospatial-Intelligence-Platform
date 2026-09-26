import { describe, expect, it } from "vitest";
import { SATELLITES, findProduct, fmtUtc, frameTimes, productOrDefault, tileUrl } from "./geoSat";

describe("geoSat", () => {
  it("目录：3 颗卫星、共 11 个产品，图层 id 唯一", () => {
    const layers = SATELLITES.flatMap((s) => s.products.map((x) => x.layer));
    expect(SATELLITES).toHaveLength(3);
    expect(layers).toHaveLength(11);
    expect(new Set(layers).size).toBe(11);
  });

  it("Himawari 没有真彩色：换星时退到第一个产品", () => {
    expect(findProduct("himawari", "geocolor")).toBeUndefined();
    expect(productOrDefault("himawari", "geocolor")).toBe("visible");
    expect(productOrDefault("goes-east", "geocolor")).toBe("geocolor");
  });

  it("帧序列：升序、10 分钟间隔、末帧即最新时刻", () => {
    const f = frameTimes("2026-09-26T14:10:00Z", 1);
    expect(f).toEqual(["2026-09-26T13:20:00Z", "2026-09-26T13:30:00Z", "2026-09-26T13:40:00Z", "2026-09-26T13:50:00Z", "2026-09-26T14:00:00Z", "2026-09-26T14:10:00Z"]);
    expect(frameTimes("2026-09-26T00:10:00Z", 1)[0]).toBe("2026-09-25T23:20:00Z");    // 跨日
    expect(frameTimes("2026-09-26T14:10:00Z", 3)).toHaveLength(18);
    expect(frameTimes("garbage", 3)).toEqual([]);
  });

  it("瓦片 URL 含图层、时刻与该产品的最大缩放级", () => {
    const u = tileUrl(findProduct("goes-east", "cleanir")!, "2026-09-26T14:20:00Z");
    expect(u).toBe("https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/GOES-East_ABI_Band13_Clean_Infrared/default/2026-09-26T14:20:00Z/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png");
    expect(tileUrl(findProduct("goes-east", "geocolor")!, "2026-09-26T14:10:00Z")).toContain("Level7");
  });

  it("时刻显示", () => {
    expect(fmtUtc("2026-09-26T14:10:00Z")).toBe("09-26 14:10 UTC");
  });
});
