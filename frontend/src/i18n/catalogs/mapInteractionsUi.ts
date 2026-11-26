/**
 * 地图交互中枢（MapInteractions）三语目录：测量工具读数据条、模式标签、手势提示、
 * 人群密度档位、路线出行方式、存为标绘 / 清除按钮，以及电台回调的名字兜底。
 *
 * 取词发生在渲染期（组件 useCatalog 拿 tx、useI18n 拿 language），点击处理器读 ref
 * 里的最新值，模块顶层零翻译调用。读数量纲（距离 / 面积 / 时长 / 人数）全部走 Intl：
 * 数字部分 formatNumber / formatDecimal，单位符号 m / km / m² / km² 三语通用，
 * 时长与人数的量词按语言取词（分钟 / min / 分，人 / people / 人）。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const MAP_INTERACTIONS_TEXT: Record<string, Trio> = {
  // ── 测量模式标签 ──
  measureDistance: r("测距", "Measure distance", "距離測定"),
  measureArea: r("测面", "Measure area", "面積測定"),
  measureCrowd: r("人群估算", "Crowd estimate", "人数推定"),
  measureRoute: r("路线规划", "Route planning", "経路計画"),
  measureProfile: r("地形剖面", "Terrain profile", "地形断面"),

  // ── 读数（数值走 Intl，量词按语言取词）──
  readoutTotalDistance: r("总距离 {{v}}", "Total distance {{v}}", "総距離 {{v}}"),
  hintDistance: r("单击添加测距点", "Click to add a distance point", "クリックして距離の測点を追加"),
  readoutAreaPerimeter: r(
    "面积 {{area}}  ·  周长 {{perimeter}}",
    "Area {{area}}  ·  Perimeter {{perimeter}}",
    "面積 {{area}}  ·  周長 {{perimeter}}",
  ),
  hintArea: r("单击添加测面顶点（≥3）", "Click to add area vertices (≥3)", "クリックして面積の頂点を追加（3 点以上）"),
  readoutCrowdEstimate: r(
    "面积 {{area}}  ·  估算 {{people}}",
    "Area {{area}}  ·  Estimated {{people}}",
    "面積 {{area}}  ·  推定 {{people}}",
  ),
  // 图层标注（人群估算：面积 · 约人数）
  crowdLabelShort: r("{{area}} · 约 {{people}}", "{{area}} · about {{people}}", "{{area}} · 約 {{people}}"),
  readoutLocalReference: r(
    "  ·  本地参考 ≈ {{people}}（OSM 聚落{{note}}）",
    "  ·  Local reference ≈ {{people}} (OSM settlements{{note}})",
    "  ·  ローカル参考 ≈ {{people}}（OSM 集落{{note}}）",
  ),
  localReferenceEstimated: r("，含估算", ", estimated", "、推定含む"),
  localReferenceUnavailable: r("  ·  本地参考不可用", "  ·  Local reference unavailable", "  ·  ローカル参考は利用不可"),
  hintCrowd: r(
    "圈出区域（≥3 顶点）估算人群",
    "Outline an area (≥3 vertices) to estimate the crowd",
    "領域を囲んで（3 点以上）人数を推定",
  ),
  readoutRoute: r(
    "距离 {{distance}}  ·  用时 {{duration}}",
    "Distance {{distance}}  ·  Duration {{duration}}",
    "距離 {{distance}}  ·  所要時間 {{duration}}",
  ),
  hintRoute: r(
    "点击设置起点 / 终点（可多点）",
    "Click to set the start / end (multiple points allowed)",
    "クリックして起点・終点を設定（複数可）",
  ),
  hintRoutePlanning: r("规划中…", "Planning…", "経路を計算中…"),
  readoutProfile: r(
    "距离 {{distance}}  ·  最高 {{max}}m  ·  最低 {{min}}m",
    "Distance {{distance}}  ·  Highest {{max}} m  ·  Lowest {{min}} m",
    "距離 {{distance}}  ·  最高 {{max}}m  ·  最低 {{min}}m",
  ),
  hintProfile: r("点击绘制剖面路径（≥2 点）", "Click to draw the profile path (≥2 points)", "クリックして断面経路を描画（2 点以上）"),
  hintProfileSampling: r("采样高程中…", "Sampling elevations…", "標高を取得中…"),

  // ── 时长与人数 ──
  durationMinutes: r("{{m}} 分钟", "{{m}} min", "{{m}} 分"),
  durationHoursMinutes: r("{{h}} 小时 {{m}} 分", "{{h}} h {{m}} min", "{{h}} 時間 {{m}} 分"),
  peopleCount: r("{{v}} 人", "{{v}} people", "{{v}} 人"),
  peopleTenThousand: r("{{v}} 万人", "{{v}} ×10⁴ people", "{{v}} 万人"),

  // ── 手势提示 ──
  gestureHint: r(
    "双击完成 · 右键撤销 · Esc 取消",
    "Double-click to finish · Right-click to undo · Esc to cancel",
    "ダブルクリックで確定・右クリックで取り消し・Esc で中止",
  ),

  // ── 人群密度档位 ──
  densitySparse: r("稀疏", "Sparse", "疎"),
  densityMedium: r("适中", "Moderate", "中"),
  densityDense: r("密集", "Dense", "密"),
  densityTitle: r(
    "{{n}} · {{v}} 人/m²（均匀密度假设的粗略估算，非实测）",
    "{{n}} · {{v}} people/m² (rough estimate assuming uniform density, not measured)",
    "{{n}} · {{v}} 人/m²（一様密度を仮定した概算。実測値ではありません）",
  ),

  // ── 路线出行方式 ──
  profileDriving: r("驾车", "Driving", "自動車"),
  profileWalking: r("步行", "Walking", "徒歩"),
  profileCycling: r("骑行", "Cycling", "自転車"),

  // ── 操作按钮 ──
  saveAsPlot: r("存为标绘", "Save as plot", "標定として保存"),
  saveAsPlotTitle: r(
    "把当前测量结果保存为战术标绘要素（可编辑、导出）",
    "Save the current measurement as a tactical plotting feature (editable, exportable)",
    "現在の測定結果を戦術標定フィーチャーとして保存（編集・エクスポート可）",
  ),
  clear: r("清除", "Clear", "クリア"),

  // ── 电台名字兜底 ──
  radioFallback: r("电台", "Radio", "ラジオ"),
};
