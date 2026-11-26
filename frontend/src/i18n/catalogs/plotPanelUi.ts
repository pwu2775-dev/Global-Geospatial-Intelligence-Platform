/**
 * 战术标绘面板（PlotPanel）三语目录：zh-CN 基准 + en + ja。
 * 模块顶层只定义数据，渲染期用 useCatalog(TABLE, "plotPanel") 取词。
 * 军标枚举（敌我标识 / 兵种 / 规模）按上游 id 建 id→译名映射，不按中文匹配；
 * plotSymbols.ts 的中文 label 保留为数据，仅在需要的地方用本目录的译名。
 * 用语遵循 docs/i18n-glossary.md：军标（战术标绘）→ Military symbology / 軍用シンボル。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

/** 面板本体文案 */
export const PLOT_PANEL_TEXT: Record<string, Trio> = {
  panelTitle: r("战术标绘", "Tactical Plot", "戦術標定"),
  closePanel: r("关闭标绘面板", "Close plot panel", "プロットパネルを閉じる"),

  toolOff: r("选择", "Select", "選択"),
  toolOffHint: r("点选要素；拖动军标/文字移动位置", "Click a feature to select it; drag symbols/text to move them", "フィーチャをクリックして選択。シンボルや文字をドラッグして移動"),
  toolSymbol: r("军标", "Symbol", "シンボル"),
  toolSymbolHint: r("单击地图放置所选军标", "Click the map to place the selected symbol", "地図をクリックして選択したシンボルを配置"),
  toolText: r("文字", "Text", "文字"),
  toolTextHint: r("单击地图放置文字标注", "Click the map to place a text label", "地図をクリックして文字ラベルを配置"),
  toolLine: r("路径", "Path", "経路"),
  toolLineHint: r("单击加点，双击或回车完成，退格撤销", "Click to add points; double-click or Enter to finish; Backspace to undo", "クリックで頂点を追加、ダブルクリックまたは Enter で完了、Backspace で取り消し"),
  toolPolygon: r("选区", "Polygon", "ポリゴン"),
  toolPolygonHint: r("单击加点（≥3），双击或回车完成", "Click to add vertices (3+); double-click or Enter to finish", "クリックで頂点を追加（3 点以上）、ダブルクリックまたは Enter で完了"),
  draftPoints: r("（已 {{n}} 点）", " ({{n}} points)", "（{{n}} 点）"),

  scaleLabel: r("规模", "Echelon", "規模"),
  symbolLabelAria: r("军标标签", "Symbol label", "シンボルラベル"),
  placeholderLabelSymbol: r("标签（如 1营）", "Label (e.g. 1st Bn)", "ラベル（例: 第1大隊）"),
  colorAria: r("颜色 {{color}}", "Color {{color}}", "色 {{color}}"),
  setAsAria: r("设为 {{color}}", "Set as {{color}}", "{{color}} に設定"),
  arrow: r("箭头", "Arrow", "矢印"),
  dashed: r("虚线", "Dashed", "破線"),
  placeholderLabelOptional: r("标签（可选）", "Label (optional)", "ラベル（任意）"),
  undoPoint: r("撤销一点", "Undo point", "頂点を1つ戻す"),
  clearDraft: r("清除草稿", "Clear draft", "下書きを消去"),

  editKind: r("编辑：{{kind}}", "Edit: {{kind}}", "編集：{{kind}}"),
  editLabelAria: r("编辑标签", "Edit label", "ラベルを編集"),
  placeholderLabel: r("标签", "Label", "ラベル"),
  noteAria: r("备注", "Note", "メモ"),
  placeholderNote: r("备注", "Note", "メモ"),
  fillColor: r("填充", "Fill", "塗り"),
  vertexHint: r("拖动白点移动顶点 · 拖动半透明点插入顶点 · 双击白点删除", "Drag white handles to move vertices · drag translucent handles to insert · double-click a white handle to delete", "白いハンドルをドラッグで頂点を移動 · 半透明ハンドルをドラッグで頂点を挿入 · 白いハンドルをダブルクリックで削除"),
  lengthLabel: r("长度", "Length", "長さ"),
  areaLabel: r("面积", "Area", "面積"),

  featuresHeading: r("要素（{{n}}）", "Features ({{n}})", "フィーチャ（{{n}}）"),
  emptyState: r("还没有标绘。选一个工具，在地图上点击开始。", "No plots yet. Pick a tool and click on the map to start.", "まだプロットがありません。ツールを選び、地図上をクリックして開始してください。"),
  noLabel: r("（无标签）", "(no label)", "（ラベルなし）"),
  show: r("显示", "Show", "表示"),
  hide: r("隐藏", "Hide", "非表示"),
  showShort: r("显", "Show", "表示"),
  hideShort: r("隐", "Hide", "非表示"),
  deleteAria: r("删除", "Delete", "削除"),
  deleteShort: r("删", "Del", "削除"),

  exportGeoJSON: r("导出 GeoJSON", "Export GeoJSON", "GeoJSON をエクスポート"),
  importBtn: r("导入", "Import", "インポート"),
  clearBtn: r("清空", "Clear all", "すべて消去"),
  confirmClear: r("清空全部 {{n}} 个标绘要素？", "Clear all {{n}} plot features?", "{{n}} 件のプロットフィーチャをすべて消去しますか？"),
  importedMsg: r("已导入 {{n}} 个要素", "Imported {{n}} feature(s)", "{{n}} 件のフィーチャを取り込みました"),
  importFailed: r("导入失败：{{reason}}", "Import failed: {{reason}}", "取り込みに失敗しました: {{reason}}"),
};

/** 要素种类（PlotItem.kind）id→译名 */
export const PLOT_KIND_TEXT: Record<string, Trio> = {
  symbol: r("军标", "Military symbol", "軍用シンボル"),
  line: r("路径", "Path", "経路"),
  polygon: r("选区", "Polygon", "ポリゴン"),
  text: r("文字", "Text", "文字"),
};

/** 敌我标识（Affiliation）id→译名 */
export const PLOT_AFFILIATION_TEXT: Record<string, Trio> = {
  friend: r("我方", "Friend", "友軍"),
  hostile: r("敌方", "Hostile", "敵軍"),
  neutral: r("中立", "Neutral", "中立"),
  unknown: r("未知", "Unknown", "不明"),
};

/** 兵种（UnitType）id→译名 */
export const PLOT_UNIT_TYPE_TEXT: Record<string, Trio> = {
  infantry: r("步兵", "Infantry", "歩兵"),
  mechinf: r("机械化", "Mechanized", "機械化歩兵"),
  armor: r("装甲", "Armor", "装甲"),
  artillery: r("炮兵", "Artillery", "砲兵"),
  aad: r("防空", "Air defense", "防空"),
  recon: r("侦察", "Reconnaissance", "偵察"),
  aviation: r("陆航", "Army aviation", "陸上航空"),
  engineer: r("工兵", "Engineer", "工兵"),
  signal: r("通信", "Signal", "通信"),
  supply: r("补给", "Supply", "補給"),
  medical: r("医疗", "Medical", "衛生"),
  hq: r("指挥所", "Command post", "指揮所"),
  fixedwing: r("固定翼", "Fixed-wing", "固定翼"),
  heli: r("直升机", "Helicopter", "ヘリコプター"),
  uav: r("无人机", "UAV", "UAV（無人機）"),
  warship: r("水面舰艇", "Surface vessel", "水上艦"),
  sub: r("潜艇", "Submarine", "潜水艦"),
};

/** 规模（Echelon）id→译名 */
export const PLOT_ECHELON_TEXT: Record<string, Trio> = {
  "00": r("不标", "None", "表記なし"),
  "15": r("连", "Company", "中隊"),
  "16": r("营", "Battalion", "大隊"),
  "17": r("团", "Regiment", "連隊"),
  "18": r("旅", "Brigade", "旅団"),
  "19": r("师", "Division", "師団"),
};
