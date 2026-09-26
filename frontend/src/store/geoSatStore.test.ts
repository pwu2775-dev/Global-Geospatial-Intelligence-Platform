/** @vitest-environment jsdom */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../api/client", () => ({ default: { get: vi.fn() } }));
import apiClient from "../api/client";
import { currentFrames, useGeoSatStore } from "./geoSatStore";

const get = apiClient.get as unknown as ReturnType<typeof vi.fn>;
const LATEST = {
  "GOES-East_ABI_GeoColor": "2026-09-26T14:10:00Z",
  "GOES-East_ABI_Band13_Clean_Infrared": "2026-09-26T14:20:00Z",
  "Himawari_AHI_Band3_Red_Visible_1km": "2026-09-26T14:10:00Z",
};

beforeEach(() => {
  get.mockReset();
  useGeoSatStore.setState({ sat: "goes-east", product: "geocolor", spanH: 3, latest: {}, index: 0, playing: false, error: null });
});

describe("geoSatStore", () => {
  it("loadLatest 后停在最新一帧，帧序列按各图层自己的最新时刻", async () => {
    get.mockResolvedValueOnce({ data: { latest: LATEST, attribution: "NASA", stale: false } });
    await useGeoSatStore.getState().loadLatest();
    const s = useGeoSatStore.getState();
    const f = currentFrames(s);
    expect(f).toHaveLength(18);
    expect(f[f.length - 1]).toBe("2026-09-26T14:10:00Z");
    expect(s.index).toBe(17);
    useGeoSatStore.getState().setProduct("cleanir");
    expect(currentFrames(useGeoSatStore.getState()).slice(-1)[0]).toBe("2026-09-26T14:20:00Z");
  });

  it("换成没有该产品的卫星时退到其第一个产品，并停止播放", async () => {
    get.mockResolvedValueOnce({ data: { latest: LATEST, attribution: "", stale: false } });
    await useGeoSatStore.getState().loadLatest();
    useGeoSatStore.getState().setPlaying(true);
    useGeoSatStore.getState().setSat("himawari");
    const s = useGeoSatStore.getState();
    expect(s.product).toBe("visible");
    expect(s.playing).toBe(false);
    expect(currentFrames(s).slice(-1)[0]).toBe("2026-09-26T14:10:00Z");
  });

  it("step 循环翻帧并暂停；setIndex 夹在范围内", async () => {
    get.mockResolvedValueOnce({ data: { latest: LATEST, attribution: "", stale: false } });
    await useGeoSatStore.getState().loadLatest();
    useGeoSatStore.getState().setPlaying(true);
    useGeoSatStore.getState().step(1);                    // 最后一帧 +1 → 回到第 0 帧
    expect(useGeoSatStore.getState().index).toBe(0);
    expect(useGeoSatStore.getState().playing).toBe(false);
    useGeoSatStore.getState().step(-1);
    expect(useGeoSatStore.getState().index).toBe(17);
    useGeoSatStore.getState().setIndex(999);
    expect(useGeoSatStore.getState().index).toBe(17);
  });

  it("时间跨度改变帧数", async () => {
    get.mockResolvedValueOnce({ data: { latest: LATEST, attribution: "", stale: false } });
    await useGeoSatStore.getState().loadLatest();
    useGeoSatStore.getState().setSpan(1);
    expect(currentFrames(useGeoSatStore.getState())).toHaveLength(6);
    useGeoSatStore.getState().setSpan(6);
    expect(currentFrames(useGeoSatStore.getState())).toHaveLength(36);
  });

  it("加载失败写 error，不抛", async () => {
    get.mockRejectedValueOnce({ response: { data: { error: "GIBS 不可用" } } });
    await useGeoSatStore.getState().loadLatest();
    expect(useGeoSatStore.getState().error).toContain("GIBS");
  });
});
