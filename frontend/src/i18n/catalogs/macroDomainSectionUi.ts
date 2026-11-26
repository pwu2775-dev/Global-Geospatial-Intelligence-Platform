import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const MACRO_DOMAIN_SECTION_TEXT: Record<string, Trio> = {
  global: r("全球", "Global", "全世界"),
  selectedRegion: r("所选地区", "Selected region", "選択地域"),
  indexUnavailable: r("指标目录暂不可用（目录请求失败），请刷新重试。", "Index not available (index request failed), please refresh and retry.", "インデックスが利用できません（インデックスリクエストが失敗しました）、リフレッシュして再度お試しください。"),
  indexLoading: r("指标目录加载中…", "Index loading…", "インデックスを読み込み中…"),
  requestFailed: r("请求失败", "Request failed", "リクエストが失敗しました"),
  loading: r("加载中…", "Loading…", "読み込み中…"),
  sourceUnavailable: r("源不可用", "Source unavailable", "ソースが利用できません"),
  missing: r("缺失", "Missing", "缺失"),
  colorBy: r("在地图上按{{v1}}给各国上色（专题地图，年份取其报告期）", "Color countries on map by {{v1}} (choropleth map, year taken from period)", "地図上で{{v1}}で国を色分け（ポリゴンマップ、年は期間から取得）"),
  alreadyColored: r("已在地图上色", "Already colored on map", "地図上で既に色付け済み"),
  message: r("专题地图：", "テーママップ：", "テーママップ："),
  messageFillColor: r("切填色", "Fill Color", "塗りつぶし"),
  messageClearColoring: r("清除上色", "Clear Coloring", "塗りつぶしを消去"),
  messageClickOnTheColorMapButton: r("点击任意指标卡的「上色地图」，在国家边界上按该指标着色；点击国家选中，Shift＋点击加入对比。", "Click on the 'Color Map' button of any indicator card to color the country borders according to the indicator; click on a country to select it, and Shift + click to add it for comparison.", "任意の指標カードの「地図を塗る」ボタンをクリックして、その指標に従って国境を色付けします；国を選択するにはクリックし、比較に追加するにはShiftキーを押しながらクリックしてください。"),
  messageClickToCloseThisLayer: r("点击关闭该图层", "Click to close this layer", "このレイヤーを閉じるにはクリック"),
  messageClickToOpenThisLayer: r("点击开启该图层", "Click to open this layer", "このレイヤーを開くにはクリック"),
};
