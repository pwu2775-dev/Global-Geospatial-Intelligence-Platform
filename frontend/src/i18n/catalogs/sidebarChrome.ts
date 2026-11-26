/**
 * 侧栏与图层子标签上、主语言包以外的界面文案。
 * 轨道标签仍走 t("sidebar.tabs.*")，不在这里。
 */

import type { Trio } from "../catalog";

export const SIDEBAR_UI: Record<string, Trio> = {
  viewMode: { "zh-CN": "视图模式", en: "View", ja: "ビュー" },
  basemap: { "zh-CN": "底图", en: "Basemap", ja: "ベースマップ" },
  display: { "zh-CN": "显示", en: "Display", ja: "表示" },
  quickMode: { "zh-CN": "快捷模式", en: "Shortcuts", ja: "ショートカット" },
  scale: { "zh-CN": "比例尺", en: "Scale bar", ja: "スケールバー" },
  scaleHint: { "zh-CN": "右下角专业比例尺", en: "Professional scale bar at the lower right", ja: "右下のスケールバー" },
  maxZoom: { "zh-CN": "启用更大缩放等级", en: "Allow higher zoom", ja: "より高いズームを許可" },
  maxZoomHint: {
    "zh-CN": "超出瓦片真实分辨率后继续放大（清晰度会下降）",
    en: "Keep zooming past the tile's native resolution (it will look softer)",
    ja: "タイル本来の解像度を超えて拡大します（鮮明さは落ちます）",
  },
  geTitle: {
    "zh-CN": "一键切换：三维地球 + 卫星影像 + 三维地形 + 大气/星空/晨昏线",
    en: "One click: 3D globe + satellite imagery + 3D terrain + atmosphere, stars and the terminator",
    ja: "ワンクリック：3D 地球 + 衛星画像 + 3D 地形 + 大気・星空・明暗境界線",
  },
  geEnter: { "zh-CN": "谷歌地球模式", en: "Google Earth mode", ja: "Google Earth モード" },
  geExit: { "zh-CN": "退出谷歌地球模式", en: "Exit Google Earth mode", ja: "Google Earth モードを終了" },
  cesiumTitle: {
    "zh-CN": "切换到 Cesium 三维工作区（原型，仅底图与已接入图层）",
    en: "Switch to the Cesium 3D workspace (prototype: basemap and wired-in layers only)",
    ja: "Cesium の 3D ワークスペースへ切り替え（試作。ベースマップと接続済みレイヤーのみ）",
  },
  cesium: { "zh-CN": "三维 Cesium（原型）", en: "3D Cesium (prototype)", ja: "3D Cesium（試作）" },
  projMercator: { "zh-CN": "平面地图", en: "Flat map", ja: "平面地図" },
  projMercatorDesc: { "zh-CN": "墨卡托投影", en: "Mercator projection", ja: "メルカトル図法" },
  projGlobe: { "zh-CN": "三维地球", en: "3D globe", ja: "3D 地球" },
  projGlobeDesc: { "zh-CN": "球体 + 大气层", en: "Sphere + atmosphere", ja: "球体 + 大気" },
  resizeTitle: {
    "zh-CN": "拖动调整面板宽度，双击恢复默认宽度",
    en: "Drag to resize the panel. Double-click to restore the default width.",
    ja: "ドラッグでパネル幅を変更。ダブルクリックで既定の幅に戻します。",
  },
  macroLoading: { "zh-CN": "正在加载宏观工作台…", en: "Loading the macro workspace…", ja: "マクロ作業台を読み込んでいます…" },

  acOff: { "zh-CN": "航班图层未开启。", en: "The flight layer is off.", ja: "航空便レイヤーはオフです。" },
  acEnable: { "zh-CN": "启用航班图层", en: "Turn on the flight layer", ja: "航空便レイヤーをオンにする" },
  unknown: { "zh-CN": "未知", en: "Unknown", ja: "不明" },
  inView: { "zh-CN": "视野内航班", en: "In view", ja: "表示範囲の便" },
  avgAlt: { "zh-CN": "平均高度", en: "Mean altitude", ja: "平均高度" },
  maxAlt: { "zh-CN": "最高高度", en: "Max altitude", ja: "最高高度" },
  unitAircraft: { "zh-CN": "架", en: "ac", ja: "機" },
  unitMeter: { "zh-CN": "m", en: "m", ja: "m" },
  acTruncated: {
    "zh-CN": "当前视野密度过高，已达显示上限——实际约 {{matched}} 架，仅加载前 {{shown}} 架，非完整目标集合。",
    en: "The current view is too dense and hit the display cap — about {{matched}} aircraft, only the first {{shown}} are loaded, not the full set.",
    ja: "現在の表示範囲は密度が高すぎ、表示上限に達しました。実際は約 {{matched}} 機、読み込んだのは先頭 {{shown}} 機だけで、全目標ではありません。",
  },
  byCountry: { "zh-CN": "按注册国分布", en: "By state of registry", ja: "登録国別" },
  flightList: { "zh-CN": "航班列表 · 当前视野", en: "Flights · current view", ja: "便一覧 · 現在の表示範囲" },
  acFilter: { "zh-CN": "按呼号 / ICAO24 过滤…", en: "Filter by callsign / ICAO24…", ja: "コールサイン / ICAO24 で絞り込み…" },
  acNoMatch: {
    "zh-CN": "未找到匹配「{{q}}」的目标——可能已飞出当前视野，或已降落/信号丢失。清空筛选词可查看视野内全部目标。",
    en: "No match for 「{{q}}」. It may have left the view, landed, or lost its signal. Clear the filter to list every target in view.",
    ja: "「{{q}}」に一致する目標はありません。表示範囲の外に出たか、着陸したか、信号を失った可能性があります。絞り込みを消すと、表示範囲内の全目標を見られます。",
  },
  acEmpty: {
    "zh-CN": "当前视野内暂无航班数据。请移动/放大到有航班的区域。",
    en: "No flights in the current view. Pan or zoom to an area with traffic.",
    ja: "現在の表示範囲に便はありません。便のある地域へ移動または拡大してください。",
  },
  onGround: { "zh-CN": "地面", en: "On ground", ja: "地上" },
  acFoot: {
    "zh-CN": "数据为当前地图视野内实时 ADS-B（adsb.lol）。点击任一航班可飞至并查看详情。",
    en: "Live ADS-B in the current map view (adsb.lol). Click a flight to fly there and open details.",
    ja: "現在の地図表示範囲のリアルタイム ADS-B（adsb.lol）です。便をクリックするとそこへ飛び、詳細を開きます。",
  },
  more: { "zh-CN": "更多", en: "more", ja: "それ以上" },

  shipsOnline: { "zh-CN": "在线船舶", en: "Vessels online", ja: "オンラインの船舶" },
  unitShip: { "zh-CN": "艘", en: "ships", ja: "隻" },
  aisLink: { "zh-CN": "AIS 连接", en: "AIS link", ja: "AIS 接続" },
  aisOn: { "zh-CN": "● 在线", en: "● Online", ja: "● オンライン" },
  aisOff: { "zh-CN": "○ 离线", en: "○ Offline", ja: "○ オフライン" },
  shipsLoaded: {
    "zh-CN": "当前视野已加载 {{n}} 艘",
    en: "{{n}} vessels loaded in the current view",
    ja: "現在の表示範囲に {{n}} 隻を読み込み済み",
  },
  shipsTruncated: {
    "zh-CN": "当前视野密度过高，已达显示上限——实际约 {{matched}} 艘，仅加载前 {{shown}} 艘，非完整目标集合。",
    en: "The current view is too dense and hit the display cap — about {{matched}} vessels, only the first {{shown}} are loaded, not the full set.",
    ja: "現在の表示範囲は密度が高すぎ、表示上限に達しました。実際は約 {{matched}} 隻、読み込んだのは先頭 {{shown}} 隻だけで、全目標ではありません。",
  },
  byType: { "zh-CN": "按类型分布", en: "By type", ja: "種別" },
  shipsNeedLayer: {
    "zh-CN": "请启用船舶图层以获取数据。",
    en: "Turn on the vessel layer to load data.",
    ja: "データを得るには船舶レイヤーをオンにしてください。",
  },

  lvAria: { "zh-CN": "图层子视图", en: "Layer sub-views", ja: "レイヤーのサブビュー" },
  lvData: { "zh-CN": "数据图层", en: "Data layers", ja: "データレイヤー" },
  lvCountTitle: { "zh-CN": "已开启 / 全部", en: "On / all", ja: "オン / 全部" },
  lvBase: { "zh-CN": "底图与视图", en: "Basemap & view", ja: "ベースマップとビュー" },
  lvOverlayTitle: {
    "zh-CN": "叠加（自下而上）：{{names}}",
    en: "Overlays (bottom to top): {{names}}",
    ja: "重ね順（下から上）：{{names}}",
  },
  lvSummaryHint: {
    "zh-CN": "切换底图、投影与显示设置",
    en: "Switch basemap, projection and display settings",
    ja: "ベースマップ、図法、表示設定を切り替える",
  },
  lvGlobe: { "zh-CN": "三维地球", en: "3D globe", ja: "3D 地球" },
  lvFlat: { "zh-CN": "平面地图", en: "Flat map", ja: "平面地図" },
  lvGlobeN: { "zh-CN": "三维地球 · 叠加 {{n}} 层", en: "3D globe · {{n}} overlaid", ja: "3D 地球 · 重ね {{n}} 層" },
  lvFlatN: { "zh-CN": "平面地图 · 叠加 {{n}} 层", en: "Flat map · {{n}} overlaid", ja: "平面地図 · 重ね {{n}} 層" },
  lvOpen: { "zh-CN": "底图与视图 ›", en: "Basemap & view ›", ja: "ベースマップとビュー ›" },
};
