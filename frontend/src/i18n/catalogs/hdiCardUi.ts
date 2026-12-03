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
  hdiFullNote: r(
    "HDI 是健康、教育、生活水平三项的综合指数，不是民权/自由/治理评分；不把 HDI 或人均 GNI 解释为自由程度。IHDI 从 2010 年起有值；缺失年份不代表 0。HDI/IHDI 为 0–1，分量各有单位；不生成总人权分或项目自创总发展分。",
    "HDI is a composite of health, education and standard of living, not a civil-rights, freedom or governance score; HDI and GNI per capita are not read as a measure of freedom. IHDI has values from 2010; a missing year does not mean 0. HDI/IHDI range 0–1 and each component has its own unit; no overall human-rights score or project-made development score is generated.",
    "HDI は健康・教育・生活水準の 3 要素の統合指数であり、市民権・自由・ガバナンスのスコアではありません。HDI や一人当たり GNI を自由度として解釈しません。IHDI は 2010 年以降に値があり、欠測年は 0 を意味しません。HDI/IHDI は 0～1 で、各構成要素は固有の単位を持ちます。総合的な人権スコアや独自の総合開発スコアは作成しません。",
  ),
  methodologySource: r("方法来源 ↗", "Methodology source ↗", "方法論のソース ↗"),
};
