/**
 * 信源与实际消费方的登记表。信源 ID 来自状态接口，消费方 ID 也用于拓扑节点去重。
 * 保留既有信源名作为旧响应和既有调用方的兼容入口。
 */

import type { Language } from "../i18n/types";
import { SERVICE_CONSUMER_TEXT } from "../i18n/catalogs/serviceConsumers";

export interface ServiceConsumer {
  id?: keyof typeof SERVICE_CONSUMER_TEXT;
  label: string;
  kind: "layer" | "basemap" | "panel" | "tool";
}

interface ConsumerRef {
  id: keyof typeof SERVICE_CONSUMER_TEXT;
  kind: ServiceConsumer["kind"];
}

export const SERVICE_TOPOLOGY: Record<string, { name: string; consumers: ConsumerRef[] }> = {
  "frankfurter-fx": { name: "Frankfurter 全球参考汇率", consumers: [
    { id: "economy-global-latest-reference-historical-exchange-rates", kind: "panel" },
  ] },
  "twelvedata-fx": { name: "Twelve Data 分钟外汇行情", consumers: [
    { id: "economy-optional-intraday-foreign-exchange-quotes", kind: "panel" },
  ] },
  "unido-iip": { name: "UNIDO 工业生产指数", consumers: [
    { id: "production-monthly-quarterly-industrial-monitoring", kind: "panel" },
  ] },
  "unido-cip": { name: "UNIDO 工业竞争力", consumers: [
    { id: "production-annual-review-of-industrial-competitiveness", kind: "panel" },
  ] },
  "undp-hdi": { name: "UNDP HDR 人类发展指数", consumers: [
    { id: "macro-livelihood-development-and-year-on-year-comparison", kind: "panel" },
    { id: "local-undp-index-data", kind: "tool" },
  ] },
  "world-bank-wgi": { name: "World Bank WGI 治理指标", consumers: [
    { id: "macro-rights-and-governance-research", kind: "panel" },
  ] },
  "owid-political-regimes": { name: "OWID 政治体制分类", consumers: [
    { id: "macro-national-political-system-screening", kind: "tool" },
  ] },
  "open-meteo-weather": { name: "Open-Meteo 气象", consumers: [
    { id: "weather-wind", kind: "layer" },
    { id: "temperature", kind: "layer" },
    { id: "precipitation", kind: "layer" },
    { id: "cloud-cover", kind: "layer" },
    { id: "pressure", kind: "layer" },
    { id: "disaster-simulation-weather-boost", kind: "tool" },
  ] },
  "rainviewer-radar": { name: "RainViewer 雷达", consumers: [
    { id: "precipitation-radar", kind: "layer" },
  ] },
  "gdacs-alerts": { name: "GDACS 灾害/台风", consumers: [
    { id: "global-disaster-alerts-internal-aggregation", kind: "tool" },
    { id: "macro-risk-natural-disasters", kind: "panel" },
    { id: "macro-real-time-intelligence-stream-disaster", kind: "panel" },
  ] },
  "usgs-earthquakes": { name: "USGS 地震", consumers: [
    { id: "earthquakes", kind: "layer" },
    { id: "macro-global-event-background", kind: "panel" },
    { id: "macro-risk-earthquakes", kind: "panel" },
    { id: "macro-real-time-intelligence-stream-earthquakes", kind: "panel" },
  ] },
  "smithsonian-volcanoes": { name: "Smithsonian 火山", consumers: [
    { id: "volcanoes", kind: "layer" },
  ] },
  "adsb-lol-military": { name: "adsb.lol 军机", consumers: [
    { id: "military-aircraft", kind: "layer" },
  ] },
  "un-news": { name: "UN News 新闻 RSS", consumers: [
    { id: "macro-real-time-intelligence-stream-news", kind: "panel" },
  ] },
  "al-jazeera": { name: "半岛电视台 新闻 RSS", consumers: [
    { id: "macro-real-time-intelligence-stream-news", kind: "panel" },
  ] },
  "hacker-news": { name: "Hacker News 科技新闻 RSS", consumers: [
    { id: "macro-real-time-intelligence-stream-technology", kind: "panel" },
  ] },
  "opensky-flights": { name: "OpenSky 航班", consumers: [
    { id: "flights", kind: "layer" },
    { id: "macro-real-time-situation-global-flight-count", kind: "panel" },
  ] },
  "telegeography-cables": { name: "TeleGeography 海缆", consumers: [
    { id: "submarine-cables", kind: "layer" },
  ] },
  "nasa-gibs": { name: "NASA GIBS 卫星", consumers: [
    { id: "satellite-imagery-modis", kind: "layer" },
    { id: "sea-ice-night-light-etc-gibs-series-layers", kind: "layer" },
  ] },
  "nominatim-search": { name: "Nominatim 搜索", consumers: [
    { id: "place-name-coordinate-search-box", kind: "tool" },
  ] },
  "photon-search": { name: "Photon 搜索 (OSM)", consumers: [
    { id: "place-name-coordinate-search-box", kind: "tool" },
  ] },
  "carto-basemap": { name: "CARTO 底图", consumers: [
    { id: "dark-light-voyager-vector-basemaps", kind: "basemap" },
  ] },
  "open-meteo-archive": { name: "Open-Meteo 历史归档", consumers: [
    { id: "disaster-scenario-meteorological-enhancement-historical-scenario", kind: "tool" },
  ] },
  "open-meteo-marine": { name: "Open-Meteo 海洋浪高", consumers: [
    { id: "ocean-currents", kind: "layer" },
    { id: "waves", kind: "layer" },
  ] },
  "nws-alerts": { name: "NWS 气象预警", consumers: [
    { id: "weather-warnings-us-nws", kind: "layer" },
  ] },
  "nasa-eonet": { name: "NASA EONET 自然事件", consumers: [
    { id: "natural-events", kind: "layer" },
    { id: "macro-real-time-intelligence-stream-natural-events", kind: "panel" },
  ] },
  "nasa-firms": { name: "NASA FIRMS 火点", consumers: [
    { id: "active-fire-points-firms", kind: "layer" },
  ] },
  "overpass": { name: "Overpass API (OSM)", consumers: [
    { id: "spatial-query-tool", kind: "tool" },
    { id: "3d-road-network", kind: "layer" },
    { id: "buildings-3d", kind: "layer" },
    { id: "disaster-range-osm", kind: "layer" },
    { id: "disaster-scenario-population-facility-exposure-analysis", kind: "tool" },
  ] },
  "osrm-routing": { name: "OSRM 路由", consumers: [
    { id: "route-planning-tool", kind: "tool" },
  ] },
  "rdap": { name: "RDAP 注册信息", consumers: [
    { id: "recon-toolbox-whois", kind: "tool" },
  ] },
  "ipwho-location": { name: "IP 地理定位 (ipwho.is)", consumers: [
    { id: "recon-toolbox-ip-location", kind: "tool" },
  ] },
  "esri-world-imagery": { name: "Esri 世界影像", consumers: [
    { id: "satellite-imagery-terrain-shaded-relief-base-map-esri", kind: "basemap" },
  ] },
  "eox-sentinel-cloudless": { name: "EOX Sentinel-2 无云底图", consumers: [
    { id: "satellite-imagery-cloud-free-composite-basemap", kind: "basemap" },
  ] },
  "gsi-basemap": { name: "日本国土地理院底图", consumers: [
    { id: "japan-pale-map-aerial-photo-basemap", kind: "basemap" },
  ] },
  "airplanes-live": { name: "airplanes.live 全量ADS-B", consumers: [
    { id: "flight-enhanced-data-source", kind: "layer" },
  ] },
  "vatsim-network": { name: "VATSIM 网络数据", consumers: [
    { id: "atc-panel-controller-position", kind: "panel" },
  ] },
  "liveatc": { name: "LiveATC 音频流", consumers: [
    { id: "atc-panel-real-time-control-audio", kind: "panel" },
  ] },
  "radio-browser": { name: "Radio-Browser 电台目录", consumers: [
    { id: "radio", kind: "layer" },
  ] },
  "iptv-org": { name: "iptv-org 频道目录", consumers: [
    { id: "broadcast-panel-tv-channels", kind: "panel" },
  ] },
  "gdelt-events": { name: "GDELT 事件数据库", consumers: [
    { id: "global-news-hotspots", kind: "layer" },
    { id: "macro-risks-news-background", kind: "panel" },
    { id: "macro-real-time-intelligence-stream-news", kind: "panel" },
  ] },
  "deepstate-frontlines": { name: "DeepStateMap 战线", consumers: [
    { id: "ukraine-frontline", kind: "layer" },
  ] },
  "ooni-measurements": { name: "OONI 网络审查测量", consumers: [
    { id: "network-interference-measurement", kind: "layer" },
  ] },
  "imf-portwatch": { name: "IMF PortWatch 港口", consumers: [
    { id: "port-vessels-in-harbor", kind: "layer" },
    { id: "port-disruption-events", kind: "layer" },
    { id: "macro-port-node-localization", kind: "panel" },
  ] },
  "digitraffic-trains": { name: "Digitraffic 列车定位", consumers: [
    { id: "finnish-trains-real-time", kind: "layer" },
    { id: "traffic-road-sensors", kind: "layer" },
  ] },
  "citybikes": { name: "CityBikes 共享单车", consumers: [
    { id: "bicycle-sharing", kind: "layer" },
  ] },
  "world-bank-data": { name: "World Bank 数据", consumers: [
    { id: "economic-and-production-country-thematic-maps-year-over", kind: "layer" },
    { id: "economic-panel-world-bank-macro", kind: "panel" },
    { id: "aerospace-ports-and-railways-wdi-index", kind: "panel" },
    { id: "transport-analysis-annual-transport", kind: "panel" },
    { id: "macro-population-change-and-per-capita-gdp", kind: "panel" },
    { id: "macro-living-conditions-comparison", kind: "panel" },
    { id: "production-agriculture-industry-productivity-annual-index", kind: "panel" },
    { id: "macro-global-regional-portrait", kind: "panel" },
    { id: "macro-same-period-comparison-and-multi-region-trends", kind: "panel" },
    { id: "macro-complete-economy-directory-and-income-screening", kind: "tool" },
    { id: "international-organizations-and-cooperation-mechanism-member-portrait", kind: "panel" },
  ] },
  "nasa-donki": { name: "NASA DONKI 太阳事件", consumers: [
    { id: "solar-event-historical-archive", kind: "panel" },
  ] },
  "noaa-swpc-solar-cycle": { name: "NOAA SWPC 太阳活动周期", consumers: [
    { id: "solar-activity-cycle-analysis", kind: "panel" },
  ] },
  "noaa-swpc-solar-wind": { name: "NOAA SWPC 实时太阳风", consumers: [
    { id: "real-time-solar-wind-observation-and-analysis", kind: "panel" },
  ] },
  "noaa-swpc-magnetic-field": { name: "NOAA SWPC 实时太阳磁场", consumers: [
    { id: "real-time-interplanetary-magnetic-field-analysis", kind: "panel" },
  ] },
  "nasa-omni": { name: "NASA OMNI 历史太阳风", consumers: [
    { id: "annual-solar-wind-and-high-speed-interval-analysis", kind: "panel" },
  ] },
  "nasa-power-day": { name: "NASA POWER 日辐照", consumers: [
    { id: "solar-insolation-and-historical-irradiance", kind: "panel" },
  ] },
  "celestrak": { name: "CelesTrak 卫星轨道", consumers: [
    { id: "orbital-spacecraft", kind: "layer" },
  ] },
  "the-space-devs": { name: "The Space Devs 发射计划", consumers: [
    { id: "upcoming-launches", kind: "layer" },
  ] },
  "fred": { name: "FRED 经济数据", consumers: [
    { id: "economic-panel-us-macro-indicators-nasdaq-composite-index", kind: "panel" },
  ] },
  "gadm-boundaries": { name: "GADM 行政区划", consumers: [
    { id: "administrative-division-inquiry", kind: "panel" },
  ] },
  "worldpop-population": { name: "WorldPop 人口栅格", consumers: [
    { id: "population-data-panel", kind: "panel" },
  ] },
  "us-census": { name: "US Census 人口普查", consumers: [
    { id: "american-census-panel", kind: "panel" },
  ] },
  "ghsl-settlements": { name: "GHSL 全球人居栅格", consumers: [
    { id: "population-and-built-up-area-data", kind: "panel" },
  ] },
  "arcgis-active-cyclones": { name: "活跃气旋 ArcGIS", consumers: [
    { id: "active-cyclones", kind: "layer" },
  ] },
  "emodnet-argo": { name: "Argo 海洋浮标 (EMODnet)", consumers: [
    { id: "argo-float-panel", kind: "panel" },
  ] },
  "usgs-hydrology": { name: "USGS NWIS 水文", consumers: [
    { id: "hydrological-monitoring-panel", kind: "panel" },
  ] },
  "gbif-biodiversity": { name: "GBIF 生物多样性", consumers: [
    { id: "biodiversity-panel", kind: "panel" },
    { id: "categorized-browsing-and-drilling-biodiversity-panel", kind: "panel" },
    { id: "iucn-red-list-badge-biodiversity-panel-via-gbif", kind: "panel" },
    { id: "species-images-and-licenses-biodiversity-panel", kind: "panel" },
    { id: "occurrence-record-facet-statistics-biodiversity-panel", kind: "panel" },
    { id: "observation-density-tile-layer-gbif-density-map", kind: "layer" },
    { id: "right-click-nearby-species-query", kind: "tool" },
  ] },
  "gbif-redlist": { name: "GBIF 红色名录等级", consumers: [
    { id: "iucn-threatened-badge-biodiversity-panel", kind: "panel" },
  ] },
  "gbif-media": { name: "GBIF 物种媒体", consumers: [
    { id: "species-images-biodiversity-panel", kind: "panel" },
  ] },
  "gbif-occurrence-facets": { name: "GBIF 出现记录分面", consumers: [
    { id: "distribution-statistics-biodiversity-panel", kind: "panel" },
  ] },
  "gbif-density-tiles": { name: "GBIF 密度瓦片", consumers: [
    { id: "gbif-observation-density-layer", kind: "layer" },
  ] },
  "obis-occurrences": { name: "OBIS 海洋出现记录", consumers: [
    { id: "biodiversity-panel-marine-obis-subpage-occurrence-record-search", kind: "panel" },
  ] },
  "inat-observations": { name: "iNaturalist 公民科学观测", consumers: [
    { id: "biodiversity-panel-citizen-science-inat-subpage-observation-search", kind: "panel" },
  ] },
  "inat-distribution": { name: "iNaturalist 类群分布", consumers: [
    { id: "biological-panel-overview-home-taxon-distribution-bar-chart", kind: "panel" },
  ] },
  "worms-register": { name: "WoRMS 海洋名录", consumers: [
    { id: "biological-panel-obis-subpage-scientific-name-status-verification", kind: "panel" },
  ] },
  "unlocode": { name: "UNECE UN/LOCODE 代码表", consumers: [
    { id: "port-and-city-code-lookup", kind: "panel" },
  ] },
  "awc-weather": { name: "AWC 航空气象", consumers: [
    { id: "airport-metar-taf", kind: "panel" },
  ] },
  "eurocontrol-airports": { name: "EUROCONTROL 机场运行量", consumers: [
    { id: "airport-operations-statistics", kind: "panel" },
  ] },
  "ucdp-events": { name: "UCDP 冲突事件库", consumers: [
    { id: "conflict-history-lookup", kind: "panel" },
  ] },
  "digitraffic-ais": { name: "Digitraffic 芬兰 AIS", consumers: [
    { id: "finnish-ship-ais", kind: "layer" },
  ] },
  "noaa-ndbc": { name: "NOAA NDBC 浮标站", consumers: [
    { id: "ocean-buoy-observations", kind: "panel" },
  ] },
  "eurostat": { name: "Eurostat 统计 API", consumers: [
    { id: "european-port-statistics", kind: "panel" },
  ] },
  "unctad-connectivity": { name: "UNCTADstat 连通性指数", consumers: [
    { id: "maritime-connectivity-panel", kind: "panel" },
  ] },
  "aisstream": { name: "AIS 数据流 (AISStream)", consumers: [
    { id: "ship-ais", kind: "layer" },
    { id: "macro-real-time-situation-global-ship-count", kind: "panel" },
  ] },
  "maptiler": { name: "MapTiler 地形/影像", consumers: [
    { id: "maptiler-basemaps", kind: "basemap" },
    { id: "terrain-contour", kind: "layer" },
  ] },
  "openaq": { name: "OpenAQ 空气质量", consumers: [
    { id: "measured-air-quality-panel", kind: "panel" },
  ] },
  "opencage": { name: "OpenCage 地理编码", consumers: [
    { id: "location-search-and-reverse-coding", kind: "tool" },
  ] },
  "geonames": { name: "GeoNames 全球地名", consumers: [
    { id: "location-search", kind: "tool" },
    { id: "nearby-settlements-and-place-name-details", kind: "panel" },
  ] },
  "adsbdb-aircraft": { name: "adsbdb 航空器资料", consumers: [
    { id: "aircraft", kind: "panel" },
  ] },
  "ourairports": { name: "OurAirports 机场数据", consumers: [
    { id: "global-airports", kind: "layer" },
  ] },
  "ourairports-navaids": { name: "OurAirports 导航设施", consumers: [
    { id: "vor-dme-ndb-search-and-location", kind: "panel" },
    { id: "global-navigation-aids-beacons", kind: "layer" },
  ] },
  "eurostat-airports": { name: "Eurostat 机场统计", consumers: [
    { id: "airport-monthly-passenger-and-cargo-traffic-and-commercial", kind: "panel" },
  ] },
  "eurostat-ports": { name: "Eurostat 港口季度统计", consumers: [
    { id: "port-quarterly-teu-and-vessel-calls", kind: "panel" },
  ] },
  "unctad-fleet": { name: "UNCTAD 商船队", consumers: [
    { id: "number-and-tonnage-of-registered-merchant-ships", kind: "panel" },
  ] },
  "unctad-port-performance": { name: "UNCTAD 在港绩效", consumers: [
    { id: "annual-median-time-in-port-for-economies", kind: "panel" },
  ] },
  "nga-ports": { name: "NGA 世界港口索引", consumers: [
    { id: "global-ports", kind: "layer" },
  ] },
  "ovapi-transit": { name: "OVAPI 荷兰公交", consumers: [
    { id: "real-time-position-of-dutch-public-transport", kind: "layer" },
  ] },
  "digitraffic-road-sensors": { name: "Digitraffic 道路传感器", consumers: [
    { id: "traffic-road-sensors", kind: "layer" },
  ] },
  "open-meteo-air-quality": { name: "Open-Meteo 空气质量", consumers: [
    { id: "air-quality", kind: "layer" },
  ] },
  "open-meteo-flood": { name: "Open-Meteo 洪水", consumers: [
    { id: "river-flow-and-flood-analysis", kind: "tool" },
  ] },
  "noaa-tides": { name: "NOAA 潮汐", consumers: [
    { id: "tide-stations-and-tide-observations", kind: "panel" },
  ] },
  "live-cloud-maps": { name: "Live Cloud Maps 全球云图", consumers: [
    { id: "cesium-cloud-layer", kind: "layer" },
  ] },
  "open-meteo-elevation": { name: "Open-Meteo 高程", consumers: [
    { id: "site-analysis-slope-aspect-earthwork", kind: "tool" },
    { id: "region-elevation-export-and-terrain-profile", kind: "tool" },
  ] },
  "aws-terrarium": { name: "AWS Terrarium 地形", consumers: [
    { id: "3d-terrain", kind: "layer" },
    { id: "cesium-flight-simulation-terrain-rollback", kind: "tool" },
    { id: "disaster-simulation-terrain-calculation", kind: "tool" },
  ] },
  "mapterhorn": { name: "Mapterhorn 地形", consumers: [
    { id: "disaster-simulation-terrain-calculation", kind: "tool" },
    { id: "cesium-flight-simulation-terrain-check", kind: "tool" },
  ] },
  "macrostrat": { name: "Macrostrat 地质", consumers: [
    { id: "geological-map", kind: "layer" },
    { id: "geological-query-at-location", kind: "tool" },
  ] },
  "natural-earth": { name: "Natural Earth 地理数据", consumers: [
    { id: "country-boundaries-and-physical-geography", kind: "layer" },
    { id: "macro-workspace-map", kind: "panel" },
  ] },
  "wikidata": { name: "Wikidata 结构化数据", consumers: [
    { id: "aviation-and-maritime-accidents", kind: "layer" },
  ] },
  "wikimedia-commons": { name: "Wikimedia Commons 在线照片", consumers: [
    { id: "browse-and-download-online-photos", kind: "panel" },
  ] },
  "osmand-photos": { name: "OsmAnd 照片索引", consumers: [
    { id: "browse-and-download-online-photos", kind: "panel" },
  ] },
  "plateau-buildings": { name: "PLATEAU 日本建筑", consumers: [
    { id: "plateau-japanese-buildings", kind: "layer" },
  ] },
  "us-treasury-fiscaldata": { name: "美国财政部 FiscalData", consumers: [
    { id: "economy-panel-us-fiscal-data", kind: "panel" },
  ] },
  "un-comtrade": { name: "UN Comtrade 贸易", consumers: [
    { id: "economy-panel-international-trade", kind: "panel" },
  ] },
  "uk-carbon-intensity": { name: "英国 Carbon Intensity", consumers: [
    { id: "uk-electricity-carbon-intensity", kind: "panel" },
  ] },
  "owid-energy": { name: "OWID 能源数据", consumers: [
    { id: "energy-statistics", kind: "panel" },
  ] },
  "wri-power-plants": { name: "WRI 全球发电厂", consumers: [
    { id: "global-power-plants", kind: "layer" },
  ] },
  "who-outbreaks": { name: "WHO 疾病暴发", consumers: [
    { id: "disease-outbreaks", kind: "layer" },
    { id: "macro-risks-disease-reports", kind: "panel" },
    { id: "macro-live-feed-health", kind: "panel" },
  ] },
  "opensanctions-ofac": { name: "OpenSanctions OFAC", consumers: [
    { id: "sanctions-list-search", kind: "tool" },
  ] },
  "median-monitor": { name: "Median Monitor 台湾空情", consumers: [
    { id: "taiwan-air-activity-reports", kind: "layer" },
  ] },
  "element84-stac": { name: "Element84 Sentinel STAC", consumers: [
    { id: "sentinel-imagery-search", kind: "panel" },
  ] },
  "inpe-cbers": { name: "INPE CBERS STAC", consumers: [
    { id: "cbers-imagery-search", kind: "panel" },
  ] },
  "vantor-disaster-imagery": { name: "Vantor 开放灾害影像", consumers: [
    { id: "open-disaster-imagery", kind: "layer" },
  ] },
  "kiwisdr": { name: "KiwiSDR 接收站目录", consumers: [
    { id: "hf-receiver", kind: "panel" },
  ] },
  "openstreetmap-tiles": { name: "OpenStreetMap 官方瓦片", consumers: [
    { id: "openstreetmap-standard", kind: "basemap" },
  ] },
  "esri-wayback": { name: "Esri Wayback 历史影像", consumers: [
    { id: "historical-satellite-imagery", kind: "basemap" },
  ] },
  "openweather-tiles": { name: "OpenWeatherMap 气象瓦片", consumers: [
    { id: "weather-tile-overlay", kind: "layer" },
  ] },
  "acled-events": { name: "ACLED 冲突事件", consumers: [
    { id: "armed-conflict-events", kind: "layer" },
    { id: "macro-risk-conflict-events", kind: "panel" },
  ] },
  "reliefweb": { name: "ReliefWeb 灾害目录", consumers: [
    { id: "humanitarian-disasters", kind: "layer" },
  ] },
  "eia-energy": { name: "EIA 能源数据", consumers: [
    { id: "energy-prices-and-power-statistics", kind: "panel" },
  ] },
  "bing-maps": { name: "Bing Maps 卫星影像", consumers: [
    { id: "bing-satellite-basemap", kind: "basemap" },
  ] },
  "tomtom-traffic": { name: "TomTom 交通", consumers: [
    { id: "traffic-congestion-and-accidents", kind: "layer" },
  ] },
  "transitland": { name: "Transitland 公交", consumers: [
    { id: "global-public-transport-search", kind: "panel" },
  ] },
  "mapillary": { name: "Mapillary 街景", consumers: [
    { id: "street-view-coverage-and-browsing", kind: "layer" },
  ] },
  "nvd": { name: "NVD 漏洞数据库", consumers: [
    { id: "recon-vulnerability-search", kind: "tool" },
    { id: "macro-real-time-intelligence-stream-vulnerability-threats", kind: "panel" },
  ] },
  "cisa-kev": { name: "CISA 已知被利用漏洞 KEV", consumers: [
    { id: "cyber-threat-posture-kev-directory", kind: "panel" },
    { id: "macro-real-time-intelligence-stream-vulnerability-threats", kind: "panel" },
  ] },
  "abusech-botnet": { name: "abuse.ch 僵尸网络 C2", consumers: [
    { id: "botnet-c2-layer", kind: "layer" },
  ] },
  "tianditu-boundaries": { name: "天地图行政边界", consumers: [
    { id: "administrative-boundaries", kind: "layer" },
    { id: "satellite-imagery-basemap-domestic-gcj-02-offset", kind: "basemap" },
  ] },
  "opensky-oauth": { name: "OpenSky 到离港 OAuth", consumers: [
    { id: "airport-departures-and-arrivals", kind: "panel" },
  ] },
  "shoutcast": { name: "Shoutcast 电台目录", consumers: [
    { id: "radio", kind: "panel" },
  ] },
  "eox-sentinel-cesium": { name: "EOX Sentinel-2 2024 Cesium", consumers: [
    { id: "cesium-combined-satellite-basemap", kind: "basemap" },
  ] },
  "marine-regions": { name: "Marine Regions 海上边界", consumers: [
    { id: "maritime-boundary-eez", kind: "layer" },
  ] },
  "openinframap": { name: "OpenInfraMap 基础设施", consumers: [
    { id: "electric-grid-pipelines-and-infrastructure", kind: "layer" },
  ] },
  "openrailwaymap": { name: "OpenRailwayMap 铁路", consumers: [
    { id: "railway-network", kind: "layer" },
  ] },
  "openseamap": { name: "OpenSeaMap 海图", consumers: [
    { id: "nautical-charts-and-beacons", kind: "layer" },
  ] },
  "osm2world": { name: "OSM2World 三维建筑", consumers: [
    { id: "osm2world-central-european-buildings", kind: "layer" },
  ] },
  "osm-3d-repository": { name: "OSM 3D Model Repository", consumers: [
    { id: "osm-3d-models", kind: "layer" },
  ] },
  "nasa-power-climate": { name: "NASA POWER 气候资源", consumers: [
    { id: "renewable-energy-resource-query", kind: "panel" },
  ] },
  "global-solar-atlas": { name: "Global Solar Atlas 太阳能", consumers: [
    { id: "renewable-energy-resource-query", kind: "panel" },
  ] },
  "ioda-outages": { name: "IODA 网络中断", consumers: [
    { id: "network-outage-events", kind: "layer" },
    { id: "macro-real-time-intelligence-stream-disconnected", kind: "panel" },
  ] },
  "tfl-cameras": { name: "TfL 伦敦交通摄像头", consumers: [
    { id: "public-cameras", kind: "layer" },
  ] },
  "wsdot-cameras": { name: "WSDOT 华盛顿摄像头", consumers: [
    { id: "public-cameras", kind: "layer" },
  ] },
  "singapore-cameras": { name: "新加坡交通摄像头", consumers: [
    { id: "public-cameras", kind: "layer" },
  ] },
  "ndw-cameras": { name: "NDW 荷兰摄像头", consumers: [
    { id: "public-cameras", kind: "layer" },
  ] },
  "taiwan-cameras": { name: "台湾公路摄像头", consumers: [
    { id: "public-cameras", kind: "layer" },
  ] },
  "nzta-cameras": { name: "NZTA 新西兰摄像头", consumers: [
    { id: "public-cameras", kind: "layer" },
  ] },
  "odot-cameras": { name: "ODOT 俄勒冈摄像头", consumers: [
    { id: "public-cameras", kind: "layer" },
  ] },
  "hong-kong-cameras": { name: "香港交通摄像头", consumers: [
    { id: "public-cameras", kind: "layer" },
  ] },
  "caltrans-cameras": { name: "Caltrans 加州摄像头", consumers: [
    { id: "public-cameras", kind: "layer" },
  ] },
  "nsw-cameras": { name: "NSW 澳大利亚摄像头", consumers: [
    { id: "public-cameras", kind: "layer" },
  ] },
  "ontario-cameras": { name: "Ontario 加拿大摄像头", consumers: [
    { id: "public-cameras", kind: "layer" },
  ] },
  "drivebc-cameras": { name: "DriveBC 加拿大摄像头", consumers: [
    { id: "public-cameras", kind: "layer" },
  ] },
  "calgary-cameras": { name: "Calgary 加拿大摄像头", consumers: [
    { id: "public-cameras", kind: "layer" },
  ] },
};

const RECEIVER_CONSUMERS: Record<string, ConsumerRef> = {
  "local-adsb": { id: "local-sdr-ads-b", kind: "layer" },
  "local-ais": { id: "local-ais-receiver", kind: "layer" },
};

export const SERVICE_CONSUMERS: Record<string, ServiceConsumer[]> = Object.fromEntries(
  Object.values(SERVICE_TOPOLOGY).map(({ name, consumers }) => [
    name, consumers.map(({ id, kind }) => ({ label: SERVICE_CONSUMER_TEXT[id]["zh-CN"], kind })),
  ]),
);

export function consumersForService(name: string): ServiceConsumer[] {
  const receiver = name.startsWith("本地 ADS-B · ") ? RECEIVER_CONSUMERS["local-adsb"]
    : name.startsWith("本地 AIS · ") ? RECEIVER_CONSUMERS["local-ais"] : undefined;
  if (receiver) return [{ label: SERVICE_CONSUMER_TEXT[receiver.id]["zh-CN"], kind: receiver.kind }];
  return SERVICE_CONSUMERS[name] ?? [];
}

export function localizedServiceConsumers(
  service: { id: string; label_id?: string },
  language: Language,
): ServiceConsumer[] {
  const receiver = service.label_id ? RECEIVER_CONSUMERS[service.label_id] : undefined;
  const refs = receiver ? [receiver] : SERVICE_TOPOLOGY[service.id]?.consumers ?? [];
  return refs.map(({ id, kind }) => ({ id, kind, label: SERVICE_CONSUMER_TEXT[id][language] }));
}
