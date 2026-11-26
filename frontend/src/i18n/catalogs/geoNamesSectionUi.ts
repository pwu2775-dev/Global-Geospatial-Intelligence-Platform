import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const GEO_NAMES_SECTION_TEXT: Record<string, Trio> = {
  unnamedLocation: r("未命名地点", "Unnamed Location", "未命名地点"),
  geographicReferenceRecord: r("地理位置参考记录", "Geographic Reference Record", "地理参照レコード"),
  viewGeoNamesDetails: r("查看 GeoNames 详情", "View GeoNames Details", "GeoNames詳細を表示"),
  details: r("详情", "Details", "詳細"),
  populationReference: r("人口参考", "Population Reference", "人口参照"),
  noCoordinates: r("无坐标", "No coordinates", "座標なし"),
  geonamesGlobalNames: r("GeoNames 全球地名", "GeoNames Global Names", "GeoNames全球地名"),
  geographicCatalogue: r("地名与地理要素目录，含要素类别和人口参考值。独立于地址编码服务；位置与人口信息仅供参考。", "Geographic Catalogue, including feature categories and population reference values. Independent of address coding service; location and population information for reference only.", "地名と地理要素の目録、要素の種類と人口の参考値を含みます。住所コードサービスとは独立；位置情報と人口情報は参考用です。"),
  nameSearch: r("名称搜索", "Name Search", "名称検索"),
  nearMapCenter: r("地图中心附近", "Near Map Center", "地図中心付近"),
  geonamesKeyword: r("GeoNames 地名关键词", "GeoNames Keyword", "GeoNamesキーワード"),
  geographicFeatures: r("城市、山脉、机场…", "City, mountains, airport…", "都市、山、空港…"),
  searchButton: r("搜索", "Search", "検索"),
  geonamesCountryCode: r("GeoNames 国家代码", "GeoNames Country Code", "GeoNames 国コード"),
  countryCodeExample: r("国家代码，如 CN", "Country code, such as CN", "国コード、例：CN"),
  geonamesFeatureType: r("GeoNames 要素类别", "GeoNames Feature Type", "GeoNames 要素種別"),
  searchNearby: r("搜索当前地图中心 10 公里内的主要居民点", "Search within 10 kilometers of the current map center for major populated places", "現在の地図中心から10キロメートル以内の主要な有人地を検索"),
  geonamesQuerying: r("正在查询 GeoNames…", "Querying GeoNames…", "GeoNamesを検索中…"),
  searchResults: r("找到 {{v1}} 条，当前显示 {{v2}} 条。", "Found {{v1}} results, displaying {{v2}}.", "{{v1}}件見つかりました、現在{{v2}}件表示中。"),
  geonamesNotFound: r("GeoNames 未找到匹配地点。", "GeoNames did not find matching locations.", "GeoNamesで一致する場所が見つかりませんでした。"),
  loadMore: r("加载更多", "Load More", "もっと読み込む"),
  locationDetails: r("地点详情", "Location Details", "場所の詳細"),
  feature: r("要素：", "Feature:", "要素："),
  populationReference2: r("人口参考：", "Population Reference:", "人口参考："),
  elevation: r("· 海拔：", "· Elevation:", "・標高："),
  timeZone: r("时区：", "Time Zone:", "時差："),
  locateMap: r("定位地图", "Locate Map", "地図を表示"),
  geonamesDatabase: r("GeoNames 地名数据库 · 免费注册用户名后，在「密钥」面板配置 · 按 CC BY 4.0 署名 GeoNames。", "GeoNames geographic database · Free registration for username, configure in the 'Key' panel · Attribution GeoNames under CC BY 4.0.", "GeoNames 地理データベース · ユーザー名の無料登録、『キー』パネルで設定 · GeoNamesの著作権表示はCC BY 4.0に従ってください。"),
};
