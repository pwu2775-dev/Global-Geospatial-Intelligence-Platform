import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const DASHBOARD_TEXT: Record<string, Trio> = {
  urbanHeatEnvironmentAnalysis: r("城市热环境分析看板", "Urban heat environment analysis dashboard", "都市熱環境分析ダッシュボード"),
  fullScreenView: r("全屏查看", "Full screen view", "フルスクリーン表示"),
  exitFullScreen: r("退出全屏（Esc）", "Exit full screen (Esc)", "フルスクリーンを終了（Esc）"),
  closeDashboard: r("关闭看板", "Close dashboard", "ダッシュボードを閉じる"),
  messageDiagnosticDownscalingEstimationNotActualSurface: r("诊断降尺度估算，非实测地表温度", "Diagnostic downscaling estimation, not actual surface temperature measurement", "診断降尺度推定、実測地表温度ではない"),
  unavailable: r("：不可用", ":", "：不可用"),
  loadingAndCalculating: r("正在加载并计算，请稍候…", "Loading and calculating, please wait…", "読み込みと計算中、しばらくお待ちください…"),
  analysisFailed: r("分析失败，请稍后重试。", "Analysis failed, please retry later.", "解析に失敗しました、後で再度お試しください。"),
  noAnalysisResults: r("尚无分析结果。", "No analysis results.", "解析結果がありません。"),
  selectCenterPoint: r("在侧栏「城市热环境」中选取中心点并点击运行，结果将在此以图表展示。", "Select a center point in the sidebar «Urban Heat Environment» and click run, results will be displayed here in charts.", "サイドバーの「都市熱環境」で中心点を選択し、実行をクリックすると、結果がチャートで表示されます。"),
  dataSourceUnavailable: r("数据源不可用：", "Data source unavailable:", "データソースが利用できません："),
  impactItemsSetToZero: r("——对应影响项已置零，结果相应偏差。", "—Corresponding impact items have been set to zero, results may be biased.", "——対応する影響項目はゼロに設定されています、結果は偏ることがあります。"),
  resizeByDragging: r("拖动改变大小", "Drag to resize", "ドラッグしてサイズを変更"),
};
