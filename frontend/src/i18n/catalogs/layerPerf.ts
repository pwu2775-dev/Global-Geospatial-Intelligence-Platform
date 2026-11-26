/**
 * 图层负载弹窗与「状态 → 性能」页的界面文案。图层名走 localizedLayerName，分组名走 groupLabel。
 */

import type { Trio } from "../catalog";

export const LAYER_PERF_UI: Record<string, Trio> = {
  layers: { "zh-CN": "图层", en: "Layers", ja: "レイヤー" },
  frame: { "zh-CN": "整帧绘制", en: "Frame draw", ja: "フレーム描画" },
  cap: { "zh-CN": "帧率上限", en: "Frame cap", ja: "フレーム上限" },
  capHint: {
    "zh-CN": "按绘制耗时估算",
    en: "Estimated from draw time",
    ja: "描画時間からの推定",
  },
  other: { "zh-CN": "底图与其他", en: "Basemap and other", ja: "ベースマップとその他" },
  otherHint: {
    "zh-CN": "地形/底图/合成",
    en: "Terrain / basemap / composite",
    ja: "地形 / ベースマップ / 合成",
  },
  frameShare: { "zh-CN": "占整帧 {{n}}%", en: "{{n}}% of the frame", ja: "フレームの {{n}}%" },
  unsupported: {
    "zh-CN": "当前视图没有二维地图引擎（或引擎未就绪），无法采集绘制耗时；图层数量与类型仍然准确。",
    en: "This view has no 2D map engine (or it is not ready), so draw time cannot be sampled. Layer counts and types are still accurate.",
    ja: "このビューには 2D 地図エンジンがない（または未準備）ため、描画時間は取れません。レイヤー数と種類は正確です。",
  },
  sampling: { "zh-CN": "正在采样绘制耗时…", en: "Sampling draw time…", ja: "描画時間を計測中…" },
  enabled: { "zh-CN": "已开启 {{n}} 个图层", en: "{{n}} layers on", ja: "{{n}} 件のレイヤーが有効" },
  sortCost: { "zh-CN": "按耗时", en: "By cost", ja: "時間順" },
  sortGroup: { "zh-CN": "按类型", en: "By type", ja: "種類順" },
  none: { "zh-CN": "没有开启任何图层。", en: "No layers are on.", ja: "有効なレイヤーはありません。" },
  footnote: {
    "zh-CN": "耗时 = 主线程提交绘制命令的 CPU 时间（不含 GPU 实际执行），取最近 60 帧均值；P95 为其中较慢的 5% 帧，可视为该图层的延迟峰值。 粒子图层（风场/海流/海浪）为每次画布回调耗时；「—」表示该图层没有独立绘制（如纯 DOM/数据层）或尚无样本。",
    en: "Cost is main-thread CPU time spent submitting draw commands (not GPU execution), averaged over the last 60 frames. P95 is the slower 5% of those frames — a delay peak for that layer. Particle layers (wind field / ocean current / waves) time each canvas callback. An em dash means the layer has no draw of its own (DOM or data only) or has no samples yet.",
    ja: "時間は描画コマンドを送るメインスレッドの CPU 時間（GPU 実行は含まない）で、直近 60 フレームの平均です。P95 はそのうち遅い 5% で、そのレイヤーの遅延の山とみなせます。粒子レイヤー（風場 / 海流 / 波浪）はキャンバスコールバックごとの時間です。「—」は独立した描画がない（DOM やデータのみ）か、まだサンプルがないことを示します。",
  },
  aria: { "zh-CN": "图层负载", en: "Layer load", ja: "レイヤー負荷" },
  layerWord: { "zh-CN": "图层", en: "Layers", ja: "レイヤー" },
  tooltipTitle: { "zh-CN": "图层负载 · 实时", en: "Layer load · live", ja: "レイヤー負荷 · リアルタイム" },
};
