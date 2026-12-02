// 入口：桌面版先从本机备份恢复界面设置（见 utils/desktopSettingsSync.ts），再加载应用。
// 恢复必须早于应用模块导入——各 zustand persist store 在导入时就读取 localStorage。
//
// 演示模式（VITE_DEMO === "1"）下跳过桌面设置同步（没有后端），并在最早期装好快照适配器；
// 演示运行时经 dynamic import 加载，普通构建产物里不含它（见 src/demo/index.ts）。
import { restoreDesktopSettings, startDesktopSettingsSync } from "./utils/desktopSettingsSync";
import { bootstrapDemo, isDemo } from "./demo";

async function prepare(): Promise<void> {
  // 演示模式不请求后端；录制模式（普通构建）下照常走桌面设置恢复
  if (!isDemo) {
    const { enabled } = await restoreDesktopSettings().catch(() => ({ enabled: false }));
    if (enabled) startDesktopSettingsSync();
  }
  await bootstrapDemo().catch(() => undefined);
}

prepare().finally(() => { void import("./appMain"); });
