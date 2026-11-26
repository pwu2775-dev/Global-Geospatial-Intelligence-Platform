import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const OPEN_AQSECTION_TEXT: Record<string, Trio> = {
  airQualityOpenaq: r("空气质量（OpenAQ 全球实测）", "Air quality (OpenAQ global measurements)", "空気質（OpenAQのグローバル測定）"),
  openaqLatitude: r("OpenAQ 纬度", "OpenAQ latitude", "OpenAQ緯度"),
  openaqLongitude: r("OpenAQ 经度", "OpenAQ longitude", "OpenAQ経度"),
  getMapCenter: r("取地图中心", "Get map center", "地図の中心を取得"),
  openaqRadius: r("OpenAQ 半径（米）", "OpenAQ radius (m)", "OpenAQ半径（m）"),
  radiusMeters: r("半径(米)", "Radius (m)", "半径（m）"),
  openaqIsoCountryCode: r("OpenAQ ISO 国家码", "OpenAQ ISO country code", "OpenAQ ISO国コード"),
  orIsoCountryCode: r("或 ISO 国家码，如 CN", "or ISO country code, such as CN", "またはISO国コード、例：CN"),
  openaqPollutantFilter: r("OpenAQ 污染物过滤", "OpenAQ pollutant filter", "OpenAQ汚染物質フィルター"),
  allPollutants: r("全部污染物", "All pollutants", "すべての汚染物質"),
  querying: r("查询中…", "Querying…", "検索中…"),
  querySite: r("查询站点", "Query site", "サイトを検索"),
  message: r("命中", "ヒット", "ヒット"),
  messageSites: r("个站点。", "sites.", "サイト。"),
  noReportingSites: r("该范围没有上报站点（是「确实没有」，与上游失败不同；不等同该处空气达标）。", "No reporting sites in this range (this is a true absence, not an upstream failure; does not imply air quality compliance here).", "この範囲内には報告サイトがありません（これは真の欠如であり、アップストリームの失敗ではありません；ここでの空気質が適切であることを意味しません）。"),
  mobileStation: r("移动站", "Mobile station", "移動ステーション"),
  noCoordinates: r("无坐标", "No coordinates", "座標なし"),
  readingLatestReadings: r("正在读取最新读数…", "Reading latest readings…", "最新の読み取り中…"),
  noLatestReadings: r("该站点暂无最新实测读数（是「确实没有」，与上游失败不同）。", "No latest readings for this site (this is a true absence, not an upstream failure).", "このサイトには最新の読み取りがありません（これは真の欠如であり、アップストリームの失敗ではありません）。"),
  messageValuesOfDifferentPollutantsCannotBe: r("不同污染物数值不可跨污染物比大小或换算 AQI。", "Values of different pollutants cannot be compared or converted to AQI across pollutants.", "異なる汚染物質の数値は、汚染物質を跨いで大小比較やAQIに変換することはできません。"),
};
