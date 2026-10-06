/**
 * Cesium 工作区里各图层组件共享的 Viewer。与 MapView 的 MapContext 对称：
 * 由 CesiumWorkspace 创建 Viewer 后提供，Viewer 销毁前置回 null。
 * 图层组件只在 viewer 非 null 时挂资源，并在卸载/viewer 变化时自行移除。
 */

import { createContext, useContext } from "react";
import type { Viewer } from "cesium";

export const CesiumContext = createContext<Viewer | null>(null);
export const useCesium = () => useContext(CesiumContext);
