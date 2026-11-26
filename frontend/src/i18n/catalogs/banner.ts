/** 图层过多提示横幅。渲染期用 useCatalog 取文案。 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const BANNER: Record<string, Trio> = {
  terrainLoading: r("地景加载", "Loading terrain", "地形を読み込み中"),
  title: r("已同时开启 {{n}} 个图层", "{{n}} layers are on at once", "{{n}} 個のレイヤーを同時に表示中"),
  body: r(
    "图层过多可能在部分设备上造成严重卡顿或性能问题，建议按需开启图层。",
    "Too many layers can cause severe stutter or performance problems on some devices. Turn layers on only as needed.",
    "レイヤーが多すぎると、一部の端末で深刻な遅延や性能問題が起きます。必要なものだけオンにしてください。",
  ),
  trafficUnconfigured: r("TomTom 未配置，未显示交通事故/施工数据", "TomTom is not configured; traffic incidents and roadworks are not shown", "TomTom が未設定のため、交通事故・工事情報は表示されません"),
  signalsFailed: r("红绿灯位置查询失败，请稍后重试", "Traffic signal lookup failed; please try again later", "信号機の位置検索に失敗しました。しばらくしてから再試行してください"),
  tiles3dFailed: r("{{source}} 三维瓦片加载失败：{{msg}}", "{{source}} 3D tiles failed to load: {{msg}}", "{{source}} の 3D タイルを読み込めませんでした：{{msg}}"),
  dismiss: r("关闭提示", "Dismiss notice", "通知を閉じる"),
  close: r("关闭", "Close", "閉じる"),
};
