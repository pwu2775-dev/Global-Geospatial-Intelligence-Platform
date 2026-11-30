// 入口：桌面版先从本机备份恢复界面设置（见 utils/desktopSettingsSync.ts），再加载应用。
// 恢复必须早于应用模块导入——各 zustand persist store 在导入时就读取 localStorage。
import { restoreDesktopSettings, startDesktopSettingsSync } from "./utils/desktopSettingsSync";

restoreDesktopSettings()
  .then(({ enabled }) => { if (enabled) startDesktopSettingsSync(); })
  .catch(() => undefined)
  .finally(() => { void import("./appMain"); });
