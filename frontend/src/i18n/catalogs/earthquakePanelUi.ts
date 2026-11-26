/**
 * 地震烈度推演面板（EarthquakePanel.tsx）的三语目录。
 * Trio：r(zh-CN, en, ja)；渲染期用 useCatalog(EARTHQUAKE_PANEL_TEXT, "earthquakePanelUi")。
 *
 * 后端返回的原始字符串（站点条件说明 site_note、历史地震 note/source、
 * meta.disclaimer）保留为数据；已知枚举（中国地震烈度表 6~11 度、
 * 历史地震参考库 id）用 id→译名映射，查不到回退后端原文。
 *
 * 地震术语用标准译名：マグニチュード / 震度 / 震源深さ / 等震線；日文不出现
 * 简体专用字形。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const EARTHQUAKE_PANEL_TEXT: Record<string, Trio> = {
  // ── 震中 ──
  epicenterLocation: r("震中位置", "Epicenter", "震央位置"),
  pickOnMap: r("在地图上取点", "Pick on map", "地図上で選択"),
  pickingOnMap: r("点击地图选取…", "Click the map to pick…", "地図をクリックして選択…"),
  useMapCenter: r("用当前地图中心", "Use current map center", "現在の地図中心を使用"),
  errorMapNotReady: r("地图尚未就绪", "Map is not ready yet", "地図はまだ準備できていません"),
  labelCoordinates: r("坐标", "Coordinates", "座標"),
  emptyGroundZero: r(
    "尚未选取震中。取点后将拉取该位置的地面高程与周边聚落人口用于伤亡量级估算。",
    "No epicenter selected yet. After picking a point, ground elevation and nearby settlement population there are fetched for order-of-magnitude casualty estimation.",
    "まだ震央が選択されていません。地点を選択すると、その位置の地盤標高と周辺集落の人口を取得し、死傷者のオーダー推定に用います。",
  ),

  // ── 震级来源 ──
  magnitudeSource: r("震级来源", "Magnitude source", "マグニチュードのソース"),
  customMagnitude: r("自定义震级", "Custom magnitude", "カスタムマグニチュード"),
  catalogOption: r("{{name}}（{{year}}） M{{mag}}", "{{name}} ({{year}}) M{{mag}}", "{{name}}（{{year}}） M{{mag}}"),
  selectedLine: r(
    "震级 {{mag}} · 深度 {{depth}}",
    "Magnitude {{mag}} · depth {{depth}}",
    "マグニチュード {{mag}} · 震源深さ {{depth}}",
  ),
  dataSourceLine: r("资料来源：{{source}}", "Source: {{source}}", "出典：{{source}}"),
  magnitudeLabel: r("震级 Mw", "Magnitude Mw", "マグニチュード Mw"),
  depthLabel: r("震源深度", "Focal depth", "震源深さ"),

  // ── 运行 ──
  runSimulation: r("运行推演", "Run simulation", "推演を実行"),
  running: r("正在推演…", "Running…", "推演中…"),
  errorNoEpicenter: r("请先选取震中位置", "Pick an epicenter first", "先に震央位置を選択してください"),
  errorInvalidParams: r(
    "参数不合法：请检查震级与震中坐标。",
    "Invalid parameters: check the magnitude and the epicenter coordinates.",
    "パラメータが不正です：マグニチュードと震央座標を確認してください。",
  ),
  errorServiceUnreachable: r(
    "推演服务暂不可达，请稍后重试。",
    "Simulation service is temporarily unreachable; please retry later.",
    "推演サービスに一時的に接続できません。後ほど再試行してください。",
  ),

  // ── 联动与导出 ──
  openEvacuation: r("以此灾害做疏散推演", "Run evacuation simulation for this hazard", "この災害で避難シミュレーションを実行"),
  openUtility: r(
    "以此灾害推演断电断水影响",
    "Simulate power/water outage impacts for this hazard",
    "この災害で停電・断水の影響を推演する",
  ),
  exportName: r("地震烈度推演", "Seismic Intensity Simulation", "地震烈度推演"),

  // ── 总体评估 ──
  overallAssessment: r("总体评估", "Overall assessment", "総合評価"),
  magDepthRow: r("震级 / 深度", "Magnitude / depth", "マグニチュード / 震源深さ"),
  epicenterIntensity: r("震中烈度", "Epicentral intensity", "震央の震度"),
  intensityValue: r("{{v}} 度", "intensity {{v}}", "震度{{v}}"),
  epicenterElevation: r("震中地面高程", "Ground elevation at epicenter", "震央の地盤標高"),
  exposedPopulation: r("暴露人口", "Exposed population", "暴露人口"),
  estimatedFatalities: r("估计死亡", "Estimated fatalities", "推定死亡者"),
  estimatedInjuries: r("估计受伤", "Estimated injuries", "推定負傷者"),
  peopleValue: r("{{n}} 人", "{{n}}", "{{n}}人"),

  // ── 等震圈 ──
  intensityRings: r("等震圈（由内向外）", "Isoseismal rings (inner to outer)", "等震線リング（内側から外側へ）"),
  ringLabel: r("{{level}} 度（{{label}}）", "Intensity {{level}} ({{label}})", "{{level}}度（{{label}}）"),
  ringAbsent: r("未出现", "Not present", "該当なし"),

  // ── 场地条件 ──
  siteConditions: r("场地条件", "Site conditions", "地盤条件"),

  // ── 烈度枚举（GB/T 17742 6~11 度，后端 INTENSITY_LABEL 的等义三语）──
  intensity6: r(
    "VI度 — 少数房屋轻微损坏，人有感觉，家具晃动",
    "VI — Slight damage to a few buildings; felt by people; furniture shakes",
    "VI度 — 少数の建物に軽微な損傷、人は揺れを感じ、家具が揺れる",
  ),
  intensity7: r(
    "VII度 — 房屋轻微破坏，部分墙体开裂",
    "VII — Light damage to buildings; some walls crack",
    "VII度 — 建物の軽微な破壊、一部の壁に亀裂",
  ),
  intensity8: r(
    "VIII度 — 房屋中等破坏，多数建筑不同程度受损",
    "VIII — Moderate damage to buildings; most structures damaged to varying degrees",
    "VIII度 — 建物の中程度の破壊、多くの建物が程度の差はあれ被害を受ける",
  ),
  intensity9: r(
    "IX度 — 房屋严重破坏，部分倒塌",
    "IX — Severe damage to buildings; some collapse",
    "IX度 — 建物の重大な破壊、一部が倒壊",
  ),
  intensity10: r("X度 — 大多数房屋倒塌", "X — Most buildings collapse", "X度 — ほとんどの建物が倒壊"),
  intensity11: r(
    "XI度 — 建筑普遍毁坏，地表大规模变形",
    "XI — Widespread destruction of buildings; large-scale ground deformation",
    "XI度 — 建物が広範に壊滅、地表が大規模に変形",
  ),

  // ── 空态说明 ──
  idleDisclaimer: r(
    "基于中国 GB/T 17742 地震烈度表与震级-烈度经验关系的量级估算，非官方地震速报，仅用于后果评估与防灾研究。",
    "An order-of-magnitude estimate based on China's GB/T 17742 seismic intensity scale and magnitude–intensity empirical relations. It is not an official earthquake bulletin; it serves consequence assessment and disaster-prevention research only.",
    "中国の GB/T 17742 地震烈度表とマグニチュード－震度の経験式に基づくオーダー推定です。公式の地震速報ではなく、被害評価と防災研究のための参考に限ります。",
  ),
};

/** 烈度等级：后端 INTENSITY_LEVELS（6~11）→ 目录键。未知档位回退后端原文。 */
export const INTENSITY_LEVEL_KEY: Record<number, string> = {
  6: "intensity6",
  7: "intensity7",
  8: "intensity8",
  9: "intensity9",
  10: "intensity10",
  11: "intensity11",
};

/** 历史地震参考库：后端 EARTHQUAKE_CATALOG 的 id → 三语名称（note/source 保留为数据）。 */
export const EARTHQUAKE_CATALOG_NAME: Record<string, Trio> = {
  "tangshan-1976": r("1976 唐山大地震", "1976 Tangshan earthquake", "1976 唐山大地震"),
  "wenchuan-2008": r("2008 汶川大地震", "2008 Wenchuan earthquake", "2008 汶川大地震"),
  "tohoku-2011": r("2011 东日本大地震", "2011 Tōhoku earthquake", "2011 東日本大震災"),
  "northridge-1994": r("1994 北岭地震", "1994 Northridge earthquake", "1994 ノースリッジ地震"),
  "haiti-2010": r("2010 海地地震", "2010 Haiti earthquake", "2010 ハイチ地震"),
  "gorkha-2015": r("2015 尼泊尔廓尔喀地震", "2015 Gorkha (Nepal) earthquake", "2015 ゴルカ地震"),
  "kobe-1995": r("1995 阪神（神户）大地震", "1995 Great Hanshin (Kobe) earthquake", "1995 阪神・淡路大震災"),
  "turkiye-syria-2023": r("2023 土耳其-叙利亚地震", "2023 Turkey–Syria earthquakes", "2023 トルコ・シリア地震"),
  "sumatra-2004": r(
    "2004 印度洋（苏门答腊）大地震",
    "2004 Indian Ocean (Sumatra) earthquake",
    "2004 インド洋（スマトラ）大地震",
  ),
};
