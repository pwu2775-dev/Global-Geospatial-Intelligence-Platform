import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLayerStatusStore } from "./layerStatusStore";

/** 侧栏上下闪烁的回归测试：error↔ok/empty 的秒级翻转会让图层状态提示行
 * 不停出现/消失、列表整体上下跳动。错误在粘滞窗口内不得被 ok/empty 清除。 */
describe("layerStatusStore 错误粘滞", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000_000);
    const { clear } = useLayerStatusStore.getState();
    for (const id of Object.keys(useLayerStatusStore.getState().status)) clear(id);
  });
  afterEach(() => vi.useRealTimers());

  it("error 后窗口内的 ok/empty 不生效", () => {
    const { markError, markOk, markEmpty } = useLayerStatusStore.getState();
    markError("osint-satellite", "网络不可达");
    vi.setSystemTime(1_000_003_000);
    markOk("osint-satellite");
    markEmpty("osint-satellite", "无要素");
    expect(useLayerStatusStore.getState().status["osint-satellite"]?.state).toBe("error");
  });

  it("empty 后窗口内的 ok 不生效（轮询图层无要素/正常不得反复翻转）", () => {
    const { markEmpty, markOk } = useLayerStatusStore.getState();
    markEmpty("aircraft", "数据源正常，当前视野内无要素");
    vi.setSystemTime(1_000_005_000);
    markOk("aircraft");
    expect(useLayerStatusStore.getState().status["aircraft"]?.state).toBe("empty");
  });

  it("error/empty 提示行可见时 loading 不清除提示", () => {
    const { markError, markLoading, markEmpty } = useLayerStatusStore.getState();
    markError("osint-satellite", "网络不可达");
    markLoading("osint-satellite");
    expect(useLayerStatusStore.getState().status["osint-satellite"]?.state).toBe("error");
    // 脱离粘滞窗口后 empty 落定，loading 同样不清除
    vi.setSystemTime(1_000_009_000);
    markEmpty("osint-satellite", "无要素");
    markLoading("osint-satellite");
    expect(useLayerStatusStore.getState().status["osint-satellite"]?.state).toBe("empty");
  });

  it("窗口过后 ok 正常解除错误", () => {
    const { markError, markOk } = useLayerStatusStore.getState();
    markError("osint-satellite", "网络不可达");
    vi.setSystemTime(1_000_009_000);
    markOk("osint-satellite");
    expect(useLayerStatusStore.getState().status["osint-satellite"]?.state).toBe("ok");
  });

  it("持续失败会不断刷新粘滞窗口，不会因首次错误时间过老被提前解除", () => {
    const { markError, markOk } = useLayerStatusStore.getState();
    markError("osint-satellite", "网络不可达");
    // 重复同一条错误被去重（不触发重渲染），但粘滞计时持续刷新
    vi.setSystemTime(1_000_007_000);
    markError("osint-satellite", "网络不可达");
    vi.setSystemTime(1_000_009_000); // 距首次错误已超 8s，但距最近一次错误仅 2s
    markOk("osint-satellite");
    expect(useLayerStatusStore.getState().status["osint-satellite"]?.state).toBe("error");
  });

  it("clear 解除粘滞（图层关闭后重新打开是全新周期）", () => {
    const { markError, markOk, clear } = useLayerStatusStore.getState();
    markError("osint-satellite", "网络不可达");
    clear("osint-satellite");
    markOk("osint-satellite");
    expect(useLayerStatusStore.getState().status["osint-satellite"]?.state).toBe("ok");
  });
});
