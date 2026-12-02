/**
 * 「关于」弹窗里主要数据信源清单。专名保留原文；带中文说明的条目才有不同的英 / 日文。
 */

import type { Trio } from "../catalog";

const row = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });
const same = (s: string): Trio => row(s, s, s);

export const ABOUT_SOURCES: Record<string, Trio> = {
  linkRepo: row("GitHub 项目主页", "GitHub project", "GitHub プロジェクト"),
  linkPrivacy: row("隐私政策", "Privacy policy", "プライバシーポリシー"),
  linkTerms: row("服务条款", "Terms of service", "利用規約"),
  gGeo: row("地图与地理基础", "Maps and geographic base", "地図と地理の基礎"),
  geo0: same("MapTiler"),
  geo1: same("Esri"),
  geo2: same("CARTO"),
  geo3: same("NASA GIBS"),
  geo4: same("EOX Sentinel-2"),
  geo5: row("Esri Wayback 历史影像", "Esri Wayback historical imagery", "Esri Wayback 歴史画像"),
  geo6: row("OpenHistoricalMap 历史地图", "OpenHistoricalMap historical map", "OpenHistoricalMap 歴史地図"),
  geo7: same("OpenStreetMap / Overpass"),
  geo8: same("Natural Earth"),
  geo9: same("Nominatim"),
  geo10: row("天地图", "Tianditu", "Tianditu"),
  geo11: same("Bing Maps"),
  geo12: row("Mapterhorn / AWS 地形", "Mapterhorn / AWS terrain", "Mapterhorn / AWS 地形"),
  geo13: row("PROJ EGM96（三维高程基准）", "PROJ EGM96 (3D vertical datum)", "PROJ EGM96（3D 標高基準）"),
  geo14: same("CesiumJS"),

  gAir: row("航空", "Aviation", "航空"),
  air0: same("OpenSky Network"),
  air1: same("adsb.lol"),
  air2: same("airplanes.live"),
  air3: same("VATSIM"),
  air4: same("LiveATC"),
  air5: same("adsbdb"),

  gSea: row("海事", "Maritime", "海事"),
  sea0: same("AISStream.io"),
  sea1: same("IMF PortWatch"),
  sea2: row("海图航标 (seamarks)", "Nautical seamarks (seamarks)", "海図の航路標識 (seamarks)"),

  gWx: row("气象与灾害", "Weather and hazards", "気象と災害"),
  wx0: same("Open-Meteo"),
  wx1: same("RainViewer"),
  wx2: same("NWS"),
  wx3: row("GOES / Himawari 静止卫星 (NASA GIBS)", "GOES / Himawari geostationary (NASA GIBS)", "GOES / Himawari 静止衛星 (NASA GIBS)"),
  wx4: same("GDACS"),
  wx5: same("ArcGIS Active Hurricanes"),
  wx6: same("NASA EONET"),
  wx7: same("NASA FIRMS"),
  wx8: row("Blitzortung 闪电", "Blitzortung lightning", "Blitzortung 雷"),
  wx9: row("USGS 地震", "USGS earthquakes", "USGS 地震"),
  wx10: row("Smithsonian 火山", "Smithsonian volcanoes", "Smithsonian 火山"),

  gHum: row("人道 / 冲突 / 情报", "Humanitarian / conflict / intelligence", "人道 / 紛争 / 情報"),
  hum0: same("ACLED"),
  hum1: same("ReliefWeb"),
  hum2: same("WHO"),
  hum3: same("GDELT"),
  hum4: same("DeepStateMap"),
  hum5: row("台湾国防部通报 (Median Monitor)", "Taiwan MND advisories (Median Monitor)", "台湾国防部の通報 (Median Monitor)"),
  hum6: same("OONI"),
  hum7: same("NVD"),
  hum8: same("CISA KEV"),
  hum9: same("abuse.ch"),
  hum10: row("OFAC 制裁清单", "OFAC sanctions list", "OFAC 制裁リスト"),

  gNews: row("新闻 RSS", "News RSS", "ニュース RSS"),
  news0: same("UN News"),
  news1: row("半岛电视台", "Al Jazeera", "アルジャジーラ"),
  news2: same("Hacker News"),
  news3: row("GDELT 主题筛选", "GDELT topic filter", "GDELT トピック絞り込み"),

  gTr: row("交通与能源", "Transport and energy", "交通とエネルギー"),
  tr0: same("Digitraffic"),
  tr1: same("CityBikes"),
  tr2: row("OSRM 路由", "OSRM routing", "OSRM 経路"),
  tr3: row("OSIRIS / OpenInfraMap 电网", "OSIRIS / OpenInfraMap power grid", "OSIRIS / OpenInfraMap 送電網"),

  gEco: row("经济", "Economy", "経済"),
  eco0: same("FRED"),
  eco1: same("EIA"),
  eco2: row("美国财政部", "U.S. Treasury", "米国財務省"),
  eco3: same("World Bank"),
  eco4: same("UN Comtrade"),
  eco5: row("Frankfurter 汇率", "Frankfurter exchange rates", "Frankfurter 為替レート"),

  gSpace: row("航天与科研", "Space and research", "宇宙と研究"),
  sp0: same("CelesTrak"),
  sp1: same("The Space Devs"),
  sp2: same("JPL Horizons / SBDB / CNEOS"),
  sp3: row("NASA DE440 星历", "NASA DE440 ephemeris", "NASA DE440 天体暦"),
  sp4: same("NASA DONKI / OMNI"),
  sp5: same("NOAA SWPC"),
  sp6: row("NASA PDS 重力场", "NASA PDS gravity field", "NASA PDS 重力場"),

  gBio: row("生物多样性", "Biodiversity", "生物多様性"),
  bio0: same("GBIF"),
  bio1: same("OBIS"),
  bio2: same("iNaturalist"),

  gBc: row("广播电视", "Broadcast", "放送"),
  bc0: same("Radio-Browser"),
  bc1: same("iptv-org"),
  bc2: same("Shoutcast"),
  bc3: same("KiwiSDR"),
};

export const ABOUT_SOURCE_GROUPS: { title: string; items: string[] }[] = [
  { title: "gGeo", items: ["geo0", "geo1", "geo2", "geo3", "geo4", "geo5", "geo6", "geo7", "geo8", "geo9", "geo10", "geo11", "geo12", "geo13", "geo14"] },
  { title: "gAir", items: ["air0", "air1", "air2", "air3", "air4", "air5"] },
  { title: "gSea", items: ["sea0", "sea1", "sea2"] },
  { title: "gWx", items: ["wx0", "wx1", "wx2", "wx3", "wx4", "wx5", "wx6", "wx7", "wx8", "wx9", "wx10"] },
  { title: "gHum", items: ["hum0", "hum1", "hum2", "hum3", "hum4", "hum5", "hum6", "hum7", "hum8", "hum9", "hum10"] },
  { title: "gNews", items: ["news0", "news1", "news2", "news3"] },
  { title: "gTr", items: ["tr0", "tr1", "tr2", "tr3"] },
  { title: "gEco", items: ["eco0", "eco1", "eco2", "eco3", "eco4", "eco5"] },
  { title: "gSpace", items: ["sp0", "sp1", "sp2", "sp3", "sp4", "sp5", "sp6"] },
  { title: "gBio", items: ["bio0", "bio1", "bio2"] },
  { title: "gBc", items: ["bc0", "bc1", "bc2", "bc3"] },
];
