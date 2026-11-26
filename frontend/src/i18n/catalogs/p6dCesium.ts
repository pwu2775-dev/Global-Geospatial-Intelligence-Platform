import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const P6D_CESIUM_TEXT: Record<string, Trio> = {
  overlayEez: r("海上边界（EEZ）", "Maritime boundaries (EEZ)", "海上境界（EEZ）"),
  overlayFires: r("活动火点（VIIRS）", "Active fire hotspots (VIIRS)", "活動火点（VIIRS）"),
  overlayNightLights: r("夜光（黑色大理石）", "Night lights (Black Marble)", "夜光（ブラックマーブル）"),
  overlaySeaIce: r("海冰浓度", "Sea ice concentration", "海氷濃度"),

  pointAirAccidents: r("航空事故记录", "Aviation accident records", "航空事故記録"),
  pointMarineCasualties: r("海难记录", "Maritime casualty records", "海難記録"),
  pointQuakes: r("地震（24 小时 M2.5+）", "Earthquakes (last 24 h, M2.5+)", "地震（過去 24 時間・M2.5 以上）"),
  pointVolcanoes: r("全新世火山", "Holocene volcanoes", "完新世の火山"),
  pointPorts: r("港口在港船舶", "Vessels in port", "港湾の入港船舶"),
  pointAirports: r("机场（大中型）", "Airports (major and large)", "空港（大・中型）"),

  infoDate: r("日期", "Date", "日付"),
  infoFatalities: r("遇难人数", "Fatalities", "死者数"),
  fatalitiesValue: r("{{n}} 人", "{{n}} people", "{{n}} 人"),
  notRecorded: r("未记载", "Not recorded", "記録なし"),
  earthquakeTitle: r("M {{mag}} 地震", "M {{mag}} earthquake", "M {{mag}} の地震"),
  infoLocation: r("位置", "Location", "位置"),
  infoTime: r("时间", "Time", "時刻"),
  infoFocalDepth: r("震源深度", "Focal depth", "震源深さ"),
  volcanoFallback: r("火山", "Volcano", "火山"),
  infoType: r("类型", "Type", "種類"),
  infoCountry: r("国家", "Country", "国"),
  infoLastEruption: r("末次喷发", "Last eruption", "最終噴火"),
  infoElevation: r("海拔", "Elevation", "標高"),
  portFallback: r("港口", "Port", "港湾"),
  vesselsInPort: r("在港船舶", "Vessels in port", "入港船舶"),
  containerShips: r("其中集装箱船", "Container ships among them", "うちコンテナ船"),
  vesselsValue: r("{{n}} 艘", "{{n}} vessels", "{{n}} 隻"),
  airportFallback: r("机场", "Airport", "空港"),
  infoCity: r("城市", "City", "都市"),
};
