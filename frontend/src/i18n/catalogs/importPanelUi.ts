/**
 * 导入图层面板（ImportPanel）三语目录：zh-CN 基准 + en + ja。
 * 模块顶层只定义数据，渲染期用 useCatalog(TABLE, "importPanel") 取词。
 *
 * 几何类型（GEOM_TEXT）按 GeoJSON 的 geometry.type 枚举做 id→译名映射，
 * 不按中文匹配；parseImportGeoJSON 目前只产出 Point/LineString/Polygon，
 * Multi* 与 GeometryCollection 也一并登记，避免将来解析器扩展后回退英文 id。
 * 要素数、颜色等读数走 Intl（formatNumber），中文用「要素」、日文用「フィーチャ」。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const IMPORT_PANEL_TEXT: Record<string, Trio> = {
  panelTitle: r("导入图层", "Imported layers", "レイヤーの読み込み"),
  closePanel: r("关闭导入面板", "Close import panel", "読み込みパネルを閉じる"),
  importFileBtn: r("导入 GeoJSON / 路网", "Import GeoJSON / road network", "GeoJSON / 道路網を読み込む"),

  formatHint: r(
    "支持 GeoJSON（点/多点/线/多线/面/多面/几何集合）。数据仅存本机浏览器。",
    "Supports GeoJSON (point / multi-point / line / multi-line / polygon / multi-polygon / geometry collection). Data is stored in this browser only.",
    "GeoJSON（ポイント／マルチポイント／ライン／マルチライン／ポリゴン／マルチポリゴン／ジオメトリコレクション）に対応。データはこのブラウザー内にのみ保存されます。",
  ),
  emptyState: r(
    "还没有导入的图层。点击上方按钮选择 .geojson 文件。",
    "No imported layers yet. Use the button above to pick a .geojson file.",
    "読み込み済みのレイヤーはまだありません。上のボタンから .geojson ファイルを選択してください。",
  ),

  defaultLayerName: r("导入图层", "Imported layer", "読み込みレイヤー"),
  importedMsg: r("已导入「{{name}}」：{{count}} 个要素", "Imported “{{name}}”: {{count}} features", "「{{name}}」を読み込みました：{{count}} フィーチャ"),
  importFailed: r("导入失败：{{reason}}", "Import failed: {{reason}}", "読み込みに失敗しました：{{reason}}"),
  noGeometry: r(
    "导入的文件里没有可落图的有效几何（或坐标非法）",
    "The file has no valid geometry to draw (or the coordinates are invalid)",
    "読み込んだファイルに描画できる有効なジオメトリがありません（座標が不正な可能性があります）",
  ),

  layerMeta: r("{{count}} 要素 · {{types}}", "{{count}} features · {{types}}", "{{count}} フィーチャ · {{types}}"),
  toggleHide: r("隐藏", "Hide", "非表示"),
  toggleShow: r("显示", "Show", "表示"),
  flyTo: r("定位", "Zoom to", "表示"),
  flyToTitle: r("定位到该图层范围", "Zoom to this layer's extent", "このレイヤーの範囲を表示"),
  deleteBtn: r("删除", "Delete", "削除"),
  deleteTitle: r("删除该图层", "Delete this layer", "このレイヤーを削除"),

  settingsHeading: r("设置：{{name}}", "Settings: {{name}}", "設定：{{name}}"),
  nameLabel: r("名称", "Name", "名称"),
  colorAria: r("颜色 {{color}}", "Color {{color}}", "色 {{color}}"),
  styledBy: r("按字段着色", "Color by field", "フィールドで色分け"),
  styledByUniform: r("统一颜色", "Uniform color", "単一色"),
  lineWidth: r("线宽", "Line width", "線幅"),
  fill: r("填充", "Fill", "塗り"),
  pointRadius: r("点半径", "Point radius", "ポイント半径"),
  labelField: r("文字标注字段", "Label field", "ラベル表示フィールド"),
  labelFieldNone: r("不标注", "No labels", "ラベルなし"),
  attrHint: r(
    "点选地图上的要素可查看其属性字段。",
    "Click a feature on the map to inspect its attributes.",
    "地図上のフィーチャをクリックすると属性を確認できます。",
  ),

  quotaWarn: r(
    "提示：某些图层过大超出了本机存储配额，刷新后可能丢失（本会话内仍可用）。",
    "Note: some layers exceed this browser's storage quota and may be lost after a reload (they keep working for this session).",
    "注意：一部のレイヤーはこのブラウザーの保存容量を超えており、再読み込み後に失われる可能性があります（このセッション中は利用できます）。",
  ),
};

/** GeoJSON geometry.type → 译名。 */
export const IMPORT_GEOM_TEXT: Record<string, Trio> = {
  Point: r("点", "Point", "ポイント"),
  MultiPoint: r("多点", "Multi-point", "マルチポイント"),
  LineString: r("线", "Line", "ライン"),
  MultiLineString: r("多线", "Multi-line", "マルチライン"),
  Polygon: r("面", "Polygon", "ポリゴン"),
  MultiPolygon: r("多面", "Multi-polygon", "マルチポリゴン"),
  GeometryCollection: r("几何集合", "Geometry collection", "ジオメトリコレクション"),
};
