import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const HDI_CARD_TEXT: Record<string, Trio> = {
  humanDevelopmentIndexHDI: r("人类发展指数 HDI", "Human Development Index HDI", "人間開発指数 HDI"),
  undpCompositeDevelopmentIndex: r("UNDP · 综合发展指数", "UNDP · Composite Development Index", "UNDP · 統合開発指数"),
  loadingHDI: r("正在读取 HDI…", "Loading HDI…", "HDI を読み込み中…"),
  reportingPeriod: r("· 报告期", "· Reporting Period", "・報告期間"),
  versionToBeConfirmed: r("版本待确认", "Version to be confirmed", "バージョンは確認待ち"),
  collapseTrends: r("收起趋势", "Collapse Trends", "トレンドを折りたたむ"),
  viewTrends: r("查看趋势", "View Trends", "トレンドを表示"),
  messageExportCsv: r("导出 CSV", "Export CSV", "CSVをエクスポート"),
  hdiIsCompositeIndex: r("HDI 是健康、教育、生活水平综合指数，不是民权/自由评分。", "HDI is a composite index of health, education, and standard of living, not a civil rights/freedom score.", "HDI は、健康、教育、生活水準の統合指数であり、市民権/自由度のスコアではありません。"),
  methodologySource: r("方法来源 ↗", "Methodology source ↗", "方法論のソース ↗"),
};
