/**
 * 空间查询（可见要素统计，SpatialQuery.tsx）三语目录。
 * Trio：r(zh-CN, en, ja)；渲染期用 useCatalog(SPATIAL_QUERY_TEXT, "spatialQuery")。
 * 模块顶层绝不调用翻译函数。
 *
 * 图层标签（COUNT_LAYERS 的中文标签）是 id→译名映射：图层 id 稳定，
 * 界面文案用 SPATIAL_QUERY_SOURCE_TEXT 按 id 查，不是按中文字符串匹配。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

// ── 可统计图层：layerId → 三语标签 ────────────────────────────────────────────

export const SPATIAL_QUERY_SOURCE_TEXT: Record<string, Trio> = {
  "ggip-aircraft-layer": r("民航航班", "Civil flights", "民間航空機"),
  "ggip-mil-ac-layer": r("军用航空器", "Military aircraft", "軍用航空機"),
  "ggip-ships-layer": r("船舶(航行)", "Vessels (underway)", "船舶（航行中）"),
  "ggip-ships-layer-stopped": r("船舶(锚泊)", "Vessels (anchored)", "船舶（停泊中）"),
  "ggip-sats-layer": r("在轨航天器", "Orbital spacecraft", "軌道上の宇宙機"),
  "ggip-quakes-layer": r("地震", "Earthquakes", "地震"),
  "osint-volcanoes-flyr": r("火山", "Volcanoes", "火山"),
  "osint-cyber-flyr": r("僵尸网络 C2", "Botnet C2", "ボットネット C2"),
  "osint-outages-flyr": r("互联网中断", "Internet outages", "インターネット遮断"),
  "osint-gdelt-flyr": r("新闻热点", "News hotspots", "ニュース注目事項"),
  "ggip-acled-layer": r("冲突事件", "Conflict events", "紛争イベント"),
  "ggip-reliefweb-layer": r("人道事件", "Humanitarian events", "人道イベント"),
  "ggip-who-layer": r("疫情事件", "Epidemic events", "感染症イベント"),
  "strategic-datacenters-flyr": r("数据中心", "Data centers", "データセンター"),
  "strategic-nuclear-flyr": r("核电站", "Nuclear power plants", "原子力発電所"),
  "mil-bases-flyr": r("军事基地", "Military bases", "軍事基地"),
  "mil-nuclear-flyr": r("军事核设施", "Military nuclear facilities", "軍事核施設"),
  "space-launch-flyr": r("航天发射场", "Launch sites", "発射場"),
  "oim-sub-pt": r("变电站", "Substations", "変電所"),
  "oim-plant-pt": r("电厂", "Power plants", "発電所"),
  "oim-tel-dc": r("通信数据中心", "Telecom data centers", "通信データセンター"),
  "oim-water-pt": r("供水设施", "Water facilities", "水道施設"),
  "oim-petro-well": r("油气井", "Oil & gas wells", "油ガス井"),
  "ggip-op-pt": r("OSM 查询点", "OSM query points", "OSM 検索ポイント"),
  "ggip-op-fill": r("OSM 查询面", "OSM query polygons", "OSM 検索ポリゴン"),
};

// ── 面板 UI ──────────────────────────────────────────────────────────────────

export const SPATIAL_QUERY_TEXT: Record<string, Trio> = {
  // 标题与模式后缀
  title: r("可见要素统计", "Visible-feature statistics", "可視フィーチャ統計"),
  modeRect: r("· 矩形", "· Rectangle", "· 矩形"),
  modeRadius: r("· 半径", "· Radius", "· 半径"),
  modePolygon: r("· 多边形", "· Polygon", "・ポリゴン"),
  clear: r("清除", "Clear", "クリア"),

  // 操作提示
  hintRect: r("在地图上按住并拖动框出矩形区域", "Press and drag on the map to draw a rectangle", "地図上で押してドラッグし、矩形を描いてください"),
  hintRadius: r("在地图上按住圆心并拖出半径", "Press the center on the map and drag out the radius", "地図上で中心を押して半径をドラッグしてください"),
  hintPolygon: r("单击添加顶点，双击完成（≥3）", "Click to add vertices, double-click to finish (≥3)", "クリックで頂点を追加し、ダブルクリックで確定（3 点以上）"),
  hintTooSmallDrag: r("拖动幅度太小,请重新按住并拖出选区", "The drag was too small. Press and drag again to draw the area.", "ドラッグ幅が小さすぎます。もう一度押してドラッグしてください"),
  hintTooFewVertices: r("至少需要 3 个顶点", "At least 3 vertices are required", "頂点は 3 つ以上必要です"),

  // 汇总行
  total: r("合计", "Total", "合計"),
  area: r("面积", "Area", "面積"),
  density: r("密度", "Density", "密度"),
  perTenThousandKm2: r("/万km²", "/10,000 km²", "/万km²"),
  perimeter: r("周长", "Perimeter", "周囲長"),
  statZoom: r("统计缩放", "Stats at zoom", "統計ズーム"),

  // 分类计数
  noCountableEntities: r("区内无可统计实体(请先开启相关图层)", "No countable features in the area (enable the relevant layers first)", "範囲内に集計可能なフィーチャがありません（先に関連レイヤーを有効にしてください）"),
  emptyTypeName: r("未知", "Unknown", "不明"),

  // 航空段
  flights: r("航班", "Flights", "航空便"),
  avgAltitude: r("平均高度", "Avg altitude", "平均高度"),
  maxLabel: r("最高", "Max", "最高"),
  avgGroundSpeed: r("平均地速", "Avg ground speed", "平均対地速度"),

  // 船舶构成
  shipComposition: r("船舶构成", "Vessel composition", "船舶構成"),

  // 区域画像
  regionProfile: r("区域画像", "Region profile", "地域プロファイル"),
  typeCount: r("类型", "Types", "タイプ"),
  effectiveDiversity: r("有效多样性", "Effective diversity", "実効多様性"),
  dominant: r("主导", "Dominant", "支配的"),
  centroidSpread: r("重心离散", "Spread from centroid", "重心からのばらつき"),
  meanDistance: r("平均", "mean", "平均"),
  farthest: r("最远", "farthest", "最遠"),
  quadrantsTitle: r("象限（以选区中心）", "Quadrants (from selection center)", "象限（選択範囲中心基準）"),
  quadrantNW: r("西北", "NW", "北西"),
  quadrantNE: r("东北", "NE", "北東"),
  quadrantSW: r("西南", "SW", "南西"),
  quadrantSE: r("东南", "SE", "南東"),

  // 跨源邻近
  crossSourceProximity: r("跨源邻近", "Cross-source proximity", "ソース間近接"),
  pairsWithinKm: r("{{km}}km 内 {{n}} 对", "{{n}} pairs within {{km}} km", "{{km}}km 以内に {{n}} 組"),
  closest: r("最近", "Closest", "最近接"),
  onlyClosestPairs: r("（仅列出最近 {{n}} 对）", "(only the closest {{n}} pairs shown)", "（最近接 {{n}} 組のみ表示）"),
  proximityDisclaimer: r("邻近仅表示空间距离关系，不代表事件因果、归因或风险结论。", "Proximity only indicates spatial distance. It implies no causation, attribution, or risk conclusion.", "近接は空間的な距離関係を示すだけで、因果・帰属・リスクの結論を意味しません。"),

  // 热力与口径说明
  heatBasis: r("密度热力基于 {{n}} 个航空/船舶目标", "Density heatmap is based on {{n}} aviation/maritime targets", "密度ヒートマップは {{n}} 個の航空・海上目標に基づく"),
  scopeLine1: r("统计口径：仅计入当前缩放级别（Z{{zoom}}）下已加载并实际渲染的要素；", "Scope: only features loaded and actually rendered at the current zoom (Z{{zoom}}) are counted;", "集計対象：現在のズームレベル（Z{{zoom}}）で読み込み済みかつ描画されたフィーチャのみ。"),
  scopeLine2: r("放大、缩小或平移地图会改变统计结果；", "Zooming or panning changes the result;", "ズームやパンで結果は変わります。"),
  scopeLine3: r("该结果不等于所选区域的完整数据集。", "This is not the full dataset of the selected region.", "この結果は選択範囲の全データセットではありません。"),
};
