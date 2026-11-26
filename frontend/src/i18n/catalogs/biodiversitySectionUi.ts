import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const BIODIVERSITY_SECTION_TEXT: Record<string, Trio> = {
  all: r("全部", "All", "すべて"),
  searching: r("检索中…", "Searching…", "検索中…"),
  noCoordinates: r("无坐标", "No coordinates", "座標なし"),
  // 区块头与检索表单
  header: r("生物多样性观测（GBIF）", "Biodiversity observations (GBIF)", "生物多様性観測（GBIF）"),
  inputAria: r("学名", "Scientific name", "学名"),
  inputPlaceholder: r("学名，如 Canis lupus", "Scientific name, e.g. Canis lupus", "学名（例：Canis lupus）"),
  btnMatch: r("用学名取分类 key", "Get taxon key by name", "学名から分類キーを取得"),
  btnMatching: r("匹配中…", "Matching…", "照合中…"),
  errEnterName: r("请先输入学名", "Enter a scientific name first", "まず学名を入力してください"),
  errEnterNameOrMatch: r("请先输入学名或先匹配分类", "Enter a name or match a taxon first", "まず学名を入力するか分類を照合してください"),
  errMatchUnavailable: r("GBIF 分类匹配不可用", "GBIF taxon matching unavailable", "GBIF 分類照合を利用できません"),
  errSearchUnavailable: r("GBIF 数据请求失败", "GBIF data request failed", "GBIF データの要求に失敗しました"),
  matchLabel: r("匹配：", "Match: ", "照合："),
  confidenceLabel: r("置信度", "confidence", "信頼度"),
  countryLabel: r("国家", "Country", "国"),
  countryAria: r("国家筛选", "Country filter", "国の絞り込み"),
  byMapCenter: r("按地图中心（半径 {{km}} km）", "Around map center (radius {{km}} km)", "地図中心の周辺（半径 {{km}} km）"),
  btnSearchOccurrences: r("检索出现记录", "Search occurrences", "出現記録を検索"),
  countUnknownInexact: r("记录数未知（GBIF 未精确计数）", "Record count unknown (not precisely counted by GBIF)", "記録数不明（GBIF は正確な計数なし）"),
  countUnknown: r("记录数未知", "Record count unknown", "記録数不明"),
  hitCount: r("命中 {{n}} 条", "{{n}} records matched", "{{n}} 件該当"),
  attributionFallback: r(
    "GBIF（全球生物多样性信息设施）· CC BY / CC0 数据条款",
    "GBIF (Global Biodiversity Information Facility) · CC BY / CC0 terms",
    "GBIF（国際生物多様性情報機関）・CC BY / CC0 ライセンス",
  ),
  "country.CN": r("中国", "China", "中国"),
  "country.US": r("美国", "United States", "アメリカ"),
  "country.GB": r("英国", "United Kingdom", "イギリス"),
  "country.DE": r("德国", "Germany", "ドイツ"),
  "country.FR": r("法国", "France", "フランス"),
  "country.JP": r("日本", "Japan", "日本"),
  "country.AU": r("澳大利亚", "Australia", "オーストラリア"),
  "country.BR": r("巴西", "Brazil", "ブラジル"),
};
