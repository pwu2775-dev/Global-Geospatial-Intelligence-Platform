import { mergeConfig } from "vite";
import { defineConfig } from "vitest/config";
import viteConfig from "./vite.config";

// vitest 会优先读 vitest.config.ts；用 mergeConfig 复用 vite.config.ts 的
// 插件（React、Cesium 静态资源中间件）与 envDir，避免两套配置漂移。
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      // 现有测试断言中文文案：把默认语言固定为 zh-CN（详见 src/testSetup.ts）
      setupFiles: ["./src/testSetup.ts"],
    },
  }),
);