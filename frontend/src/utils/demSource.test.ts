import { describe, it, expect, beforeEach } from "vitest";
import { clearCoverageCache, demSourceSpec, mapterhornCovers, pickDemKind, tileOf } from "./demSource";

const fx = (status: number | Error, calls: string[] = []) => async (url: string) => {
  calls.push(url);
  if (status instanceof Error) throw status;
  return { status };
};
const view = (zoom = 13) => ({ zoom, center: [139.7, 35.68] as [number, number], bounds: [139.6, 35.6, 139.8, 35.75] as [number, number, number, number] });

beforeEach(() => clearCoverageCache());

describe("demSource", () => {
  it("tileOf 与后端一致", () => {
    expect(tileOf(139.7, 35.68, 13)).toEqual([7274, 3225]);
  });
  it("规格：Mapterhorn 512px/webp，AWS 256px", () => {
    expect(demSourceSpec("mapterhorn")).toMatchObject({ tileSize: 512, attribution: "© Mapterhorn" });
    expect(demSourceSpec("mapterhorn").tiles[0]).toContain("tiles.mapterhorn.com");
    expect(demSourceSpec("aws")).toMatchObject({ tileSize: 256, maxzoom: 13 });
  });
  it("200→覆盖，404→没覆盖，二者都缓存", async () => {
    const calls: string[] = [];
    expect(await mapterhornCovers(139.7, 35.68, fx(200, calls))).toBe(true);
    expect(await mapterhornCovers(139.7, 35.68, fx(404, calls))).toBe(true);   // 第二次命中缓存，不看新响应
    expect(calls).toHaveLength(1);
    expect(await mapterhornCovers(113.3, 23.1, fx(404))).toBe(false);
  });
  it("429/503/网络错误当没覆盖且不缓存", async () => {
    for (const st of [429, 503, new Error("net")]) {
      expect(await mapterhornCovers(8.5, 47.3, fx(st as number))).toBe(false);
    }
    const calls: string[] = [];
    expect(await mapterhornCovers(8.5, 47.3, fx(200, calls))).toBe(true);       // 之前失败没被缓存
    expect(calls).toHaveLength(1);
  });
  it("auto：中心+四角全覆盖才用 Mapterhorn", async () => {
    expect(await pickDemKind("auto", view(), fx(200))).toBe("mapterhorn");
    let n = 0;
    const partial = async () => ({ status: n++ === 3 ? 404 : 200 });
    clearCoverageCache();
    expect(await pickDemKind("auto", view(), partial)).toBe("aws");
  });
  it("缩放太低或强制 aws 时不探测", async () => {
    const calls: string[] = [];
    expect(await pickDemKind("auto", view(9), fx(200, calls))).toBe("aws");
    expect(await pickDemKind("aws", view(14), fx(200, calls))).toBe("aws");
    expect(calls).toHaveLength(0);
  });
});
