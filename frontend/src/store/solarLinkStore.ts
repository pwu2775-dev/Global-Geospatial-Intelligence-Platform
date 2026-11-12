/**
 * 航天面板（MapLibre 侧栏）↔ 太阳系工作区 的一次性跳转请求。
 * 面板写入请求并切换引擎；太阳系工作区挂载时读取并清空，月球 / 火星表面再按 focus 定位到着陆点、轨道器或地名。
 * 反方向：工作区里的详情卡请求「在航天面板查看」，由 SpacePanel 读取 deepBody 切到「深空任务」页签。
 */
import { create } from "zustand";
import { useEngineStore } from "./engineStore";
import { useUIStore } from "./uiStore";

export type SolarFocus =
  | { kind: "site"; id: string }
  | { kind: "orbiter"; id: number }
  | { kind: "name"; name: string };

export interface SolarRequest {
  mode: "space" | "moon" | "mars";
  /** 太阳系视图里要聚焦的目标（DE440 / Horizons 数字 id）。 */
  target?: number;
  /** 月球 / 火星表面要定位的要素。 */
  focus?: SolarFocus;
}

export type DeepBody = "moon" | "mars" | "space";

interface SolarLinkState {
  request: SolarRequest | null;
  setRequest: (r: SolarRequest | null) => void;
  /** 航天面板「深空任务」页签要显示的分区；一次性请求，消费后清空。 */
  deepBody: DeepBody | null;
  setDeepBody: (b: DeepBody | null) => void;
}

export const useSolarLinkStore = create<SolarLinkState>()((set) => ({
  request: null,
  setRequest: (request) => set({ request }),
  deepBody: null,
  setDeepBody: (deepBody) => set({ deepBody }),
}));

/** 从航天面板进入太阳系工作区的指定视图。 */
export function openSolarView(request: SolarRequest): void {
  useSolarLinkStore.getState().setRequest(request);
  useEngineStore.getState().setEngine("solar-system");
}

/** 从太阳系工作区回到地图，并打开航天面板的「深空任务」页签。 */
export function openSpacePanel(body: DeepBody): void {
  useSolarLinkStore.getState().setDeepBody(body);
  useUIStore.setState({ sidebarTab: "space" });
  useEngineStore.getState().setEngine("maplibre");
}
