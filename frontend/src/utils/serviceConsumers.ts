/**
 * 逐个外部信源 → 前端具体消费方（图层/底图/面板/工具）的登记表。
 *
 * 手工核实，来源是本项目后端各路由文件里对应的 host 字面量 + 前端
 * layerRegistry.ts/FeatureLayers.tsx/OsintRasterLayers.tsx 里的 endpoint→layer id
 * 映射表——不是自动推断。key 必须和 backend/app/api/v1/status.py 里 `_services()`
 * 的展示名逐字一致（见 statusCategories.ts 的 Svc.name）；找不到 key 的信源
 * 在拓扑图里就单独显示成一个没有连线的孤立节点，不臆造消费方。
 */

export interface ServiceConsumer {
  label: string;
  kind: "layer" | "basemap" | "panel" | "tool";
}

export const SERVICE_CONSUMERS: Record<string, ServiceConsumer[]> = {
  "Open-Meteo 气象": [
    { label: "风场", kind: "layer" }, { label: "温度", kind: "layer" },
    { label: "降水", kind: "layer" }, { label: "云量", kind: "layer" }, { label: "气压", kind: "layer" },
    { label: "灾害推演气象增强", kind: "tool" },
  ],
  "RainViewer 雷达": [{ label: "降水雷达", kind: "layer" }],
  "GDACS 灾害/台风": [{ label: "全球灾害警报(内部聚合)", kind: "tool" }],
  "USGS 地震": [{ label: "地震", kind: "layer" }],
  "Smithsonian 火山": [{ label: "火山", kind: "layer" }],
  "adsb.lol 军机": [{ label: "军用航空器", kind: "layer" }],
  "OpenSky 航班": [{ label: "航班", kind: "layer" }],
  "TeleGeography 海缆": [{ label: "海底光缆", kind: "layer" }],
  "NASA GIBS 卫星": [{ label: "卫星影像(MODIS)", kind: "layer" }, { label: "海冰/夜光等 GIBS 系列图层", kind: "layer" }],
  "Nominatim 搜索": [{ label: "地名/坐标搜索框", kind: "tool" }],
  "CARTO 底图": [{ label: "暗色/亮色/巡游矢量底图", kind: "basemap" }],
  "Open-Meteo 历史归档": [{ label: "灾害推演气象增强(历史场景)", kind: "tool" }],
  "Open-Meteo 海洋浪高": [{ label: "海流", kind: "layer" }, { label: "波浪", kind: "layer" }],
  "NWS 气象预警": [{ label: "天气预警(美NWS)", kind: "layer" }],
  "NASA EONET 自然事件": [{ label: "自然事件", kind: "layer" }],
  "NASA FIRMS 火点": [{ label: "活动火点(FIRMS)", kind: "layer" }],
  "Overpass API (OSM)": [
    { label: "空间查询工具", kind: "tool" }, { label: "立体路网", kind: "layer" },
    { label: "建筑物(三维)", kind: "layer" }, { label: "灾害范围(OSM)", kind: "layer" },
    { label: "灾害推演人口/设施暴露分析", kind: "tool" },
  ],
  "OSRM 路由": [{ label: "路线规划工具", kind: "tool" }],
  "RDAP 注册信息": [{ label: "RECON 工具箱(WHOIS)", kind: "tool" }],
  "IP 地理定位 (ipwho.is)": [{ label: "RECON 工具箱(IP定位)", kind: "tool" }],
  "Esri 世界影像": [{ label: "卫星影像/地形晕渲底图(Esri)", kind: "basemap" }],
  "EOX Sentinel-2 无云底图": [{ label: "卫星影像·无云合成底图", kind: "basemap" }],
  "日本国土地理院底图": [{ label: "日本·淡色地图/航空写真底图", kind: "basemap" }],
  "airplanes.live 全量ADS-B": [{ label: "航班(增强数据源)", kind: "layer" }],
  "VATSIM 网络数据": [{ label: "ATC 面板(管制员/席位)", kind: "panel" }],
  "LiveATC 音频流": [{ label: "ATC 面板(实时管制音频)", kind: "panel" }],
  "Radio-Browser 电台目录": [{ label: "广播电台", kind: "layer" }],
  "iptv-org 频道目录": [{ label: "广电面板(电视频道)", kind: "panel" }],
  "GDELT 事件数据库": [{ label: "全球新闻热点", kind: "layer" }],
  "DeepStateMap 战线": [{ label: "乌克兰战线", kind: "layer" }],
  "OONI 网络审查测量": [{ label: "网络干预测量", kind: "layer" }],
  "IMF PortWatch 港口": [{ label: "港口在港船舶", kind: "layer" }, { label: "港口中断事件", kind: "layer" }],
  "Digitraffic 列车定位": [{ label: "芬兰列车(实时)", kind: "layer" }, { label: "道路交通传感器", kind: "layer" }],
  "CityBikes 共享单车": [{ label: "共享单车", kind: "layer" }],
  "World Bank 数据": [{ label: "经济面板(世界银行宏观)", kind: "panel" }],
  "CelesTrak 卫星轨道": [{ label: "在轨航天器", kind: "layer" }],
  "The Space Devs 发射计划": [{ label: "近期发射计划", kind: "layer" }],
  "FRED 经济数据": [{ label: "经济面板(美国宏观指标)", kind: "panel" }],
};
