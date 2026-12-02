/**
 * 演示模式入口。本文件被 main.tsx / 各组件静态导入，所以不能直接 import runtime.ts——
 * 否则普通构建也会把演示运行时打进去。运行时与录制器一律经 dynamic import 加载。
 * flags.ts 里的两个布尔常量在非演示构建下被静态折叠，依赖它们的分支全部被摇掉。
 */

import { DEMO_ENABLED, DEMO_RECORD, demoState } from "./flags";
import { DEMO_HIDDEN_LAYERS } from "./policy";

export { DEMO_ENABLED, DEMO_RECORD };
export { DEMO_NO_DATA_LAYERS, DEMO_SOLAR_NO_DATA_LAYERS, DEMO_SOLAR_NO_DATA_TOOLS } from "./policy";
export { demoNoDataLayers } from "./flags";
export { DEMO_HIDDEN_LAYERS, DEMO_HIDDEN_PRESETS, DEMO_HIDDEN_TABS, DEMO_LIMITED_TABS, withoutHiddenLayers } from "./policy";

/** 编译期常量：是否运行在演示模式（VITE_DEMO === "1"）。 */
export const isDemo = DEMO_ENABLED;

/** 编译期常量：是否处于录制模式（VITE_DEMO_RECORD === "1"）。 */
export const isDemoRecord = DEMO_RECORD;

/** 演示元数据（_meta.json）；运行时加载前 current 为 null。普通构建恒为 null。 */
export const demoMeta = demoState;

/**
 * 应用启动最早期调用（main.tsx）：演示模式先装好适配器再加载 appMain，
 * 这样各 zustand persist store 与首轮请求都在演示环境里跑。
 */
export async function bootstrapDemo(): Promise<void> {
  if (DEMO_ENABLED) {
    const [{ installDemoRuntime }, client] = await Promise.all([
      import("./runtime"),
      import("../api/client").then((m) => m.default),
    ]);
    installDemoRuntime([client]);
    // mapStore 的 persist 在首次 import 时从 localStorage 恢复 activeLayerIds：
    // 先在这里触发导入，再把用户残留的隐藏图层（mil-* / conflict-* …）清掉，
    // 这样后面 appMain 依赖图里再 import 到它时拿到的就是已清理的状态，且不会二次恢复。
    const { useMapStore } = await import("../store/mapStore");
    applyDemoLayerPolicy(useMapStore);
    return;
  }
  if (DEMO_RECORD) {
    const [{ installRecorder }, client] = await Promise.all([
      import("./recorder"),
      import("../api/client").then((m) => m.default),
    ]);
    installRecorder(client);
  }
}

/** 演示构建下把已开启的隐藏图层从 activeLayerIds 中移除；非演示构建是空操作。 */
export function applyDemoLayerPolicy(store: { getState: () => { activeLayerIds: Set<string>; setActiveLayers: (ids: string[]) => void } }): void {
  if (!DEMO_ENABLED) return;
  const s = store.getState();
  const kept = Array.from(s.activeLayerIds).filter((id) => !DEMO_HIDDEN_LAYERS.has(id));
  if (kept.length !== s.activeLayerIds.size) s.setActiveLayers(kept);
}
