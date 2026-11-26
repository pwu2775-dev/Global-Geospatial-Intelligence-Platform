import type { Trio } from "../catalog";
const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });
export const P6A_MAP_SMALL: Record<string, Trio> = {
  waypointNameLabel: r("名称", "Name", "名称"),
  waypointPopupFooter: r("FAA CIFP · 航路航点", "FAA CIFP · Airway waypoint", "FAA CIFP · 航空路ウェイポイント"),
  asteroidCloudTopLabel: r("↑ 尘柱顶 · 估算 {{height}}", "↑ Dust column top · estimated {{height}}", "↑ ダストコラム頂 · 推定 {{height}}"),
  nuclearCloudTopLabel: r("↑ 爆云顶 · 估算 {{height}}", "↑ Cloud top · estimated {{height}}", "↑ 爆雲頂 · 推定 {{height}}"),
  userPinCoordsLabel: r("坐标", "Coordinates", "座標"),
  userPinDelete: r("删除图钉", "Delete pin", "ピンを削除"),
  gbifDensityAttribution: r(
    "GBIF（api.gbif.org/v2/map）· 观测记录密度，非物种丰度",
    "GBIF (api.gbif.org/v2/map) · Observation record density, not species abundance",
    "GBIF（api.gbif.org/v2/map）・観測記録密度、種の豊富さを示すものではありません",
  ),
  transitUnnamedStop: r("未命名站点", "Unnamed stop", "名称なしの停留所"),
  transitUnnamedRoute: r("未命名线路", "Unnamed route", "名称なしの路線"),
  tiandituAttribution: r("天地图 / 国家基础地理信息中心", "Tianditu / National Geomatics Center of China", "Tianditu / National Geomatics Center of China"),
  plotTextPrompt: r("标注文字", "Label text", "ラベル文字"),
  signalsPopupTitle: r("红绿灯位置", "Traffic signal locations", "信号機の位置"),
  signalsPopupNote: r("仅标注位置，非实时相位状态", "Locations only; not real-time signal phase status", "位置のみの表示です。リアルタイムの信号フェーズではありません"),
  importPopupTitle: r("导入要素", "Imported feature", "読み込んだフィーチャ"),
  importNoAttributes: r("（无属性字段）", "(No attribute fields)", "（属性フィールドなし）"),
  overpassFeatureFallback: r("OSM 要素", "OSM feature", "OSM フィーチャ"),
  timezoneCurrentOffset: r("当前偏移", "Current offset", "現在のオフセット"),
  agentFocusUnavailable: r("聚焦通道不可用", "Focus channel unavailable", "フォーカスチャネルが利用できません"),
};
