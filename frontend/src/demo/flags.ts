/**
 * 演示模式的编译期开关。本文件是普通构建里唯一会留下的演示相关代码：
 * 两个布尔常量在非演示构建下被 Vite 静态折叠为 false，所有依赖它们的分支都会被摇掉。
 * 真正的演示逻辑（src/demo/runtime.ts）只经动态 import 加载，普通构建产物里不含它。
 */

import type { Trio } from "../i18n/catalog";

export const DEMO_ENABLED = import.meta.env.VITE_DEMO === "1";

/** 录制模式：普通开发构建 + VITE_DEMO_RECORD=1，只记录发往后端的 GET，不改任何行为。 */
export const DEMO_RECORD = import.meta.env.VITE_DEMO_RECORD === "1";

/** 非演示构建里模块级状态的可变位置；演示运行时加载后写回。普通构建恒为 null。 */
export const demoState: { current: { generatedAt: string | null } | null } = { current: null };

/** 快照里没有数据的图层 id（演示运行时据 _meta.json 的 available_paths 算出；普通构建恒为空）。 */
export const demoNoDataLayers: { current: ReadonlySet<string> } = { current: new Set() };

/**
 * 演示文案的可变槽：演示运行时（runtime.ts，普通构建不含）加载后把整个三语目录写进来，
 * 供非渲染上下文（axios 拦截器、store、工具函数）取词。普通构建恒为 null，
 * 取词函数返回 undefined，调用方走原有兜底文案——目录本体不会进普通产物。
 */
export const demoTexts: { current: Record<string, Trio> | null } = { current: null };
