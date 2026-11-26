/** 状态子页、完整拓扑、按区域下载、短波、坐标复制。渲染期查表。 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const STATUS_TABS: Record<string, Trio> = {
  list: r("信源列表", "Sources", "ソース一覧"),
  topology: r("状态拓扑", "Topology", "状態トポロジ"),
  perf: r("性能", "Performance", "性能"),
};

export const TOPOLOGY_UI: Record<string, Trio> = {
  title: r("完整拓扑 — 信源 → 具体消费方", "Full topology — sources → consumers", "完全なトポロジ — ソース → 利用先"),
  close: r("关闭 ✕", "Close ✕", "閉じる ✕"),
  help: r(
    "左：每个外部信源（圆点按实时状态着色）；右：已核实的具体图层/底图/面板/工具。悬停或聚焦任一节点，高亮它的信源/消费方和连线；移开恢复全部连线。圆点始终保留服务状态颜色。",
    "Left: each external source (dot colored by live status). Right: the layers, basemaps, panels and tools that use it. Hover or focus a node to highlight its links; move away to restore them. Dots keep the service status color.",
    "左：外部ソース（点の色は現在の状態）。右：それを使うレイヤー、ベースマップ、パネル、ツール。ノードに合わせると接続を強調し、外すと戻ります。点の色はサービスの状態のままです。",
  ),
  consumers: r("消费方：{{list}}", "Consumers: {{list}}", "利用先：{{list}}"),
  none: r("暂无登记", "None registered", "登録なし"),
  sources: r("信源：{{list}}", "Sources: {{list}}", "ソース：{{list}}"),
  kind_layer: r("图层", "Layer", "レイヤー"),
  kind_basemap: r("底图", "Basemap", "ベースマップ"),
  kind_panel: r("面板", "Panel", "パネル"),
  kind_tool: r("工具", "Tool", "ツール"),
};

export const REGION_UI: Record<string, Trio> = {
  title: r("按区域下载", "Download by area", "区域でダウンロード"),
  placeholder: r("搜索地名（如：深圳市）", "Search a place (e.g. Shenzhen)", "地名を検索（例：深圳）"),
  searchAria: r("搜索地名", "Search places", "地名を検索"),
  searching: r("搜索中…", "Searching…", "検索中…"),
  search: r("搜索", "Search", "検索"),
  drawAria: r("在地图上框选区域", "Draw an area on the map", "地図上で範囲を描く"),
  draw: r("在地图上框选", "Draw on map", "地図上で範囲指定"),
  clearAria: r("清除选区", "Clear the area", "範囲をクリア"),
  clear: r("清除选区", "Clear area", "範囲をクリア"),
  current: r("当前选区：{{place}}{{bbox}}", "Current area: {{place}}{{bbox}}", "現在の範囲：{{place}}{{bbox}}"),
  polygon: r("（多边形，高程按形状裁切）", "(polygon; elevation is clipped to the shape)", "（ポリゴン。標高はこの形で切り抜きます）"),
  span: r("跨度 {{n}}°", "Span {{n}}°", "幅 {{n}}°"),
  empty: r(
    "尚未选择区域：搜索地名，或点「在地图上框选」后在地图上拖出矩形（侧栏可折叠）",
    "No area yet. Search a place, or choose Draw on map and drag a rectangle (the sidebar can be collapsed).",
    "まだ範囲がありません。地名を検索するか、「地図上で範囲指定」で矩形をドラッグしてください（サイドバーは折りたためます）。",
  ),
  roadsPrefix: r("路网：{{note}}", "Roads: {{note}}", "道路：{{note}}"),
  tooBig: r(
    "选区跨度 {{span}}° 超过 {{max}}° 上限（Overpass 与高程接口的共同限制），请缩小范围后重试。",
    "The area spans {{span}}°, over the {{max}}° limit shared by Overpass and the elevation API. Shrink it and try again.",
    "範囲の幅 {{span}}° が上限 {{max}}°（Overpass と標高 API の共通制限）を超えています。狭めてやり直してください。",
  ),
  admin: r("行政区划边界", "Administrative boundaries", "行政界"),
  adminHint: r("Overpass · GeoJSON", "Overpass · GeoJSON", "Overpass · GeoJSON"),
  adminTdt: r("行政区划边界（天地图）", "Administrative boundaries (Tianditu)", "行政界（天地図）"),
  adminTdtHint: r("仅中国境内 · 官方口径 · GeoJSON", "China only · official lines · GeoJSON", "中国国内のみ · 公式 · GeoJSON"),
  roads: r("路网", "Roads", "道路網"),
  roadsHint: r("Overpass · GeoJSON", "Overpass · GeoJSON", "Overpass · GeoJSON"),
  elevation: r("高程网格", "Elevation grid", "標高グリッド"),
  elevationHint: r("Open-Meteo · ASCII Grid", "Open-Meteo · ASCII Grid", "Open-Meteo · ASCII Grid"),
  submitAria: r("按选区下载到本地", "Download this area locally", "この範囲をローカルに保存"),
  submitting: r("已提交，正在取数…", "Submitted, fetching…", "送信済み。取得しています…"),
  submit: r("下载所选 {{n}} 类到本地", "Download {{n}} selected types locally", "選んだ {{n}} 種類をローカルに保存"),
  footnote: r(
    "取数在服务端进行，逐类各自一份；完成后出现在下方「区域数据」里，可检查更新、重新生成或删除。",
    "Fetching runs on the server, one dataset per type. Finished sets appear under Regional data, where you can check for updates, regenerate, or delete them.",
    "取得はサーバーで種類ごとに行われます。完了すると下の「区域データ」に出ます。更新確認、再生成、削除ができます。",
  ),
};

export const ROAD_TIERS: Record<string, Trio> = {
  all: r("全部道路", "all roads", "すべての道路"),
  motor: r("机动车道路（不含步行道/小径/服务路）", "roads for motor vehicles (no footways, paths, or service roads)", "自動車道路（歩道・小径・サービス路を除く）"),
  trunk: r("主干道路（高速/快速路/主次干道及匝道）", "major roads (motorways, trunks, primary and secondary roads, and ramps)", "幹線道路（高速・主要道・ランプ）"),
};

export const ROAD_NOTES: Record<string, Trio> = {
  small: r("选区 {{span}}°，将下载{{label}}。", "Area {{span}}° will download {{label}}.", "範囲 {{span}}° では{{label}}を取得します。"),
  large: r(
    "选区 {{span}}° 较大，将只下载{{label}}；缩小到 {{limit}}° 以内可取全部道路。",
    "Area {{span}}° is large, so only {{label}} are downloaded. Shrink to within {{limit}}° to get all roads.",
    "範囲 {{span}}° は広いため{{label}}だけ取得します。{{limit}}° 以内に狭めるとすべての道路を取れます。",
  ),
};

export const HF_UI: Record<string, Trio> = {
  freq: r("调谐频率", "Tune frequency", "同調周波数"),
  presets: r("常用频率速查…", "Common frequencies…", "よく使う周波数…"),
  receivers: r("接收站", "Receivers", "受信局"),
  filter: r("按地点/名称筛选，如 Japan、Berlin…", "Filter by place or name, e.g. Japan, Berlin…", "場所や名称で絞り込み（例：Japan、Berlin）"),
  available: r("仅显示有空位的接收站", "Only receivers with a free slot", "空きのある受信局だけ表示"),
  loading: r("加载中…", "Loading…", "読み込み中…"),
  empty: r("没有匹配的接收站。", "No matching receivers.", "一致する受信局がありません。"),
  openTitle: r("在新标签页打开 {{name}} 并调谐到 {{freq}} kHz {{mode}}", "Open {{name}} in a new tab, tuned to {{freq}} kHz {{mode}}", "新しいタブで {{name}} を開き、{{freq}} kHz {{mode}} に同調"),
  snr: r("信噪比 {{n}}dB", "SNR {{n}} dB", "SN比 {{n}} dB"),
  outOfBand: r("不覆盖 {{freq}}kHz", "Does not cover {{freq}} kHz", "{{freq}} kHz は範囲外"),
  footnote: r(
    "KiwiSDR 音频由各接收站自身的客户端（WebSocket）传输，无法接入本平台内置播放器，因此点击将在新标签页打开该站并自动调谐到所选频率。数字为当前在线人数／总容量。",
    "KiwiSDR audio is carried by each station's own WebSocket client, so it cannot play in this app. A click opens that station in a new tab, tuned to the chosen frequency. The numbers are listeners online / capacity.",
    "KiwiSDR の音声は各局自身の WebSocket クライアントで届くため、このアプリのプレーヤーでは再生できません。クリックすると新しいタブでその局を開き、選んだ周波数に同調します。数字は現在の接続数／定員です。",
  ),
};

export const COORD_UI: Record<string, Trio> = {
  dd: r("十进制度", "Decimal degrees", "十進度"),
  dms: r("度分秒", "DMS", "度分秒"),
  mgrs: r("MGRS", "MGRS", "MGRS"),
  utm: r("UTM", "UTM", "UTM"),
  polar: r("—（极区不支持）", "— (not supported in polar regions)", "—（極域では非対応）"),
  copy: r("复制", "Copy", "コピー"),
  copied: r("已复制", "Copied", "コピーしました"),
  copyAria: r("复制{{label}}坐标", "Copy {{label}} coordinates", "{{label}}座標をコピー"),
};
