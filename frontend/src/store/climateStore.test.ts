import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../api/client", () => ({ default: { get: vi.fn() } }));
import apiClient from "../api/client";
import { emissionsKey, errorDetail, resetClimateStore, useClimateStore } from "./climateStore";

const get = apiClient.get as unknown as ReturnType<typeof vi.fn>;
beforeEach(() => { get.mockReset(); resetClimateStore(); });

describe("climateStore", () => {
  it("概览：loading -> ready，随后不重复请求，force 才重取", async () => {
    get.mockResolvedValue({ data: { generated_at: "t", indicators: [], gaps: [] } });
    const p = useClimateStore.getState().loadOverview();
    expect(useClimateStore.getState().overview.status).toBe("loading");
    await p;
    expect(useClimateStore.getState().overview.status).toBe("ready");
    await useClimateStore.getState().loadOverview();
    expect(get).toHaveBeenCalledTimes(1);
    await useClimateStore.getState().loadOverview(true);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("概览失败：保留后端 detail", async () => {
    get.mockRejectedValue({ response: { status: 502, data: { detail: "上游不可用" } } });
    await useClimateStore.getState().loadOverview();
    const o = useClimateStore.getState().overview;
    expect(o.status).toBe("error");
    expect(o.error).toContain("上游不可用");
    expect(o.error).toContain("502");
  });

  it("序列按 id 独立存放，失败不影响其他指标", async () => {
    get.mockImplementation((url: string) =>
      url.endsWith("/co2") ? Promise.resolve({ data: { id: "co2", kind: "monthly" } })
        : Promise.reject({ response: { status: 502, data: { detail: "缺缓存" } } }));
    await useClimateStore.getState().loadSeries("co2");
    await useClimateStore.getState().loadSeries("ch4");
    const s = useClimateStore.getState().series;
    expect(s.co2.status).toBe("ready");
    expect(s.ch4.status).toBe("error");
    expect(s.ch4.error).toContain("缺缓存");
    expect(get).toHaveBeenCalledWith("/climate/series/co2");
  });

  it("排放：带 year/limit 参数，按 key 缓存", async () => {
    get.mockResolvedValue({ data: { year: 2023, items: [] } });
    await useClimateStore.getState().loadEmissions(2023, 15);
    expect(get).toHaveBeenCalledWith("/climate/emissions/top", { params: { limit: 15, year: 2023 } });
    expect(useClimateStore.getState().emissions[emissionsKey(2023, 15)].status).toBe("ready");
  });

  it("空气质量：成功与失败", async () => {
    get.mockResolvedValueOnce({ data: { generated_at: "t", source: "s", cities: [] } });
    await useClimateStore.getState().loadAirQuality();
    expect(useClimateStore.getState().airQuality.status).toBe("ready");
    get.mockRejectedValueOnce(new Error("boom"));
    await useClimateStore.getState().loadAirQuality(true);
    expect(useClimateStore.getState().airQuality.error).toBe("boom");
  });

  it("selectIndicator 选中并切到趋势页", () => {
    useClimateStore.getState().selectIndicator("gistemp");
    const s = useClimateStore.getState();
    expect(s.selectedIndicator).toBe("gistemp");
    expect(s.page).toBe("trends");
  });

  it("errorDetail：对象 detail 序列化、无响应回退", () => {
    expect(errorDetail({ response: { status: 409, data: { detail: { code: "x" } } } })).toContain('"code":"x"');
    expect(errorDetail({ response: { status: 500, data: {} } })).toBe("请求失败（500）");
  });
});
