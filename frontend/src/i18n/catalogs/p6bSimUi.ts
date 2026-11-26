/**
 * 推演面板共用小组件（simUi.tsx）的三语目录。
 * 供地震/洪水/海啸/野火/风暴等面板共用：时间进度条、信源降级提示、导出按钮。
 * 后端返回的信源状态值保留为数据；已知信源键用 id→译名映射。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const P6B_SIM_UI_TEXT: Record<string, Trio> = {
  timeProgress: r("时间进度", "Time progress", "時間の進行"),
  hoursUnit: r("小时", "h", "時間"),
  listSep: r("、", ", ", "、"),
  degradedNote: r(
    "部分信源不可用：{{sources}}。核心计算仍按公开模型算出，但对应的增强项已降级或缺失。",
    "Some sources are unavailable: {{sources}}. Core calculations still follow public models, but the corresponding enhancements are degraded or missing.",
    "一部の情報源が利用できません：{{sources}}。中核の計算は公開モデルに基づいて行われますが、対応する拡張項目は縮退または欠落しています。",
  ),
  exportButton: r("导出完整数据（JSON）", "Export full data (JSON)", "完全なデータをエクスポート（JSON）"),

  // ── 信源键 → 译名 ──
  srcWeather: r("气象", "Weather", "気象"),
  srcElevation: r("高程", "Elevation", "標高"),
  srcPopulation: r("人口/设施", "Population/facilities", "人口・施設"),
  srcTerrain: r("地形通视", "Terrain line-of-sight", "地形の可視性"),
  srcTargets: r("疏散目的地检索", "Evacuation destination search", "避難先の検索"),
  srcAirports: r("机场数据", "Airport data", "空港データ"),
  srcRouting: r("路网路由", "Road routing", "道路ルーティング"),
  srcOsm: r("OSM 设施/管网", "OSM facilities/networks", "OSM 施設・ネットワーク"),
  srcPowerPlants: r("WRI 电厂清单", "WRI power plant list", "WRI 発電所リスト"),
  srcAircraft: r("实时航空器(ADS-B)", "Live aircraft (ADS-B)", "リアルタイム航空機（ADS-B）"),
};

/** 后端信源键 → 目录键。未知键原样展示（保留为数据）。 */
export const P6B_SOURCE_KEY: Record<string, string> = {
  weather: "srcWeather",
  elevation: "srcElevation",
  population: "srcPopulation",
  terrain_shielding: "srcTerrain",
  targets: "srcTargets",
  airports: "srcAirports",
  routing: "srcRouting",
  osm: "srcOsm",
  power_plants: "srcPowerPlants",
  aircraft: "srcAircraft",
};
