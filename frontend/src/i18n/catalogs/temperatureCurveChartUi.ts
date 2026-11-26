import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const TEMPERATURE_CURVE_CHART_TEXT: Record<string, Trio> = {
  twentyFourHourTemperatureCurve: r("24 小时温度曲线", "24 hour temperature curve", "24時間温度曲線"),
  twentyFourHourRegionalAverage: r("24 小时区域均值、最热格、最冷格与乡村基准温度曲线", "24 Hour Regional Average, Hottest Cell, Coldest Cell and Rural Baseline Temperature Curve", "24時間区域平均、最も熱いセル、最も冷たいセルと農村基準温度曲線"),
  mapCurrent: r("（地图当前）", "(Map Current)", "(地図現在)"),
};
