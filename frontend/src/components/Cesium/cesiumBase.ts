/** 必须先于 `import "cesium"` 执行：告诉 Cesium 去哪取 Workers/Assets/ThirdParty/Widgets（由 vite.config.ts 提供）。 */
(window as unknown as { CESIUM_BASE_URL?: string }).CESIUM_BASE_URL = "/cesium/";
export {};
