import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const MACRO_COUNTRY_FILTERS_TEXT: Record<string, Trio> = {
  searchCountry: r("搜索国家", "Search country", "国を検索"),
  nameIsoCode: r("名称 / ISO 代码", "Name / ISO code", "名称 / ISO コード"),
  continent: r("洲", "Continent", "大陸"),
  messageFilterByContinent: r("按洲筛选", "Filter by Continent", "大陸でフィルタ"),
  allContinents: r("全部洲", "All continents", "すべての大陸"),
  geographicClassificationMissing: r("地理分类缺失", "Geographic classification missing", "地理分類が欠如しています"),
  incomeGroupDevelopmentReference: r("收入组 / 发展参考", "Income group / Development reference", "所得グループ / 開発参照"),
  filterByIncomeGroup: r("按收入组筛选", "Filter by income group", "所得グループでフィルタリング"),
  allIncomeGroups: r("全部收入组", "All Income Groups", "すべての所得グループ"),
  incomeGroupMissing: r("收入组缺失", "Income Group Missing", "所得グループ情報なし"),
  thirdPartyPoliticalRegimeClassification: r("第三方政治体制分类", "Third-Party Political Regime Classification", "第三者による政治体制分類"),
  filterByPoliticalRegime: r("按政治体制筛选", "Filter by Political Regime", "政治体制で絞り込む"),
  allRegimes: r("全部体制", "All Regimes", "すべての体制"),
  researchDataMissing: r("研究数据缺失", "Research Data Missing", "研究データなし"),
  organizationCollaborationMechanism: r("组织 / 合作机制", "Organization / Collaboration Mechanism", "組織 / 協力メカニズム"),
  filterByOrganizationMember: r("按组织成员筛选", "Filter by Organization Member", "組織メンバーで絞り込む"),
  allRegions: r("全部地区", "All Regions", "すべての地域"),
  resetFilters: r("重置筛选", "Reset Filters", "フィルターをリセット"),
  incomeGroupWorldBankClassification: r("收入组采用世界银行目录的当前分类，仅供发展水平参考，不等同于发达 / 发展中国家。", "Income group uses the current World Bank classification, for reference only, not equivalent to developed / developing countries.", "所得グループは現在の世界銀行分類を使用しています。参考用であり、発展途上国 / 発展国とは同等ではありません。"),
  organizationDirectoryNotAvailable: r("组织目录暂不可用。", "Organization directory not available.", "組織ディレクトリが利用できません。"),
  retryOrganizationDirectory: r("重试组织目录", "Retry Organization Directory", "組織ディレクトリを再試行"),
  continentBased: r("洲采用", "Continent-based", "大陸に基づく"),
  noMatchingCountries: r("没有符合组合条件的候选国家，可重置筛选。", "No matching countries found, reset filters.", "一致する国がありません。フィルターをリセットしてください。"),
};
