import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const AVIATION_WEATHER_SECTION_TEXT: Record<string, Trio> = {
  messageGivenCategory: r("已给出类别", "Given category", "カテゴリが指定されています"),
  messageNoCategoryGiven: r("未给类别", "No category given", "カテゴリが指定されていません"),
  messageActiveSigmet: r("在效 SIGMET", "Active SIGMET", "有効なSIGMET"),
  messageFlightCategoryDistributionObserved: r("飞行类别分布（实测）", "Flight category distribution (observed)", "フライトカテゴリ分布（実測）"),
  messageAlso: r("另有", "Also", "また"),
  messageSigmetDangerAreaTypeDistribution: r("SIGMET 危险区类型分布", "SIGMET danger area type distribution", "SIGMET危険区域タイプ分布"),
  messageUpstreamIsCurrentlyNotReturningActive: r("上游当前未返回在效 SIGMET。", "Upstream is currently not returning active SIGMETs.", "上流は現在有効なSIGMETを返していません。"),
  messageIfrLifrAirportsBasedOnVisibility: r("IFR / LIFR 机场（按能见度与云底判据，共", "IFR / LIFR airports (based on visibility and cloud base criteria, total of", "IFR / LIFR空港（視程と雲底基準に基づき、合計"),
  messageAirports: r("座", "airports", "空港"),
  messageMatchingAirports: r("，匹配 {{v1}} 座", "matching {{v1}} airports", "が一致しています {{v1}} 空港"),
  messageThereAreNoIfrLifrReports: r("当前没有 IFR / LIFR 报站。", "There are no IFR / LIFR reports currently.", "現在、IFR / LIFRのレポートはありません。"),
  filterReportingStationsIcaoOrCategory: r("筛选报站（ICAO 代码或类别，如 CY、LIFR）…", "Filter reporting stations (ICAO code or category, e.g., CY, LIFR)…", "フィルター対象のレポートステーション（ICAO コードまたはカテゴリ、例：CY、LIFR）…"),
  filterIfrLifrReportingStations: r("筛选 IFR/LIFR 报站", "Filter IFR/LIFR reporting stations", "IFR/LIFR レポートステーションをフィルターする"),
  noMatchingStationsFound: r("没有匹配「", "No matching stations for", "「"),
  message: r("」的报站。", "」のレポート。", "」のレポート。"),
  locateOnMap: r("在地图上定位", "Locate on map", "地図上に位置を表示"),
  visibility: r("能见度 {{v1}} 英里", "Visibility {{v1}} miles", "視程 {{v1}} マイル"),
  visibilityNotReported: r("能见度未报", "Visibility not reported", "視程未報告"),
  cloudBase: r("云底 {{v1}} ft", "Cloud base {{v1}} ft", "雲底 {{v1}} ft"),
  cloudBaseNotReported: r("云底未报", "Cloud base not reported", "雲底未報告"),
  showFirst: r("只显示前 {{v1}} 座", "Show first {{v1}} stations", "最初の {{v1}} 座を表示"),
  showRest: r("展开其余 {{v1}} 座", "Show rest {{v1}} stations", "残りの {{v1}} 座を表示"),
  tooManyMatches: r("匹配较多，只列出前", "Too many matches, only listing first", "一致が多い、最初の"),
  tooManyMatchesEnd: r("座，请再补充筛选条件。", "stations. Please add more filter criteria.", "座を表示。さらにフィルター条件を追加してください。"),
  flightCategoryExplanation: r("飞行类别为各站 METAR 实测，不是模式预报；逐站观测时刻见机场详情。 SIGMET 由各 FIR 气象当局签发，此处经 NOAA/NWS AWC 聚合，AWC 不是原始签发方。", "Flight category is based on METAR observations at each station, not model forecasts; observation times vary by airport. SIGMETs are issued by meteorological authorities in FIRs; here they are aggregated by NOAA/NWS AWC, which is not the original issuer.", "飛行カテゴリは各ステーションのMETAR観測値に基づいており、モデル予報ではありません；観測時間は空港により異なります。SIGMETは各FIRの気象当局によって発行され、ここではNOAA/NWS AWCによって集約されています。AWCは元の発行者ではありません。"),
  dataSource: r("数据：NOAA/NWS Aviation Weather Center（美国联邦政府作品，公有领域）", "Data: NOAA/NWS Aviation Weather Center (U.S. Federal Government work, public domain)", "データ：NOAA/NWS Aviation Weather Center（アメリカ連邦政府作品、公有領域）"),
};
