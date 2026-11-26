import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const POPULATION_SECTION_TEXT: Record<string, Trio> = {
  populationDataOfficialVsGlobalModel: r("人口数据（官方统计 vs 全球建模）。", "Population Data (Official Statistics vs Global Modeling).", "人口データ（公式統計とグローバルモデリング）"),
  querying: r("查询中…", "Querying…", "検索中…"),
  message: r("命中", "ヒット", "ヒット"),
  noDatasetForSubclass: r("该国该子类没有数据集（是「确实没有」，与上游失败不同）。", "No dataset for this subclass in this country (it's 'really none', different from upstream failure).", "このサブクラスのデータセットが存在しません（「本当に存在しない」場合で、アップストリームの失敗とは異なります）。"),
};
