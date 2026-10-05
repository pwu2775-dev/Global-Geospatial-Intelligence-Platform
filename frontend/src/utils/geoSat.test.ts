import { describe, expect, it } from "vitest";
import { SATELLITES, findProduct, fmtUtc, frameTimes, frameWindow, productOrDefault, tileUrl } from "./geoSat";

describe("frameWindow：哪些帧需要真的加载瓦片", () => {
  const on = (w: boolean[]) => w.flatMap((v, i) => (v ? [i] : []));

  it("播放时全部帧都要（预加载，播放才不会卡在空白帧）", () => {
    expect(on(frameWindow(5, 18, true))).toHaveLength(18);
  });

  it("暂停时只要当前帧及前后各一帧（单步/拖时间轴不闪），其余不加载", () => {
    expect(on(frameWindow(5, 18, false))).toEqual([4, 5, 6]);
  });

  it("首尾回绕：步进按模 n 循环，所以第 0 帧的前一帧是最后一帧", () => {
    expect(on(frameWindow(0, 18, false))).toEqual([0, 1, 17]);
    expect(on(frameWindow(17, 18, false))).toEqual([0, 16, 17]);
  });

  it("radius 可调；帧数很少时窗口覆盖全部", () => {
    expect(on(frameWindow(5, 18, false, 0))).toEqual([5]);
    expect(on(frameWindow(5, 18, false, 2))).toEqual([3, 4, 5, 6, 7]);
    expect(on(frameWindow(0, 2, false))).toEqual([0, 1]);
    expect(on(frameWindow(0, 3, false))).toEqual([0, 1, 2]);
  });

  it("没有帧时返回空；下标越界时钳制到合法范围", () => {
    expect(frameWindow(0, 0, false)).toEqual([]);
    expect(on(frameWindow(99, 6, false))).toEqual([0, 4, 5]);
    expect(on(frameWindow(-3, 6, false))).toEqual([0, 1, 5]);
  });
});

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
