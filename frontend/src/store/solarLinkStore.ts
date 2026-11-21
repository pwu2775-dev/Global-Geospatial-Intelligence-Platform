/**
 * 航天面板（MapLibre 侧栏）↔ 太阳系工作区 的一次性跳转请求。
 * 面板写入请求并切换引擎；太阳系工作区挂载时读取并清空，月球 / 火星表面再按 focus 定位到着陆点、轨道器或地名。
 * 反方向：工作区里的详情卡请求「在航天面板查看」，由 SpacePanel 读取 deepBody 切到「深空任务」页签。
 */
import { create } from "zustand";
import { useEngineStore } from "./engineStore";
import { useUIStore } from "./uiStore";
import { useSpaceWeatherStore, type EarthImpactRequest } from "./spaceWeatherStore";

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
  /** 把模拟时间拨到此刻（UTC 毫秒），如从地球侧「在太阳系中查看来源」跳来。 */
  epochMs?: number;
  /** 打开日球层空间天气并选中该 DONKI 事件。 */
  helioEventId?: string;
  /** 打开天体动力学「发射窗口」并预选出发/目标行星。 */
  dynamics?: { origin: number; target: number };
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

/** 从太阳系工作区「在地球视图查看影响」：切回地图，地球侧按请求打开图层并把时间提示给用户。 */
export function openEarthImpact(r: EarthImpactRequest): void {
  useSpaceWeatherStore.getState().requestEarthImpact(r);
  useEngineStore.getState().setEngine("maplibre");
}

/** 从地球侧「在太阳系中查看来源」：进入太阳系全景，时间拨到事件时刻并打开空间天气。 */
export function openSolarEvent(epochMs: number, helioEventId?: string): void {
  openSolarView({ mode: "space", target: 10, epochMs, helioEventId });
}

/** 从太阳系工作区回到地图，并打开航天面板的「深空任务」页签。 */
export function openSpacePanel(body: DeepBody): void {
  useSolarLinkStore.getState().setDeepBody(body);
  useUIStore.setState({ sidebarTab: "space" });
  useEngineStore.getState().setEngine("maplibre");
}
