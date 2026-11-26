import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const CIRCULATION_CHART_TEXT: Record<string, Trio> = {
  localCirculation: r("局地环流", "Local Circulation", "局地環流"),
  hourlyLocalCirculationWindSpeedAndMaxRiseSpeed: r("逐小时局地环流风速与最大上升速度", "Hourly Local Circulation Wind Speed and Maximum Rise Speed", "逐時局地環流風速と最大上昇速度"),
  circulationWindSpeed: r("环流风速", "Circulation Wind Speed", "環流風速"),
  maxRise: r("最大上升", "Max Rise", "最大上昇"),
};
