/**
 * 渲染引擎选择：二维/常规用 MapLibre 工作区，三维原型用 Cesium 工作区。
 * 同一时刻只挂载一个（App 按此切换），切换时由 cameraHandoff 携带视角。
 *
 * 不持久化：Cesium 工作区还是原型，刷新后一律回到 MapLibre，避免原型故障把人锁在坏页面里。
 */

import { create } from "zustand";
import type { MapLibreView } from "../utils/cesium/cameraState";

export type Engine = "maplibre" | "cesium" | "solar-system";

interface EngineState {
  engine: Engine;
  /** 切换瞬间由离开的一方写入、进入的一方读取一次的视角（MapLibre 语义）。null = 用 mapStore 里的持久化视角。 */
  cameraHandoff: MapLibreView | null;
  setEngine: (engine: Engine, handoff?: MapLibreView | null) => void;
}

export const useEngineStore = create<EngineState>()((set) => ({
  engine: "maplibre",
  cameraHandoff: null,
  setEngine: (engine, handoff = null) => set({ engine, cameraHandoff: handoff }),
}));
