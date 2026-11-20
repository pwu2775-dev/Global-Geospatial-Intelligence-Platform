/** 图层控制面板 — 可折叠图层树（QGIS/ArcGIS 风格） */

import TaiwanAdizPanel from "./TaiwanAdizPanel";
import GeoSatPanel from "./GeoSatPanel";
import HypsometricPanel from "./HypsometricPanel";
import RainPathPanel from "./RainPathPanel";
import { useEffect, useState } from "react";
import { useMapStore } from "../../store/mapStore";
import { useBioStore } from "../../store/bioStore";
import { useMapLayers } from "../../hooks/useMapLayers";
import GridStylePanel from "./GridStylePanel";
import { useLayerStatusStore, type LayerStatus } from "../../store/layerStatusStore";
import { freshnessOf } from "../../utils/layerFreshness";
import { layerMatchesQuery } from "../../utils/layerSearch";
import { requirementDisplayZoom, requirementNotices, requirementZoomBucket } from "../../utils/layerRequirements";

// 分组显示顺序
const GROUP_ORDER = ["Real-time", "Road", "Conflict", "Military", "Space", "Weather", "OSINT", "Broadcast", "Biology", "Energy", "Research", "Strategic", "Routes", "Infrastructure", "Boundaries", "Terrain", "Environment", "Grid", "Annotations"];

// 卫星类别（多选）
const SAT_GROUPS: { id: string; name: string }[] = [
  { id: "stations", name: "空间站" },
  { id: "weather", name: "气象卫星" },
  { id: "gnss", name: "导航 GNSS" },
  { id: "beidou", name: "北斗" },
  { id: "galileo", name: "伽利略" },
  { id: "starlink", name: "星链" },
  { id: "science", name: "科学卫星" },
  { id: "geo", name: "地球同步" },
  { id: "resource", name: "对地观测" },
];

// 航天器显示/选中样式
const SAT_STYLES = [{ id: "bracket", name: "角框" }, { id: "dot", name: "圆点" }, { id: "cross", name: "十字" }];
const SAT_SEL_STYLES = [{ id: "bracket", name: "角框" }, { id: "ring", name: "圆环" }, { id: "crosshair", name: "准星" }];

// 图层中文名称映射（状态栏亦复用此表展示异常图层名）
export const LAYER_ZH: Record<string, { name: string; desc: string }> = {
  "aircraft":              { name: "航班",   desc: "ADS-B 实时位置" },
  "aircraft-local":        { name: "本地 SDR ADS-B", desc: "用户配置的局域网接收机 · 航空 → 本地 SDR 设置连接" },
  "ships-local":           { name: "本地 AIS 接收机", desc: "用户配置的局域网 AIS · 海事 → 本地 AIS 设置连接" },
  "ships":                 { name: "船舶",   desc: "AIS 实时船位" },
  "weather-wind":          { name: "风场",   desc: "10m 高度风场粒子" },
  "weather-temperature":   { name: "温度",   desc: "2m 气温分布" },
  "weather-precipitation": { name: "降水",   desc: "降水强度" },
  "weather-clouds":        { name: "云量",   desc: "云覆盖率" },
  "weather-cyclones":      { name: "台风/飓风", desc: "路径+预报锥+强度" },
  "weather-ocean-current": { name: "海流", desc: "海流粒子流场动画(Open-Meteo)" },
  "weather-waves":         { name: "波浪", desc: "浪高着色+传播方向动画(Open-Meteo)" },
  "weather-sea-ice":       { name: "海冰", desc: "两极海冰浓度(NASA GIBS/AMSR2)" },
  "weather-tides":         { name: "潮汐", desc: "NOAA 验潮站实时水位+高低潮(美国)" },
  "weather-pressure":      { name: "气压",   desc: "海平面气压" },
  "infrastructure-airports":{ name: "机场",  desc: "全球约7万机场·放大显跑道" },
  "infrastructure-airspace":{ name: "航空空域区划", desc: "全球FIR/UIR飞行情报区" },
  "infrastructure-navaids": { name: "航空导航设施", desc: "全球VOR/DME/NDB/TACAN·约1.1万·参考数据" },
  "infrastructure-waypoints": { name: "航空航点", desc: "美国航路航点(FAA CIFP)·约3.2万·需先在本地数据下载" },
  "infrastructure-ports":  { name: "港口",   desc: "全球约3800港·NGA WPI" },
  "infrastructure-railways":{ name: "铁路网", desc: "OpenRailwayMap" },
  "infrastructure-seamarks":{ name: "航海标记", desc: "OpenSeaMap" },
  "infrastructure-buildings":{ name: "建筑物(三维)", desc: "OSM 建筑轮廓·拉伸·放大到街区显示" },
  "infrastructure-roads-3d": { name: "立体路网", desc: "OSM 桥梁/高架/隧道按估算高度立体显示·deck.gl叠加·放大到城区显示" },
  "osint-satellite":       { name: "卫星影像(MODIS)", desc: "NASA GIBS 真彩" },
  "osint-fires":           { name: "活动火点", desc: "VIIRS 热异常" },
  "osint-radar":           { name: "降水雷达", desc: "RainViewer 近实时" },
  "osint-quakes":          { name: "地震", desc: "USGS 24 小时" },
  "osint-volcanoes":       { name: "火山", desc: "史密森尼全新世火山" },
  "osint-gdelt":           { name: "全球新闻热点", desc: "GDELT 地理新闻事件(24h)" },
  "osint-airquality":      { name: "空气质量", desc: "PM2.5/US AQI·主要城市(Open-Meteo)" },
  "osint-cyber":           { name: "僵尸网络C2", desc: "abuse.ch 活跃C2服务器·已定位" },
  "weather-geosat":        { name: "静止卫星云图", desc: "GOES-East/West · Himawari-9 · 真彩/可见光/红外/气团 · 10 分钟一帧可播放 · NASA GIBS(约1小时延迟)" },
  "osint-air-accidents":   { name: "航空事故记录", desc: "Wikidata 知名航空事故（含日期与遇难人数）·非官方数据库，不代表全部事故·圆点按遇难人数分级" },
  "osint-marine-casualties": { name: "海难记录", desc: "Wikidata 知名海事灾难/沉船（含日期与遇难人数）·非官方数据库，不代表全部事故·圆点按遇难人数分级" },
  "osint-taiwan-adiz":     { name: "台海周边军事活动", desc: "台湾国防部每日通报·解放军机舰/气球活动区域与防空识别区·示意图非实测" },
  "osint-ooni":            { name: "网络干预测量", desc: "OONI 国家级异常与已确认测量聚合" },
  "weather-alerts":        { name: "天气预警(美NWS)", desc: "官方活跃预警·仅美国" },
  "space-aurora":          { name: "极光带", desc: "NOAA SWPC OVATION 预报" },
  "osint-cctv":            { name: "监控画面", desc: "交通局快照(TfL/WSDOT/LTA/NDW/THB/NZTA/ODOT/MiDrive/香港运输署/Caltrans/澳洲NSW/安大略511/DriveBC/卡尔加里)+全球核实公开直播摄像头" },
  "osint-outages":         { name: "互联网中断", desc: "IODA 断网事件(24h)" },
  "osint-telegram":        { name: "Telegram情报", desc: "公开频道地理解析+风险评分" },
  "osint-eonet":           { name: "自然事件", desc: "NASA EONET·野火/风暴/火山/冰山" },
  "osint-firms":           { name: "活动火点(FIRMS)", desc: "VIIRS近实时热异常·需免费密钥" },
  "osint-recon":           { name: "RECON定位结果", desc: "网络情报查询落图 pin(DNS/IP情报/WHOIS)" },
  "routes-chokepoints":    { name: "海运要冲", desc: "战略海峡+实时AIS船数" },
  "broadcast-radio":       { name: "广播电台", desc: "全球电台点·点击收听(Radio-Browser)" },
  "broadcast-hfsdr":       { name: "短波接收站", desc: "全球KiwiSDR短波接收机·点击远程调谐" },
  "conflict-events":       { name: "武装冲突事件", desc: "ACLED战斗/爆炸/抗议·含伤亡(需免费凭据)" },
  "osint-humanitarian":    { name: "人道主义危机", desc: "ReliefWeb联合国灾害通报(需免费appname)" },
  "osint-outbreaks":       { name: "疾病暴发", desc: "WHO疫情通报·按国名解析落图" },
  "osint-disaster-extents":{ name: "灾害范围(OSM)", desc: "社区制图damage标注·非官方边界·免密钥" },
  "osint-sentinel2-scenes": { name: "Sentinel-2 场景足迹", desc: "逐场景采集日期与云量·分析面板检索" },
  "osint-cbers4a-scenes": { name: "CBERS-4A 场景足迹", desc: "中巴资源卫星2m分辨率·覆盖南美洲·分析面板检索" },
  "osint-vantor-events": { name: "Vantor 灾害事件影像", desc: "原Maxar开放数据·0.3~0.8m·策展式事件目录(非全球检索)·CC BY-NC 4.0" },
  "osint-mapillary": { name: "Mapillary 街景覆盖", desc: "众包街景影像·点击查看·CC BY-SA 4.0·需 VITE_MAPILLARY_API_KEY" },
  "osint-3dmr": { name: "3DMR 三维模型", desc: "众包三维模型·点击加载·全球稀疏点位·3dmr.eu" },
  "osint-plateau": { name: "PLATEAU 日本三维建筑", desc: "日本国土交通省三维城市模型·仅日本·LOD1 为无纹理体量" },
  "osint-osm2world": { name: "OSM2World 三维瓦片", desc: "OSM 生成的三维瓦片·覆盖范围仅中欧（约 5.6–16.9°E, 45.1–55.8°N）" },
  "transport-ports":       { name: "港口在港船舶", desc: "PortWatch卫星AIS·全球2000+港·日级估算" },
  "transit-nl":            { name: "荷兰公交车辆(实时)", desc: "OVapi GTFS-RT·列车/地铁/电车/公交·30s刷新" },
  "trains-fi":             { name: "芬兰列车(实时)", desc: "Digitraffic·行车控制系统级位置·30s刷新" },
  "road-tms":              { name: "道路交通传感器", desc: "芬兰TMS·车速/流量·120s刷新" },
  "road-congestion":       { name: "道路拥堵流量", desc: "TomTom 矢量瓦片·按路段拥堵比着色·需 TOMTOM_API_KEY" },
  "road-incidents":        { name: "交通事故/施工", desc: "TomTom 事故/施工/封路检索·需 TOMTOM_API_KEY" },
  "road-signals":          { name: "红绿灯位置", desc: "OSM 标注·仅位置非实时相位·z14+ 显示" },
  "transport-disruptions": { name: "港口中断事件", desc: "PortWatch气旋/洪水事件·按警报级别着色" },
  "transport-bikeshare":   { name: "共享单车", desc: "全球800+运营商·点击下钻实时站点可用车辆" },
  "geology-macrostrat":    { name: "全球地质图", desc: "Macrostrat基岩单元·标准地质配色·配合右栏地层柱" },
  "night-lights":          { name: "夜光/光污染", desc: "Black Marble城市灯光·年度合成·观星参考" },
  "astro-subpoints":       { name: "天体星下点", desc: "太阳/月亮正下位置·本地历算·实时" },
  "osint-population":      { name: "人口密度", desc: "NASA SEDAC 全球人口栅格" },
  "osint-landcover":       { name: "地表覆盖", desc: "MODIS 土地覆盖分类(NASA GIBS)" },
  "osint-ndvi":            { name: "植被指数 NDVI", desc: "MODIS 8日合成·反映植被覆盖/长势" },
  "bio-gbif-density":      { name: "GBIF 观测密度", desc: "api.gbif.org/v2/map 免密钥瓦片·生物面板选中的分类自动参数化（未选中=全部物种）·显示的是记录数密度非物种丰富度" },
  "osint-landcover-10m":   { name: "地表覆盖 10m(含农作物)", desc: "Sentinel-2 10m·含耕地/林地/草地等11类" },
  "strategic-cables":      { name: "海底光缆", desc: "全球海缆路由" },
  "strategic-datacenters": { name: "数据中心", desc: "超大规模云区域" },
  "strategic-nuclear":     { name: "核电站", desc: "主要核电站" },
  "strategic-oil":         { name: "油田", desc: "主要油田" },
  "strategic-offshore":    { name: "海上平台", desc: "海上油气/钻井" },
  "strategic-special":     { name: "战略地下设施", desc: "地堡/种子库/福岛排放点" },
  "energy-wind":           { name: "风力发电场", desc: "主要风电" },
  "energy-solar":          { name: "太阳能电站", desc: "主要光伏" },
  "energy-thermal":        { name: "火力发电站", desc: "主要火电" },
  "energy-grid-lines":     { name: "输电线网", desc: "全球输电网·按电压着色(OpenInfraMap)" },
  "energy-grid-substations":{ name: "变电站", desc: "全球变电站(OpenInfraMap/OSM)" },
  "energy-grid-plants":    { name: "电厂(全量)", desc: "全部电厂/机组·按燃料分色(OpenInfraMap)" },
  "energy-pipelines":      { name: "油气管道", desc: "石油/天然气管道与设施(OpenInfraMap)" },
  "energy-live-power":     { name: "电力实时数据", desc: "美国精选40个平衡区域(EIA)+英国全国口径(Carbon Intensity)·负荷/发电构成·点击查看" },
  "infrastructure-telecom":{ name: "通信网络", desc: "通信线路与数据中心(OpenInfraMap)" },
  "infrastructure-water":  { name: "供水管网", desc: "供排水管道与处理厂(OpenInfraMap)" },
  "research-polar":        { name: "极地科考站", desc: "南极/北极" },
  "research-radio":        { name: "射电望远镜", desc: "天线阵/DSN" },
  "research-observatory":  { name: "光学天文台", desc: "大型望远镜" },
  "conflict-frontlines":   { name: "乌克兰战线", desc: "DeepStateMap 实时占领区" },
  "conflict-zones":        { name: "冲突区(静态/半静态)", desc: "全球冲突/紧张区·公开OSINT汇编" },
  "mil-aircraft":          { name: "军用航空器", desc: "公开 ADS-B 实时" },
  "mil-bases":             { name: "军事基地", desc: "公开资料整理" },
  "mil-nuclear":           { name: "军事核设施", desc: "公开资料整理" },
  "space-satellites":      { name: "在轨航天器", desc: "TLE/SGP4 实时推算" },
  "space-launch":          { name: "航天发射场", desc: "全球主要发射场" },
  "space-launch-events":   { name: "近期发射计划", desc: "未来发射事件时间线(Launch Library 2)" },
  "terrain-rainpath":      { name: "雨滴流向", desc: "右键地图任意点·雨滴沿地形最陡下降方向流到哪里·沿途河名与行政区(DEM推算)" },
  "terrain-hypsometric":   { name: "分层设色地形", desc: "按海拔着色的色带(低地绿→高山白)·与地表覆盖/NDVI/卫星真彩/云图互斥" },
  "terrain-hillshade":     { name: "地形阴影", desc: "晕渲(立体层级感)" },
  "terrain-3d":            { name: "三维地形", desc: "高程立体起伏" },
  "terrain-contours":      { name: "等高线", desc: "高程等值线" },
  "routes-air":            { name: "航空航线网", desc: "全球航线(OpenFlights)" },
  "weather-aviation-metar":  { name: "机场实测飞行类别", desc: "全球约 5,200 个 METAR 报站的实测飞行类别(VFR/MVFR/IFR/LIFR)·NOAA/NWS AWC·未给出类别的站不绘制，也不自行推算" },
  "weather-aviation-sigmet": { name: "全球 SIGMET 危险区", desc: "在效 SIGMET 危险区多边形(火山灰/雷暴/颠簸/积冰/热带气旋)·经 NOAA/NWS AWC 聚合·原始签发权属各 FIR 气象当局" },
  "routes-sea":            { name: "海运航线网", desc: "主要海运走廊" },
  "env-subsolar":          { name: "太阳直射点", desc: "此刻太阳位于天顶的位置·含未来24小时日下点轨迹·每30秒更新" },
  "env-terminator":        { name: "晨昏线", desc: "昼夜分界 / 晨昏区" },
  "grid-geo":              { name: "经纬网", desc: "经纬度网格·间距/格式/样式可调" },
  "grid-utm":              { name: "UTM/MGRS 分区", desc: "网格区划(GZD)·样式可调" },
  "grid-mgrs":             { name: "MGRS 网格", desc: "军用方格·级别/样式可调" },
  "grid-timezones":        { name: "时区区划", desc: "全球406个IANA时区·按当前UTC偏移分色+国际日期变更线(近似路径)" },
  "admin-countries":       { name: "国家边界", desc: "全球国界(Natural Earth)" },
  "admin-provinces":       { name: "省/州界", desc: "一级行政区(Natural Earth)" },
  "admin-disputed":        { name: "南海争议声索线", desc: "中立参考·经典九段线(标注声索方,非官方边界认定)·暂缺2023年新增台湾以东段·默认关闭" },
  "admin-eez":             { name: "海上边界(EEZ)", desc: "专属经济区边界线·基线/12海里/200海里/中间线/条约线/争议线·Marine Regions(VLIZ)·非官方法律认定" },
  "admin-tianditu-boundary": { name: "官方边界注记(天地图)", desc: "国家基础地理信息中心官方现行边界·非中立参考·需服务端配置TIANDITU_API_KEY" },
  "user-plot":             { name: "战术标绘", desc: "军标·路径·选区·文字标注·仅存于本机浏览器，可导入导出 GeoJSON" },
  "user-import":           { name: "导入数据", desc: "导入 GeoJSON / 路网等文件作为图层·可调整样式/按字段着色/查看属性·仅存于本机浏览器" },
  "user-pins":             { name: "我的图钉", desc: "右键菜单手动添加的标注点·仅存于本机浏览器" },
};

const GROUP_ZH: Record<string, string> = {
  "Real-time":      "实时数据",
  "Road":           "道路交通",
  "Conflict":       "冲突态势",
  "Military":       "军事情报",
  "Space":          "航天",
  "Weather":        "气象图层",
  "OSINT":          "OSINT 信源",
  "Broadcast":      "广播电视",
  "Energy":         "能源设施",
  "Research":       "科研设施",
  "Strategic":      "战略设施",
  "Infrastructure": "基础设施",
  "Boundaries":     "行政区划",
  "Routes":         "航线网络",
  "Terrain":        "地形地势",
  "Environment":    "环境天象",
  "Biology":        "自然生态",
  "Grid":           "坐标参考系",
  "Annotations":    "标注",
};

// 折叠状态持久化：76 个图层分 16 组，此前每次刷新都会全部重新展开，
// 面板瞬间铺满几百行——用户手动收起的分组理应留住。
const COLLAPSE_STORAGE_KEY = "ggip-layerpanel-collapsed";

function loadCollapsedGroups(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(COLLAPSE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch { return {}; }
}

// 这些栅格叠加层提供透明度调节
const OPACITY_LAYERS = new Set([
  "osint-satellite", "osint-fires", "osint-radar", "osint-population", "osint-landcover",
  "osint-ndvi", "osint-landcover-10m", "bio-gbif-density",
  "infrastructure-railways", "infrastructure-seamarks", "admin-eez",
]);
const DEFAULT_OPACITY: Record<string, number> = {
  "osint-satellite": 1.0, "osint-fires": 0.9, "osint-radar": 0.7, "osint-population": 0.75, "osint-landcover": 0.75,
  "osint-ndvi": 0.8, "osint-landcover-10m": 0.75, "bio-gbif-density": 0.85,
  "infrastructure-railways": 0.85, "infrastructure-seamarks": 0.9, "admin-eez": 0.9,
};

// ── 图层数据状态指示 ─────────────────────────────────────────────────────────
// 打开图层后什么都不显示时，用户需要知道究竟是信源挂了还是这里本来就没数据。
const STATE_UI: Record<LayerStatus["state"], { color: string; label: string }> = {
  loading: { color: "var(--text-muted)", label: "加载中" },
  ok:      { color: "var(--live)",       label: "正常" },
  empty:   { color: "var(--elevated)",   label: "无数据" },
  error:   { color: "var(--critical)",   label: "异常" },
};

function StatusDot({ st }: { st: LayerStatus }) {
  const ui = STATE_UI[st.state];
  return (
    <span
      title={st.message || ui.label}
      style={{
        width: 5, height: 5, flexShrink: 0, borderRadius: "50%",
        // error 与 empty 颜色相近（红/琥珀），色弱用户不易区分——error 额外加一圈
        // 描边做形状区分，不完全依赖颜色本身。loading 用呼吸效果区分于静态状态。
        background: ui.color,
        boxShadow: st.state === "error" ? `0 0 0 1.5px ${ui.color}33, 0 0 0 2.5px var(--bg-1)` : undefined,
        animation: st.state === "loading" ? "ggipPulse 1.2s ease-in-out infinite" : undefined,
      }}
    />
  );
}

/** 静态资料徽标：与图层名并排，一眼区分"实时观测"与"人工汇编的固定清单"。 */
function StaticBadge() {
  return (
    <span
      title="静态资料：人工汇编的固定清单，非实时观测，位置/状态未必反映当前实况"
      style={{
        fontSize: 8, fontWeight: 700, letterSpacing: "0.03em", lineHeight: 1.5,
        color: "var(--elevated)", border: "1px solid var(--elevated)",
        padding: "0 4px", flexShrink: 0,
      }}
    >
      静态
    </span>
  );
}

function StatusNote({ st }: { st: LayerStatus }) {
  // 只内联展示 error。「无要素」（empty）同样有提示行——但 empty 是轮询图层
  // 最常见的翻转态（视野里有目标↔没目标），内联会让整列上下跳动；
  // 其信息保留在状态点的悬停提示里（StatusDot title）。
  if (st.state !== "error") return null;
  const ui = STATE_UI[st.state];
  return (
    <div style={{
      display: "flex", alignItems: "flex-start", gap: 5, marginTop: 4,
      fontSize: 9, lineHeight: 1.5, color: ui.color,
      borderLeft: `2px solid ${ui.color}`, paddingLeft: 6,
    }}>
      <span>{st.message || ui.label}</span>
    </div>
  );
}

/** bio-gbif-density 展开区：当前参数化的分类 + 抽样偏差口径。 */
function BioDensityNote() {
  const taxon = useBioStore((s) => s.selectedTaxon);
  return (
    <div style={{ marginTop: 6, fontSize: 9, lineHeight: 1.65, color: "var(--text-3)" }}>
      <div>
        当前参数：
        {taxon
          ? <span style={{ color: "var(--text-1)" }}>{`taxonKey=${taxon.key}（${taxon.label}）`}</span>
          : <span style={{ color: "var(--text-1)" }}>全部物种（生物面板未选中分类）</span>}
      </div>
      <div style={{ marginTop: 3 }}>
        显示的是 GBIF 聚合的「出现记录数」密度：欧美/近岸/热门调查区记录偏多，
        「记录多」≠「物种多」。侧栏「生物」面板中选中分类会自动切换本图层。
      </div>
    </div>
  );
}

/** 图层前置条件提示：在打开开关前就告诉用户为什么可能没有数据。 */function RequirementNote({ layerId, projection, id }: { layerId: string; projection: string; id?: string }) {
  // 只有"需放大到 N 级"未满足时才订阅具体读数，其余缩放变化不重渲染（OPT-002）
  const zoom = useMapStore((s) => requirementDisplayZoom(layerId, s.zoom));
  const notices = requirementNotices(layerId, zoom, projection);
  if (!notices.length) return null;
  return (
    <div id={id} style={{ marginTop: 4, display: "flex", flexDirection: "column", gap: 2 }}>
      {notices.map((n, i) => {
        // blocked 复用面板既有的 empty 语义色，与 StatusNote 保持一致
        const color = n.level === "blocked" ? "var(--elevated)" : "var(--text-faint)";
        return (
          <div
            key={i}
            style={{
              fontSize: 9,
              lineHeight: 1.5,
              color,
              borderLeft: `2px solid ${color}`,
              paddingLeft: 6,
            }}
          >
            {n.text}
          </div>
        );
      })}
    </div>
  );
}

export default function LayerPanel() {
  useMapLayers();
  const layerStatusMap = useLayerStatusStore((s) => s.status);
  // 精确选择器：整库订阅会让面板在 cursor（每次鼠标移动）等瞬时字段变化时全树重渲染
  const availableLayers = useMapStore((s) => s.availableLayers);
  const activeLayerIds = useMapStore((s) => s.activeLayerIds);
  const toggleLayer = useMapStore((s) => s.toggleLayer);
  const layerOpacity = useMapStore((s) => s.layerOpacity);
  const setLayerOpacity = useMapStore((s) => s.setLayerOpacity);
  const satGroups = useMapStore((s) => s.satGroups);
  const setSatGroups = useMapStore((s) => s.setSatGroups);
  const satStyle = useMapStore((s) => s.satStyle);
  const setSatStyle = useMapStore((s) => s.setSatStyle);
  const satSelStyle = useMapStore((s) => s.satSelStyle);
  const setSatSelStyle = useMapStore((s) => s.setSatSelStyle);
  const satShowStems = useMapStore((s) => s.satShowStems);
  const setSatShowStems = useMapStore((s) => s.setSatShowStems);
  const satShowStemDistance = useMapStore((s) => s.satShowStemDistance);
  const setSatShowStemDistance = useMapStore((s) => s.setSatShowStemDistance);
  const acShowStems = useMapStore((s) => s.acShowStems);
  const roadLaneLines = useMapStore((s) => s.roadLaneLines);
  const setRoadLaneLines = useMapStore((s) => s.setRoadLaneLines);
  const roadCrosswalks = useMapStore((s) => s.roadCrosswalks);
  const setRoadCrosswalks = useMapStore((s) => s.setRoadCrosswalks);
  const setAcShowStems = useMapStore((s) => s.setAcShowStems);
  const acShowStemAlt = useMapStore((s) => s.acShowStemAlt);
  const setAcShowStemAlt = useMapStore((s) => s.setAcShowStemAlt);
  const terminatorNightFade = useMapStore((s) => s.terminatorNightFade);
  const setTerminatorNightFade = useMapStore((s) => s.setTerminatorNightFade);
  const terminatorFadeStrength = useMapStore((s) => s.terminatorFadeStrength);
  const setTerminatorFadeStrength = useMapStore((s) => s.setTerminatorFadeStrength);
  // 订阅阈值分档而非原始 zoom：手势结束不再整面板重渲染（OPT-002）；分档变化时再读当前值
  const zoomBucket = useMapStore((s) => requirementZoomBucket(s.zoom));
  const zoom = useMapStore.getState().zoom;
  void zoomBucket;
  const projection = useMapStore((s) => s.projection);
  const isGlobe = projection === "globe";
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>(loadCollapsedGroups);
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  useEffect(() => {
    try { localStorage.setItem(COLLAPSE_STORAGE_KEY, JSON.stringify(collapsedGroups)); } catch { /* */ }
  }, [collapsedGroups]);

  const toggleSatGroup = (id: string) => {
    setSatGroups(satGroups.includes(id) ? satGroups.filter((g) => g !== id) : [...satGroups, id]);
  };

  const groups: Record<string, typeof availableLayers> = {};
  for (const layer of availableLayers) {
    const group = layer.id.startsWith("road-")
      ? "Road"
      : layer.id.startsWith("geology-")
      ? "Environment"
      : layer.id.startsWith("geology-") || layer.id === "night-lights"
      ? "Environment"
      : layer.id.startsWith("astro-")
      ? "Space"
      : layer.id.startsWith("conflict-")
      ? "Conflict"
      : layer.id.startsWith("mil-")
      ? "Military"
      : layer.id.startsWith("weather-")
      ? "Weather"
      : layer.id.startsWith("broadcast-")
      ? "Broadcast"
      : layer.id.startsWith("osint-")
        ? "OSINT"
        : layer.id.startsWith("bio-")
        ? "Biology"
        : layer.id.startsWith("space-")
        ? "Space"
        : layer.id.startsWith("energy-")
        ? "Energy"
        : layer.id.startsWith("research-")
        ? "Research"
        : layer.id.startsWith("strategic-")
        ? "Strategic"
        : layer.id.startsWith("admin-")
        ? "Boundaries"
        : layer.id.startsWith("infrastructure-")
          ? "Infrastructure"
          : layer.id.startsWith("routes-")
            ? "Routes"
            : layer.id.startsWith("terrain-")
              ? "Terrain"
              : layer.id.startsWith("grid-")
                ? "Grid"
                : (layer.id === "user-pins" || layer.id === "user-plot" || layer.id === "user-import")
                  ? "Annotations"
                  : "Real-time";
    if (!groups[group]) groups[group] = [];
    groups[group].push(layer);
  }

  if (availableLayers.length === 0) {
    return <div style={{ color: "var(--text-3)", fontSize: 11, paddingTop: 4 }}>正在加载图层…</div>;
  }

  const orderedGroups = [
    ...GROUP_ORDER.filter((g) => groups[g]),
    ...Object.keys(groups).filter((g) => !GROUP_ORDER.includes(g)),
  ];

  // 搜索时只保留有命中项的分组；命中项本身由下方 filtered 决定
  const visibleGroups = orderedGroups
    .map((group) => ({
      group,
      all: groups[group],
      filtered: q
        ? groups[group].filter((l) => layerMatchesQuery(l, LAYER_ZH[l.id]?.name, LAYER_ZH[l.id]?.desc, GROUP_ZH[group], q))
        : groups[group],
    }))
    .filter((g) => g.filtered.length > 0);

  return (
    <div>
      {/* 搜索：76 个图层平铺在 16 个分组里，靠肉眼翻找效率很低 */}
      <div style={{ position: "relative", marginBottom: 10 }}>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索图层…（名称/说明/分组）"
          style={{
            width: "100%", boxSizing: "border-box", padding: "6px 26px 6px 8px",
            fontSize: 11, background: "var(--bg-2)", color: "var(--text-1)",
            border: "1px solid var(--border-2)", outline: "none",
          }}
        />
        {query && (
          <button
            onClick={() => setQuery("")}
            title="清空搜索"
            style={{
              position: "absolute", right: 4, top: "50%", transform: "translateY(-50%)",
              width: 18, height: 18, padding: 0, border: "none", background: "transparent",
              color: "var(--text-3)", cursor: "pointer", fontSize: 13, lineHeight: 1,
            }}
          >
            ×
          </button>
        )}
      </div>

      {q && visibleGroups.length === 0 && (
        <div style={{ color: "var(--text-3)", fontSize: 11, padding: "8px 0" }}>
          未找到匹配"{query}"的图层
        </div>
      )}

      {visibleGroups.map(({ group, all, filtered }) => {
        const layers = filtered;
        // 计数徽标反映分组整体状态（未过滤），搜索只影响下方渲染出的具体条目
        const activeCount = all.filter((l) => activeLayerIds.has(l.id)).length;
        // 搜索时强制展开——用户是来找东西的，不该被上次收起的状态挡住
        const collapsed = q ? false : (collapsedGroups[group] ?? false);
        // 分组折叠时仍需暴露组内的信源异常，否则错误会被藏起来
        const errCount = all.filter(
          (l) => activeLayerIds.has(l.id) && layerStatusMap[l.id]?.state === "error",
        ).length;

        return (
        <div key={group} style={{ marginBottom: 4 }}>
          {/* 分组标题（可折叠；搜索时强制展开，点击不生效——避免"点了却没反应"的困惑） */}
          <button
            type="button"
            onClick={() => { if (!q) setCollapsedGroups((c) => ({ ...c, [group]: !collapsed })); }}
            aria-expanded={!collapsed}
            aria-controls={`layergroup-${group.replace(/\s+/g, "-")}`}
            style={{
              display: "flex", alignItems: "center", gap: 6,
              padding: "6px 0", cursor: q ? "default" : "pointer", userSelect: "none",
              width: "100%", appearance: "none", margin: 0,
              background: "none", border: "none",
              borderBottom: "1px solid var(--border)",
              boxSizing: "border-box", color: "inherit", font: "inherit", textAlign: "left",
            }}
          >
            <svg aria-hidden="true" width="9" height="9" viewBox="0 0 10 10" fill="none" stroke="var(--text-dim)" strokeWidth="1.4"
              style={{ transform: collapsed ? "rotate(-90deg)" : "none", transition: "transform 0.12s", flexShrink: 0 }}>
              <path d="M2,3.5 L5,6.5 L8,3.5" />
            </svg>
            <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--text-2)", flex: 1 }}>
              {GROUP_ZH[group] ?? group}
            </span>
            {errCount > 0 && (
              <span
                title={`${errCount} 个图层的数据源异常`}
                style={{
                  fontSize: 9, color: "var(--critical)", fontFamily: "var(--font-mono)",
                  border: "1px solid var(--critical)", padding: "0 4px", lineHeight: 1.5,
                }}
              >
                {errCount}
              </span>
            )}
            {activeCount > 0 && (
              <span title="该组内已开启的图层数" style={{ fontSize: 9, color: "var(--live)", fontFamily: "var(--font-mono)" }}>{activeCount}</span>
            )}
          </button>

          {!collapsed && <div id={`layergroup-${group.replace(/\s+/g, "-")}`} style={{
            padding: "2px 0 8px",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))",
            columnGap: 16, alignItems: "start",
          }}>
          {group === "Grid" && <GridStylePanel />}
          {layers.map((layer) => {
            const on  = activeLayerIds.has(layer.id);
            const zh  = LAYER_ZH[layer.id];
            const name = zh?.name ?? layer.name;
            const desc = zh?.desc ?? layer.description;

            const showOpacity = on && OPACITY_LAYERS.has(layer.id);
            const op = layerOpacity[layer.id] ?? DEFAULT_OPACITY[layer.id] ?? 1;
            const st = on ? layerStatusMap[layer.id] : undefined;
            const reqId = `layer-req-${layer.id}`;
            const hasReqNotices = requirementNotices(layer.id, zoom, projection).length > 0;
            // 带展开控件（透明度/卫星设置）的项跨整行，避免双排时高度错位留白
            const spanFull = showOpacity
              || (layer.id === "space-satellites" && on)
              || (layer.id === "aircraft" && on && isGlobe)
              || (layer.id === "infrastructure-roads-3d" && on)
              || (layer.id === "osint-taiwan-adiz" && on)
              || (layer.id === "weather-geosat" && on)
              || (layer.id === "terrain-hypsometric" && on)
              || (layer.id === "terrain-rainpath" && on);

            return (
              <div key={layer.id} style={{ borderBottom: "1px solid var(--border-2)", padding: "6px 0", gridColumn: spanFull ? "1 / -1" : undefined }}>
                <label style={{
                  display: "flex", alignItems: "center", justifyContent: "space-between",
                  cursor: "pointer", gap: 10,
                }}>
                  <div>
                    <div style={{
                      display: "flex", alignItems: "center", gap: 5,
                      fontSize: 12,
                      color: on ? "var(--text-1)" : "var(--text-2)",
                      fontWeight: on ? 600 : 400,
                      transition: "color 0.15s",
                    }}>
                      {name}
                      {freshnessOf(layer.id) === "static" && <StaticBadge />}
                      {st && <StatusDot st={st} />}
                    </div>
                    {desc && (
                      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 1, letterSpacing: "0.02em" }}>
                        {desc}
                      </div>
                    )}
                  </div>
                  <div className="toggle-switch" style={{ flexShrink: 0 }}>
                    <input type="checkbox" checked={on} onChange={() => toggleLayer(layer.id)}
                      aria-describedby={hasReqNotices ? reqId : undefined} />
                    <span className="toggle-slider" />
                  </div>
                </label>

                {st && <StatusNote st={st} />}
                <RequirementNote layerId={layer.id} projection={projection} id={reqId} />

                {showOpacity && (
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6 }}>
                    <span style={{ fontSize: 9, color: "var(--text-3)", width: 28 }}>透明</span>
                    <input
                      type="range" min={0} max={1} step={0.05} value={op}
                      onChange={(e) => setLayerOpacity(layer.id, Number(e.target.value))}
                      style={{ flex: 1, accentColor: "var(--live)", height: 3 }}
                    />
                    <span style={{ fontSize: 9, color: "var(--text-2)", width: 26, textAlign: "right", fontFamily: "var(--font-mono)" }}>
                      {Math.round(op * 100)}%
                    </span>
                  </div>
                )}

                {layer.id === "osint-taiwan-adiz" && on && <TaiwanAdizPanel />}
                {layer.id === "weather-geosat" && on && <GeoSatPanel />}
                {layer.id === "terrain-hypsometric" && on && <HypsometricPanel />}
                {layer.id === "terrain-rainpath" && on && <RainPathPanel />}
                {layer.id === "bio-gbif-density" && on && <BioDensityNote />}

                {/* 立体路网细节：车道线 / 人行横道（缩放≥16 生效） */}
                {layer.id === "infrastructure-roads-3d" && on && (
                  <div style={{ marginTop: 6 }}>
                    <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 4 }}>路面细节（放大到 16 级以上显示）</div>
                    <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: 10, color: "var(--text-2)", marginBottom: 4 }}>
                      <input type="checkbox" checked={roadLaneLines} onChange={(e) => setRoadLaneLines(e.target.checked)} />
                      车道线（虚线分隔、双向路中线）
                    </label>
                    <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: 10, color: "var(--text-2)" }}>
                      <input type="checkbox" checked={roadCrosswalks} onChange={(e) => setRoadCrosswalks(e.target.checked)} />
                      人行横道（斑马线）
                    </label>
                    <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 5, lineHeight: 1.6 }}>
                      车道数取自 OSM lanes 标签，缺失时按道路等级估算，车道线为按总宽均分的示意，
                      非实测标线；斑马线只显示 OSM 已标注的路口，各地覆盖不一。开启后路面按车道数还原为真实宽度。
                    </div>
                  </div>
                )}

                {/* 航空器三维高度（仅三维地球模式有意义） */}
                {layer.id === "aircraft" && on && isGlobe && (
                  <div style={{ marginTop: 6 }}>
                    <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 4 }}>
                      三维高度（真实比例）
                    </div>
                    <label style={{
                      display: "flex", alignItems: "center", gap: 6, cursor: "pointer",
                      fontSize: 10, color: "var(--text-2)", marginBottom: 4,
                    }}>
                      <input type="checkbox" checked={acShowStems}
                        onChange={(e) => setAcShowStems(e.target.checked)} />
                      显示到地面的竖直连线
                    </label>
                    <label style={{
                      display: "flex", alignItems: "center", gap: 6, cursor: "pointer",
                      fontSize: 10, color: acShowStems ? "var(--text-2)" : "var(--text-3)",
                      opacity: acShowStems ? 1 : 0.5,
                    }}>
                      <input type="checkbox" checked={acShowStemAlt} disabled={!acShowStems}
                        onChange={(e) => setAcShowStemAlt(e.target.checked)} />
                      在连线上标注离地高度
                    </label>
                    <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 5, lineHeight: 1.6 }}>
                      按 ADS-B 实测高度以真实比例悬浮。客机巡航约 12 km，
                      相对地球半径 6371 km 仅 0.19%，需放大到区域级并压低视角才看得出离地；
                      连线长度是精确的，为真实比例下判读高度的主要手段。
                      连线起于正下方地表（非海平面），故其长度与标注均为离地高度。
                    </div>
                  </div>
                )}

                {/* 晨昏线：夜影随缩放淡化（放大后别让阴影盖住地景） */}
                {layer.id === "env-terminator" && on && (
                  <div style={{ marginTop: 6 }}>
                    <label style={{
                      display: "flex", alignItems: "center", gap: 6, cursor: "pointer",
                      fontSize: 10, color: "var(--text-2)", marginBottom: 4,
                    }}>
                      <input type="checkbox" checked={terminatorNightFade}
                        onChange={(e) => setTerminatorNightFade(e.target.checked)} />
                      随缩放淡化夜影
                    </label>
                    {terminatorNightFade && (
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 2 }}>
                        <span style={{ fontSize: 9, color: "var(--text-3)", width: 40, flexShrink: 0 }}>夜影强度</span>
                        <input
                          type="range" min={0} max={1} step={0.05} value={terminatorFadeStrength}
                          onChange={(e) => setTerminatorFadeStrength(Number(e.target.value))}
                          style={{ flex: 1, accentColor: "var(--live)", height: 3 }}
                        />
                        <span style={{ fontSize: 9, color: "var(--text-2)", width: 34, textAlign: "right", fontFamily: "var(--font-mono)" }}>
                          {Math.round(terminatorFadeStrength * 100)}%
                        </span>
                      </div>
                    )}
                    <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 5, lineHeight: 1.6 }}>
                      开启后，放大到城市/街道级（约 z9 以上）夜侧阴影会按比例逐渐淡出，
                      避免夜间区域放大后看不清地景；「夜影强度」控制淡出后保留的最小不透明度
                      （0%＝完全淡出，100%＝几乎不淡化）。
                    </div>
                  </div>
                )}

                {/* 卫星类别多选 + 显示/选中样式 */}
                {layer.id === "space-satellites" && on && (
                  <div style={{ marginTop: 6 }}>
                    <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 4 }}>显示类别（可多选）</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                      {SAT_GROUPS.map((g) => {
                        const sel = satGroups.includes(g.id);
                        return (
                          <button key={g.id} onClick={() => toggleSatGroup(g.id)} style={{
                            fontSize: 10, padding: "2px 7px", cursor: "pointer",
                            border: `1px solid ${sel ? "var(--accent)" : "var(--border-2)"}`,
                            background: sel ? "var(--accent-dim)" : "transparent",
                            color: sel ? "var(--accent-hi)" : "var(--text-3)",
                          }}>{g.name}</button>
                        );
                      })}
                    </div>

                    <div style={{ fontSize: 9, color: "var(--text-3)", margin: "8px 0 4px" }}>显示样式</div>
                    <div style={{ display: "flex", gap: 4 }}>
                      {SAT_STYLES.map((o) => {
                        const sel = satStyle === o.id;
                        return (
                          <button key={o.id} onClick={() => setSatStyle(o.id as any)} style={{
                            fontSize: 10, padding: "2px 9px", cursor: "pointer",
                            border: `1px solid ${sel ? "var(--accent)" : "var(--border-2)"}`,
                            background: sel ? "var(--accent-dim)" : "transparent",
                            color: sel ? "var(--accent-hi)" : "var(--text-3)",
                          }}>{o.name}</button>
                        );
                      })}
                    </div>

                    <div style={{ fontSize: 9, color: "var(--text-3)", margin: "8px 0 4px" }}>选中样式</div>
                    <div style={{ display: "flex", gap: 4 }}>
                      {SAT_SEL_STYLES.map((o) => {
                        const sel = satSelStyle === o.id;
                        return (
                          <button key={o.id} onClick={() => setSatSelStyle(o.id as any)} style={{
                            fontSize: 10, padding: "2px 9px", cursor: "pointer",
                            border: `1px solid ${sel ? "var(--accent)" : "var(--border-2)"}`,
                            background: sel ? "var(--accent-dim)" : "transparent",
                            color: sel ? "var(--accent-hi)" : "var(--text-3)",
                          }}>{o.name}</button>
                        );
                      })}
                    </div>

                    <div style={{ fontSize: 9, color: "var(--text-3)", margin: "8px 0 4px" }}>星下点连线</div>
                    <label style={{
                      display: "flex", alignItems: "center", gap: 6, cursor: "pointer",
                      fontSize: 10, color: "var(--text-2)", marginBottom: 4,
                    }}>
                      <input type="checkbox" checked={satShowStems}
                        onChange={(e) => setSatShowStems(e.target.checked)} />
                      显示卫星到星下点的竖直连线
                    </label>
                    <label style={{
                      display: "flex", alignItems: "center", gap: 6, cursor: "pointer",
                      fontSize: 10, color: satShowStems ? "var(--text-2)" : "var(--text-3)",
                      opacity: satShowStems ? 1 : 0.5,
                    }}>
                      <input type="checkbox" checked={satShowStemDistance} disabled={!satShowStems}
                        onChange={(e) => setSatShowStemDistance(e.target.checked)} />
                      在连线上标注高度
                    </label>
                  </div>
                )}
              </div>
            );
          })}
          </div>}
        </div>
        );
      })}
    </div>
  );
}
