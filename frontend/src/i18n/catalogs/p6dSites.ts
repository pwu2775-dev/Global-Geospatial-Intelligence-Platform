import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const P6D_SITES_TEXT: Record<string, Trio> = {
  macroGlobal: r("全球", "Global", "全世界"),
  macroUnnamedPort: r("未命名港口", "Unnamed port", "名称未設定の港"),
  macroEarthquakeEvent: r("地震事件", "Earthquake event", "地震イベント"),
};
