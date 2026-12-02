/** 演示模式下经过 apiClient 完整拦截器链的回归测试。
 *  曾经的 bug：演示适配器把图层标成 demoNoData 后，共用错误拦截器又按通用错误重标一遍，
 *  图层开关上的「演示版无数据」标签被覆盖，界面上看不到。 */
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../demo", () => ({ isDemo: true }));

describe("apiClient 演示模式错误拦截", () => {
  afterEach(() => vi.restoreAllMocks());

  it("demo_unavailable 的 503 → 图层保持 demoNoData，且不刷 console.error", async () => {
    const { default: apiClient } = await import("./client");
    const { layerStatus, useLayerStatusStore } = await import("../store/layerStatusStore");
    layerStatus.clear("transport-disruptions");
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const prev = apiClient.defaults.adapter;
    apiClient.defaults.adapter = async (config) => {
      // 模拟演示适配器：先标演示标签，再以 503 拒绝
      layerStatus.diagnostic("transport-disruptions", "demoNoData");
      const e: any = new Error("Request failed with status code 503");
      e.config = config;
      e.response = { status: 503, data: { error: "demo_unavailable", note_id: "demoUnavailable" }, config, headers: {} };
      throw e;
    };
    try {
      await expect(apiClient.get("/transport/ports/disruptions")).rejects.toBeTruthy();
    } finally {
      apiClient.defaults.adapter = prev;
    }
    const st = useLayerStatusStore.getState().status["transport-disruptions"];
    expect(st?.diagnosticId).toBe("demoNoData");
    expect(err).not.toHaveBeenCalled();
    layerStatus.clear("transport-disruptions");
  });
});
