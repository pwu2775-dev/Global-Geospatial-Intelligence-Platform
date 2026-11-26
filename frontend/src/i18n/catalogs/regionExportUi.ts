/**
 * 区域数据导出（RegionExportTool.tsx）三语目录。
 * Trio：r(zh-CN, en, ja)；渲染期用 useCatalog(REGION_EXPORT_TEXT, "regionExport")，
 * 模块顶层绝不调用任何翻译函数（语言切换后不会更新）。
 *
 * 高程/路网/行政区划三类的标题、说明、按钮与状态都在这里；数字、面积、跨度、
 * 文件大小随语言走 Intl（见组件里的 formatNumber / formatDecimal）。
 * 数据源名（Open-Meteo / OpenStreetMap / Overpass / SRTM / ESRI）与格式名
 * （ASCII Grid / GeoJSON / KML）保留原名不译。
 * 用语遵循 docs/i18n-glossary.md：行政区划 → Administrative boundaries / 行政界，
 * 路网 → Road network / 道路網，高程 → Elevation / 標高，跨度 → Span / スパン。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const REGION_EXPORT_TEXT: Record<string, Trio> = {
  panelTitle: r("区域数据导出", "Region Data Export", "地域データの書き出し"),
  close: r("关闭", "Close", "閉じる"),
  closePanelAria: r("关闭区域数据导出面板", "Close region export panel", "地域データ書き出しパネルを閉じる"),

  // 选区形状
  shapeRect: r("矩形", "Rectangle", "矩形"),
  shapePolygon: r("多边形", "Polygon", "ポリゴン"),

  // 框选手势提示（以 key 记在 state 里，渲染期再取词）
  hintRect: r("在地图上按住并拖动框出矩形区域", "Press and drag on the map to draw a rectangle", "地図上で押したままドラッグして矩形を描きます"),
  hintPolygon: r("单击添加顶点，双击完成（至少 3 个点）", "Click to add vertices; double-click to finish (3+ points)", "クリックで頂点を追加、ダブルクリックで完了（3 点以上）"),
  hintNeedThree: r("至少需要 3 个顶点，请继续单击添加", "At least 3 vertices are needed — keep clicking to add", "頂点は 3 つ以上必要です。クリックを続けて追加してください"),

  // 选区读数
  areaLabel: r("面积", "Area", "面積"),
  spanLabel: r("跨度", "Span", "スパン"),
  reselect: r("重新框选", "Reselect", "選択し直す"),
  spanTooWide: r(
    "选区跨度超过 {{max}}°，超出后端接口上限，请缩小选区后再导出。",
    "The selection spans more than {{max}}°, beyond the backend limit — narrow it before exporting.",
    "選択範囲のスパンが {{max}}° を超え、バックエンドの上限を超えています。範囲を狭めてから書き出してください。",
  ),

  // 高程数据
  elevTitle: r("高程数据", "Elevation Data", "標高データ"),
  elevNote: r(
    "Open-Meteo（SRTM 基础，约 90m 分辨率）· ESRI ASCII Grid (.asc)",
    "Open-Meteo (SRTM-based, ≈90 m resolution) · ESRI ASCII Grid (.asc)",
    "Open-Meteo（SRTM ベース、約 90 m 解像度）· ESRI ASCII Grid (.asc)",
  ),
  runElevation: r("导出高程数据", "Export elevation data", "標高データを書き出す"),
  featureGridPoints: r("{{n}} 个网格点", "{{n}} grid points", "{{n}} 個のグリッド点"),
  runningElevation: r("正在获取高程数据…", "Fetching elevation data…", "標高データを取得しています…"),

  // 路网
  roadsTitle: r("路网", "Road Network", "道路網"),
  roadsNote: r(
    "OpenStreetMap（Overpass）· 全部带 highway 标签的道路",
    "OpenStreetMap (Overpass) · every way tagged highway",
    "OpenStreetMap（Overpass）· highway タグを持つすべてのウェイ",
  ),
  runRoads: r("导出路网数据", "Export road network", "道路網を書き出す"),
  featureRoads: r("{{n}} 条道路要素", "{{n}} road features", "{{n}} 本の道路フィーチャ"),

  // 行政区划
  adminTitle: r("行政区划", "Administrative Boundaries", "行政界"),
  adminNote: r(
    "OpenStreetMap（Overpass）· 各级行政边界关系；导出为线段集合而非闭合面，如需拓扑完整的面状边界请在 GIS 软件中按 relation 重新装配",
    "OpenStreetMap (Overpass) · boundary relations at every level; exported as a line collection rather than closed polygons, so reassemble by relation in a GIS tool if you need topology-complete areas",
    "OpenStreetMap（Overpass）· 各階層の行政境界リレーション。閉じた面ではなく線分の集合として書き出すため、トポロジ的に完全な面が必要な場合は GIS ソフトでリレーション単位に再構築してください",
  ),
  runAdmin: r("导出行政区划", "Export administrative boundaries", "行政界を書き出す"),
  featureBoundary: r("{{n}} 段边界", "{{n}} boundary segments", "{{n}} 本の境界"),

  // 任务状态
  runningOverpass: r("正在查询 Overpass…", "Querying Overpass…", "Overpass に問い合わせています…"),
  downloadFile: r("下载 {{label}}（{{size}}）", "Download {{label}} ({{size}})", "{{label}} をダウンロード（{{size}}）"),
  reset: r("重置", "Reset", "リセット"),

  // 高程网格档位（目标长边点数）
  presetLow: r("低（快，约10秒）", "Low (fast, ~10 s)", "低（高速、約10秒）"),
  presetMid: r("中（约30秒）", "Medium (~30 s)", "中（約30秒）"),
  presetHigh: r("高（慢，约80秒）", "High (slow, ~80 s)", "高（低速、約80秒）"),

  // 多边形口径说明
  polygonNote: r(
    "多边形圈选：高程数据按形状裁切（形状外为 NODATA）；路网/行政区划受 Overpass 查询限制，仍按选区外接矩形获取，暂不按形状裁切矢量要素。",
    "Polygon selection: elevation data is clipped to the shape (NODATA outside it); roads and administrative boundaries are limited by the Overpass query and are still fetched over the bounding rectangle, so vector features are not clipped to the shape yet.",
    "ポリゴン選択：標高データは形状で切り抜きます（形状の外側は NODATA）。道路網と行政界は Overpass の問い合わせ制約により外接矩形で取得するため、ベクタフィーチャは形状で切り抜いていません。",
  ),

  // 导出文件里的文档名（KML <name>）
  kmlDocRoads: r("GGIP 路网导出", "GGIP road network export", "GGIP 道路網の書き出し"),
  kmlDocAdmin: r("GGIP 行政区划导出", "GGIP administrative boundary export", "GGIP 行政界の書き出し"),
};
