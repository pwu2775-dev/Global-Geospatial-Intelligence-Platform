/**
 * 「数据源与覆盖」子页面——登录页「数据源与覆盖」按钮此前只是 `scrollIntoView` 到
 * 登录页自己底部那条数据源页脚，而登录页在绝大多数视口高度下本来就不产生滚动
 * （`.ggipl-page` 固定 100dvh），点击等于什么都没发生。这里做成一个真正独立的
 * 子页面（复用 `useUIStore` 的顶层 view 状态机，和登录页/地图页同一套切换方式），
 * 正常滚动、按领域分类列出本项目实际接入的全部公开数据源及其覆盖范围/授权说明——
 * 内容全部整理自 README「数据源」「功能特性」两节已核实过的表述，不新编来源或
 * 夸大覆盖范围。
 *
 * 视觉语言沿用登录页：近黑背景、等宽字体 HUD、白/磷光绿强调色、线框 SVG 图标。
 */

import { useState } from "react";
import { useUIStore } from "../../store/uiStore";
import { ICON } from "./LandingPage";
import { useI18n } from "../../i18n";
import { LanguageSelect } from "../common/LanguageSwitcher";

// 补充登录页 ICON 字典里没有的几个领域图标，风格保持一致：24×24、line-art、无填充。
const EXTRA_ICON: Record<string, string> = {
  basemap: "M12 2 L22 7 L12 12 L2 7 Z M2 12 L12 17 L22 12 M2 17 L12 22 L22 17",
  aviation: "M22 2 L11 13 M22 2 L15 22 L11 13 L2 9 Z",
  maritime: "M4 18 L20 18 L18 22 H6 Z M6 18 V9 H18 V18 M9 9 V4 H15 V9 M12 2 V4",
  power: "M13 2 L4 14 H11 L9 22 L20 9 H13 Z",
  space: "M12 12 m-2.3 0 a2.3 2.3 0 1 0 4.6 0 a2.3 2.3 0 1 0 -4.6 0 M2 12 a10 4.2 0 1 0 20 0 a10 4.2 0 1 0 -20 0 M17 6 L20 3 M4 21 L7 18",
  camera: "M4 8 H8 L10 5 H14 L16 8 H20 V19 H4 Z M12 15 m-3.4 0 a3.4 3.4 0 1 0 6.8 0 a3.4 3.4 0 1 0 -6.8 0",
  admin: "M12 2 C7.6 2 4.5 5.4 4.5 9.4 C4.5 15 12 22 12 22 C12 22 19.5 15 19.5 9.4 C19.5 5.4 16.4 2 12 2 Z M12 9.4 m-2.6 0 a2.6 2.6 0 1 0 5.2 0 a2.6 2.6 0 1 0 -5.2 0",
  climate: "M10.5 3 V13.6 a3.6 3.6 0 1 0 4 0 V3 a2 2 0 0 0 -4 0 Z M12.5 6.5 V13.6",
};

interface SourceItem { name: string; note: string }

/**
 * 说明文字里的 `**强调**` 渲染成真正的粗体。
 * 这些说明本来就是纯文本长句，之前把星号原样打出来既难扫读又显得杂乱。
 */
function NoteText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((part, i) =>
        part.length > 4 && part.startsWith("**") && part.endsWith("**")
          ? <strong key={i} style={{ fontWeight: 600, color: "var(--text-1)" }}>{part.slice(2, -2)}</strong>
          : <span key={i}>{part}</span>,
      )}
    </>
  );
}


interface SourceCategory { icon: string; titleKey: string; items: SourceItem[] }

const CATEGORIES: SourceCategory[] = [
  {
    icon: "basemap", titleKey: "basemap",
    items: [
      { name: "CARTO / ESRI / OSM", note: "暗色·Positron·卫星影像·地形·标准底图，免密钥" },
      { name: "Protomaps（PMTiles 矢量底图）", note: "零密钥零额度的自托管 OSM 矢量瓦片：底图目录可直接切换 **Protomaps Dark / Light**；当 MapTiler 密钥额度耗尽或 CARTO 矢量底图返回 401/403/429 时**自动无感兜底**切换到它。数据 © OpenStreetMap 贡献者" },
      { name: "Mapterhorn 地形瓦片", note: "有高精度覆盖的地区（日本/欧洲/美国部分地区）自动用于分层设色与雨滴流向，© Mapterhorn；免费公共端点，无公开限流/SLA，覆盖外与中国境内退回 AWS。三维 Cesium 地形的源数据全程用它的 z12（全球覆盖、平滑、CDN 约 0.4 s/张）" },
      { name: "AWS Terrain Tiles（Mapzen Terrarium）", note: "全球 DEM，供 2D 地形阴影、分层设色地形与雨滴流向使用，免密钥，海底部分分辨率较粗；三维 Cesium 不用它的 z13 级（东京实测有高达 90 m 的噪声）" },
      { name: "OpenStreetMap / Overpass + Nominatim（雨滴流向）", note: "沿流路匹配命名河流/溪/运河与湖/水库/池塘，行政区反查；按就近要素推断，OSM 缺数据处会缺失或误配，Nominatim 限速 1 次/秒" },
      { name: "Esri Canvas 深/浅灰 + World Street Map（三维 Cesium 底图）", note: "三维原型的深色/浅色/街道底图，免密钥；Canvas 只到 z16；二维用的 CARTO 矢量底图不受影响，但 CARTO 的栅格瓦片现对任何级别都只返回一张 API KEY REQUIRED 占位图，所以三维里改用 Esri 近似（样式与二维不完全一致）" },
      { name: "Natural Earth II（CesiumJS 自带）", note: "三维原型两极的垫底影像（含 ±90°，本地文件不走网络），深色底图下去色压暗；与底图有可见接缝" },
      { name: "EGM96 大地水准面（PROJ 数据 CDN）", note: "三维里地形与飞机的海拔换算成椭球高（东京约 +37 m、印度南端约 −98 m），否则 PLATEAU 等建筑悬空；0.5° 压缩网格约 520 KB，随前端发布，精度约分米到米级" },
      { name: "HYG 恒星星表（三维星空）", note: "Hipparcos / Yale 亮星 / Gliese 合并星表约 10 万颗（J2000 位置、视星等、色指数），画成锐利的点，银河弥散光由星表密度算出，不用任何星空图片；CC BY-SA 4.0，© astronexus/HYG-Database。银河没有暗尘带，不如照片精细" },
      { name: "Live Cloud Maps 全球云图（三维远景云层）", note: "clouds.matteason.co.uk，基于 EUMETSAT 卫星数据的灰度全球云图，每 3 小时更新、非实时；站点声明可免费用于任何用途；缩小到全球视角才显示、放大渐隐；离线或源站不可用时如实不显示云" },
      { name: "Sentinel-2 无云合成（EOX）", note: "约 10m 分辨率，免密钥，非商用" },
      { name: "NASA GIBS 近实时真彩", note: "含真实云层，逐日更新，免密钥" },
      { name: "MapTiler", note: "HD 卫星/地形，需密钥，支持多密钥逗号分隔轮询容错" },
      { name: "Bing Maps 卫星影像（Microsoft）", note: "需免费密钥，后端代理转换 quadkey 瓦片地址" },
      { name: "Esri Wayback", note: "约 195+ 历史发布批次，可逐格标注真实拍摄日期" },
      { name: "OpenHistoricalMap", note: "**历史底图 + 历史空间检索**：矢量样式按公元年份过滤要素（1–2025 年，地图下方与侧栏均有时间轴）；检索走其自部署的 Nominatim，返回历史地名与政权并附存续年代。众包数据，覆盖随地区和年代差异很大，数据 © OpenHistoricalMap 贡献者（公有领域为主，见其版权页）" },
      { name: "天地图（国家基础地理信息中心）", note: "官方现行边界注记（非中立参考）+ 卫星影像底图；均需服务端配置密钥，经后端代理、密钥不下发浏览器；**卫星影像中国境内为 GCJ-02 加偏（与 WGS-84 底图偏移约 300–500 米），境外通常无偏**" },
      { name: "Sentinel-2 cloudless（EOX）", note: "Cesium 三维卫星底图的远中景：10 m 全球无云镶嵌（含 Copernicus Sentinel 数据）；需按 EOX 要求署名，其免费层使用条款（疑为非商用）未能在线核实，商用前须自行确认" },
      { name: "Marine Regions（VLIZ 弗拉芒海洋研究所）", note: "海上边界（EEZ 专属经济区边界线：基线/12海里/200海里/中间线/条约线/未划定），WMS 瓦片，CC BY 4.0，无需密钥；数据集参考，非法律认定" },
    ],
  },
  {
    icon: "aviation", titleKey: "aviation",
    items: [
      { name: "OpenSky Network", note: "实时 ADS-B 位置与全球通行量汇总（覆盖不均，非全球真实航班总数）；机场到/离港列表需免费 OAuth2 注册" },
      { name: "Aviation Weather Center（NOAA/NWS AWC）", note: "免密钥的实测航空气象：全球约 5,200 个 METAR 报站的实测飞行类别（VFR/MVFR/IFR/LIFR）与在效 SIGMET 危险区多边形（火山灰/雷暴/颠簸/积冰/热带气旋）。METAR 约每小时更新一次，页面显示的是各站观测时刻而非请求时刻；SIGMET 由各 FIR 气象当局签发，AWC 只是聚合方。上游未给出飞行类别的站不绘制，也不按能见度/云底自行推算；覆盖不到的位置如实留空" },
      { name: "Wikidata（航空事故 / 海难记录）", note: "CC0，知名事故的坐标/日期/遇难人数；非官方事故数据库，不代表全部事故（ASN、IOM 等对程序化访问返回 403，不可用）" },
      { name: "adsbdb", note: "机型全称/照片/注册运营方增强信息" },
      { name: "EUROCONTROL（欧洲航空安全组织）AIU", note: "公开 CSV，免密钥：欧洲约 377 座机场的**每日**航班量（起飞/到达/合计），2016 年起逐年发布。IFR 口径只有部分机场提供（2026 年 95/377 座），且 IFR 与总量**不是同一计量口径、不构成子集关系**（实测有 13.9% 的行 IFR 反而大于总量），因此界面不把它当占比展示。按 EUROCONTROL 发布周期更新，非实时" },
      { name: "LiveATC", note: "机场管制塔实时音频频道，覆盖以美国及主要机场为主" },
      { name: "Eurostat 航空统计", note: "免密钥：欧盟国家机场旅客量与货运量官方 JSON-stat 统计，国家口径（机场对/月度口径另有其他数据集）。**官方统计、非实时**；界面按国家筛选，缺少年份标「—」" },
      { name: "VATSIM", note: "在线虚拟管制席位、呼号/频率/ATIS 文本" },
      { name: "FAA CIFP（美国航路航点）", note: "美国公有领域：约 3.2 万个航路航点，从 CIFP（ARINC 424）解析生成 GeoJSON 航点图层；**仅覆盖美国**，随 AIRAC 周期更新，需先在「本地数据」下载" },
      { name: "OurAirports", note: "全球约 1.1 万个地面导航台/信标（VOR/DME/NDB/TACAN），免密钥；按类型用 FAA 标准符号绘制（VOR 六边形/DME 方框/TACAN 齿轮/NDB 圆点），点击看频率/DME 波道/磁差/功率" },
    ],
  },
  {
    icon: "maritime", titleKey: "maritime",
    items: [
      { name: "AISStream", note: "实时 AIS 船舶位置，需密钥" },
      { name: "Digitraffic 芬兰 AIS", note: "芬兰经济区实时船位**实测**（约 850 艘，含航速/航向/航行状态），免密钥；**仅芬兰经济区、不是全球**，约每分钟更新" },
      { name: "PortWatch（IMF）", note: "全球港口在港船舶、28 个海运要冲日过船量（滞后约 7 天）与中断事件，卫星 AIS 日级估算" },
      { name: "UNECE UN/LOCODE", note: "联合国欧洲经济委员会的全球贸易运输地点代码表，免密钥：约 11.6 万条，含港口/机场/公路铁路场站/内陆枢纽/边境口岸/邮局/管道（8 位功能码）、坐标与 IATA 码，用于代码关联与检索。**约 8 成条目带坐标，机场类仅约三分之一带坐标**，无坐标的条目不能落图" },
      { name: "Eurostat 海运统计", note: "免密钥：欧盟港口货物吞吐（千吨）官方 JSON-stat 统计，国家/港口口径。**官方统计、非实时，季度数据滞后约 10 个月、年度约 16 个月**" },
      { name: "UNCTAD LSCI / PLSCI", note: "免密钥：班轮/港口连通性指数，季度，**基准 2023 Q1 = 100**——衡量接入全球班轮网络的强度，不是货量或实时船位。国家用 UN M49 数字码、港口用 UNCTAD 港码" },
    ],
  },
  {
    icon: "track", titleKey: "road",
    items: [
      { name: "OVapi（GTFS-RT）", note: "荷兰全国列车/地铁/有轨电车/公交实时位置" },
      { name: "Digitraffic / Fintraffic", note: "芬兰铁路实时列车位置 + 公路 TMS 交通传感器" },
      { name: "CityBikes", note: "全球共享单车网络与站点实时可用车位" },
      { name: "TomTom", note: "道路拥堵矢量瓦片 + 事故/施工检索，需密钥" },
      { name: "Transitland", note: "全球公交/地铁 GTFS 聚合检索，需密钥，覆盖取决于当地是否公开发布" },
      { name: "OSRM（project-osrm.org）", note: "人员疏散推演与路线规划的道路网络路由，公共演示服务器" },
      { name: "OpenStreetMap / Overpass（立体路网）", note: "主干道到三级路的桥梁/隧道层级、车道数、单行、人行横道；缺标签处车道数按等级估算，车道线为示意，主站高峰期常 504，已内置三镜像容错" },
    ],
  },
  {
    icon: "weather", titleKey: "weather",
    items: [
      { name: "Open-Meteo", note: "当前/预报/历史归档/海洋网格/空气质量/GloFAS 洪水/探空等压面，免密钥；逐小时云量与沙尘另供天文观测工作台做观星天气修正（暗窗夜间均云量、透明度参考）" },
      { name: "MET Norway / Yr", note: "**Locationforecast 2.0**：全球约 9 天逐小时数值预报，CC BY 4.0 / NLOD **免密钥、可用于商用**；多源实况校验与「一个密钥都没配」时的自动兜底源。读数来自数值模式的当前时刻值、**非站点实测**，北欧精度最佳；按上游条款带识别 User-Agent、坐标截断到 4 位小数，并遵守 `Expires` 不提前重取。另用 **Sunrise 3.0** 为分析面板提供官方日月事件：月出月落与方位角、月亮中天高度、JPL 星历月相角、太阳中天/子夜——本地近似历算无法提供，免密钥" },
      { name: "OpenWeatherMap", note: "**气象覆盖瓦片**：云量/降水/温度/气压；同一把密钥另供后端 One Call 3.0 做多源实况校验与故障时兜底，并取 **alerts 官方气象预警**（Open-Meteo 不提供预警数据；需在账户里单独订阅 One Call，每天 1000 次免费）" },
      { name: "和风天气 QWeather", note: "多源实况校验与故障时兜底：**实时天气 v7**（温度/体感/湿度/风/气压/降水），国内直连、中国大陆数据质量好；需控制台的**专属 API Host** + API Key 或 EdDSA 签名 JWT，公共 devapi.qweather.com 仅兼容回退。另接 **实时天气预警 v1** 提供全球官方气象预警（旧版 v7 预警已于 2026-10-01 停服，新接口建议用 JWT）。各家观测时刻与模式口径不同，偏差属正常，界面只做对照不判定真值" },
      { name: "NOAA CO-OPS", note: "美国验潮站实时潮位与高低潮预测" },
      { name: "NOAA NDBC", note: "全球浮标/固定站/DART 海啸浮标实时站表与**现场实测**观测（风向/风速/波高/气压/海温等，约 10 分钟更新），免密钥；缺失字段标「—」，不补 0" },
      { name: "Argo 海洋剖面浮标", note: "全球约 4000 个自动浮标的**水下温度/盐度剖面**（经 EMODnet Physics ERDDAP 分发），免密钥。**浮标只在上浮阶段约每 10 天回传一次，有延迟；坐标非实时船位**" },
      { name: "GBIF 生物多样性", note: "全球物种**观测记录**与**分类系统**聚合库（CC BY/CC0），免密钥：按学名/分类/国家/位置检索出现记录，另提供分类联想、分类详情与下级分类逐级下钻（侧栏「生物」面板；学名联想零命中时回退全文检索，可按俗名匹配）。深挖：**IUCN 红色名录等级**（经 GBIF 中转官方红名录，多数类群未评估——缺失如实显示「未收录」）、**物种图片**（版权/许可随条目展示，未标注许可如实提示）、**出现记录分面统计**（国家/年份/月份，反映采样强度）、**观测密度瓦片图层**（api.gbif.org/v2/map，记录密度≠物种丰度）与地图**右键附近物种查询**。**是聚合库，覆盖有强地理与机构偏差，不代表某物种完整分布，也不能当「某地没有该物种」的证据；分类来自 GBIF backbone，非官方权威名录，俗名为多方来源**" },
      { name: "OBIS 海洋出现记录", note: "海洋生物多样性数据交换门户的**海洋物种出现记录**聚合库（WoRMS 学名后端），免密钥：按 WoRMS 学名或 AphiaID 检索（生物面板·海洋 OBIS 子页）。**海洋采样偏差极强：考察航线/近岸/贡献大国水域记录多，内陆与深海近空白；记录多≠物种多**，不代表某海洋物种的完整分布。每条带 AphiaID，可现场验证 WoRMS 学名状态" },
      { name: "iNaturalist 公民科学观测", note: "社区复核的**物种观测**库（免密钥，生物面板·公民科学子页）。**quality_grade（研究级/待鉴定/非研究级）是 iNat 社区共识分级，不是官方权威鉴定**，逐条随记录展示；受威胁物种返回**官方模糊化后的公开版坐标**（带提示）；许可来自贡献者自选，未选即「保留所有权利」如实显示；覆盖有人类活动偏差" },
      { name: "WoRMS 海洋名录", note: "世界海洋物种名录（marinespecies.org，OBIS 的学名后端），免密钥。**只覆盖海洋类群**：status=accepted 为接受名，unaccepted（异名）时给出现行有效学名与异名原因；按名检索是 like 模糊匹配（如实标注）。环境生境位（海洋/咸淡/淡水/陆生）0/1 照常保留" },
      { name: "生物概览统计", note: "生物面板首页的**全局 KPI 与类群分布**聚合（免密钥，缓存 6 小时）：GBIF 观测记录数与数据集数、OBIS 海洋记录数、iNaturalist 观察数与物种数，以及 iNat 13 大生物类群按观测数降序的条形图。**记录数反映采样投入与数据贡献，不等于物种总数或真实生物多样性**；三库口径不可相互比较；单个源失败该指标显示「—」不写 0。另有两条可下载的**本地数据集**：GBIF Backbone 简化版分类树（约 466 MB，整合分类观点非各国官方名录）与 IUCN 红色名录物种清单（GBIF 托管 Darwin Core Archive，约 20 MB；**是清单快照而非 IUCN 官方空间分布批量包**）" },
      { name: "USGS NWIS 水文", note: "美国地质调查局**实时**水位/流量/水温/降水（约 10 分钟更新），免密钥。**仅美国，非全球**；00065 水位是当地标尺读数非绝对高程" },
      { name: "OpenAQ 空气质量", note: "全球实测空气质量站点聚合（v3，PM2.5/PM10/NO₂/O₃ 等），需免费 OPENAQ_API_KEY。**覆盖随各站点上报而异，某区域查不到站点/污染物不等于该处空气达标**；不同污染物数值不可跨污染物比大小或换算 AQI；移动站点坐标只是采样瞬间位置；-9999 无数据填充值按缺失处理，不写 0" },
      { name: "NASA GIBS", note: "两极海冰范围（AMSR2）" },
      { name: "陆地掩膜（Natural Earth 国家面栅格化）", note: "海流/海浪粒子避开陆地：后端把本地 ne_50m_admin_0_countries 栅格成 0.25° 位图；陆地占比 34.5%（真实约 29%，海岸像素算陆地，偏保守）；需先在「本地数据」下载国界，缺失时如实返回 503" },
      { name: "NASA GIBS 静止卫星（GOES-East/West · Himawari-9）", note: "真彩/可见光/干净红外/空气质量合成，10 分钟一帧，约 1 小时延迟，非实时；无 Sandwich/水汽/Meteosat" },
      { name: "ArcGIS Active Hurricanes / GDACS", note: "活跃气旋路径，前者主源、后者回退" },
      { name: "NOAA IBTrACS v04r01", note: "历史台风 1980 年至今，约 4800 个风暴，本地库需手动下载构建" },
    ],
  },
  {
    icon: "climate", titleKey: "climate",
    items: [
      { name: "NOAA GML", note: "CO₂ / CH₄ / N₂O 温室气体本底观测" },
      { name: "NASA GISTEMP", note: "全球气温距平" },
      { name: "Climate Reanalyzer", note: "ERA5 全球日均气温、OISST 全球海表温度" },
      { name: "NSIDC v4.0", note: "北极海冰范围（v3.0 已停止更新）" },
      { name: "Our World in Data", note: "分国碳排放（总量/人均）" },
    ],
  },
  {
    icon: "power", titleKey: "power",
    items: [
      { name: "OpenInfraMap", note: "全球输电网（按电压着色）、变电站、电厂、油气管道；设施**位置**，不是运行数据" },
      { name: "EIA（美国能源信息署）Open Data", note: "需免费密钥。四条口径：① 电力——美国精选 40 个平衡区域逐小时负荷与分燃料发电；② 油气与燃料——美国天然气库存（周，BCF）、原油产量（月）、煤炭产量（年，short tons）、原油进口来源国；③ 电力零售、可运行发电机组、逐电厂发电；④ 国际能源统计——全球各国**年度**一次能源的生产/消费与五类构成（煤/气/油/核/可再生）。**口径陷阱：一次能源构成的五类合计单位是 quadrillion Btu，而总量单位是 MTOE（上游对同一序列还会额外返回 TJ 变体），三者不可互相换算**" },
      { name: "Our World in Data 全球能源数据集", note: "免密钥，CC BY 4.0：各国逐年（1900–2024）能源与电力结构，约 2.3 万行 × 130 列——煤/油/气/核/水/风/光/生物质的消费、发电、占比与人均，另有电力需求、单位 GDP 能耗与电力碳强度。已下载为本地数据集。**上游表里混有 World / Europe / High-income 这类聚合实体，本项目按 ISO 三字码识别并排除，不当作国家**" },
      { name: "World Bank 能源指标", note: "免密钥：可再生发电占比、人均能源使用、可再生占最终能源消费（年度，覆盖全球）" },
      { name: "NASA POWER", note: "免密钥：任意点位的太阳辐照（水平面总/直接法向/散射/晴空）、10 米与 50 米风速、风向、气温。**是 2001–2020 的 20 年气候态、来自 MERRA-2 等再分析，不是当前实测**" },
      { name: "Global Solar Atlas（Solargis）", note: "免密钥：任意点位的 PVOUT（光伏发电量 kWh/kWp）、GHI/DNI/DIF/GTI、最佳倾角与年均温。**为 Solargis 模型推算值，不是现场实测**；数据期见其 layers 元数据" },
      { name: "WRI 全球电厂清单", note: "约 3.5 万座电厂的国别、容量(MW)、经纬度、燃料类型、投运年份、估算发电量，免密钥，CC BY 4.0，本地数据集。**快照库，非实时：装机数据截至各电厂 year_of_capacity_data（实测约 2000–2019）**；容量/年份缺失标「—」不补 0" },
      { name: "Carbon Intensity API", note: "英国全国口径实时负荷/发电构成/碳强度" },
      { name: "Electricity Maps", note: "免费层的 `/v3/zones` 只提供全球约 350 个电网分区**名录**（无实时数值）；实时碳强度/构成需付费，免费层限 1 个分区、50 次/小时" },
      { name: "ENTSO-E Transparency Platform", note: "欧洲输电运营商联盟：日前电价、分燃料发电、负荷、跨境潮流，维度比 EIA 更丰富。**未接入**——注册后还需人工发邮件申请（约 3 个工作日），须用户本人操作" },
    ],
  },
  {
    icon: "osint", titleKey: "osint",
    items: [
      { name: "NASA FIRMS", note: "VIIRS 近实时活动火点" },
      { name: "USGS", note: "24 小时地震目录" },
      { name: "Smithsonian 全新世火山计划", note: "全球火山静态目录" },
      { name: "GDELT", note: "全球新闻地理事件（24h）；另供实时情报流的**标题**条目（主题词机器筛选，约 5 秒/次限流，限流时标「限流」而非「无事件」，**未经人工核实**）" },
      { name: "UN News / 半岛电视台 / Hacker News", note: "免密钥 RSS 新闻，供实时情报流；Hacker News 归「科技」类，半岛电视台含体育/社会等非安全内容" },
      { name: "RainViewer", note: "近实时降水雷达" },
      { name: "Blitzortung 闪电", note: "志愿者探测网的**实时闪电点位**，后端按需连接并按时间增量拉取；用于闪电图层、气候「雷电」统计与航空「雷击对机场的影响」，定位质量随探测站密度而异" },
      { name: "abuse.ch", note: "已定位的活跃僵尸网络 C2 服务器" },
      { name: "OONI", note: "国家级网络干预测量聚合" },
      { name: "Mapillary", note: "众包街景影像，CC BY-SA 4.0，需密钥" },
      { name: "Project PLATEAU（国交省）", note: "日本三维城市模型 3D Tiles，仅覆盖日本" },
      { name: "OSM2World", note: "OSM 生成三维瓦片，覆盖范围仅中欧（约 5.6–16.9°E, 45.1–55.8°N）" },
      { name: "3dmr.eu（FOSSGIS）", note: "OSM 社区众包三维模型库，全球稀疏点位" },
      { name: "Element 84 Earth Search", note: "Sentinel-2 逐场景采集目录（STAC）" },
      { name: "INPE Brazil Data Cube", note: "CBERS-4A/WPM 逐场景目录，覆盖南美洲" },
      { name: "Vantor Open Data（原 Maxar）", note: "策展式灾害事件影像目录，CC BY-NC 4.0" },
    ],
  },
  {
    icon: "camera", titleKey: "camera",
    items: [
      { name: "多国交通局静态快照", note: "约 14 个信源，含港澳/加州/NSW/安大略 511/不列颠哥伦比亚 DriveBC/卡尔加里等" },
      { name: "公开直播摄像头", note: "人工核实，YouTube 官方 iframe 嵌入播放" },
    ],
  },
  {
    icon: "economy", titleKey: "economy",
    items: [
      { name: "U.S. Treasury FiscalData", note: "联邦债务总额与各期限国债平均利率，免密钥" },
      { name: "World Bank", note: "主要经济体 GDP / 通胀 / 失业率 / 军费占比，免密钥" },
      { name: "UNDP HDR 人类发展指数", note: "HDI / IHDI 综合指数时间序列（2025 HDR，观测截至 2023），免密钥，本地数据集。**HDI 是健康/教育/生活水平三项的综合指数，不是民权/自由/治理评分**；IHDI 仅 2010 年起有值；缺失显示「—」不当作零" },
      { name: "UN Comtrade", note: "大宗贸易流" },
      { name: "FRED", note: "宏观利率" },
      { name: "Frankfurter 汇率", note: "官方机构**日频参考汇率**，支持换算与最长五年历史；逐项保留参考日期，不标作实时成交价（可选 Twelve Data 分钟外汇，需自配密钥）" },
    ],
  },
  {
    icon: "recon", titleKey: "recon",
    items: [
      { name: "NVD", note: "CVE 漏洞检索（关键字） + 最近 N 天新发布 CVE（按日期窗口）" },
      { name: "CISA KEV", note: "CISA 已知被利用漏洞目录（免密钥）：官方认定「已在实际攻击中被利用」的漏洞清单，含勒索关联/法证/修复截止标记。**KEV 不等于全部漏洞，dueDate 是联邦机构修复截止非通用 deadline**" },
      { name: "abuse.ch", note: "已定位的活跃僵尸网络 C2 服务器（Feodo Tracker）" },
      { name: "blockstream.info / Blockscout", note: "加密钱包地址追踪" },
      { name: "OpenSanctions / OFAC", note: "全球制裁名单检索" },
    ],
  },
  {
    icon: "conflict", titleKey: "conflict",
    items: [
      { name: "ACLED", note: "武装冲突/爆炸/抗议事件，含伤亡，需免费凭据" },
      { name: "UCDP（乌普萨拉冲突数据计划）", note: "武装冲突地理事件库 GED v24.1，免密钥（本地数据集）：约 35 万条暴力事件（1989–2023）。**仅收录达死亡阈值的冲突（≥25 死亡/年），低于阈值不收录；死亡数是 UCDP 估计、可能修订；坐标随精度递减，不是精确点位**" },
      { name: "ReliefWeb（UN OCHA）", note: "联合国灾害通报，需免费 appname" },
      { name: "WHO", note: "疫情通报，按国名解析落图" },
      { name: "DeepStateMap", note: "乌克兰战线实时占领区" },
      { name: "台湾国防部每日通报（经 Median Monitor 整理）", note: "解放军机舰/气球活动区域与防空识别区，2024-09 起；示意图非实测航迹（约 ±60 km），依政府资料开放授权条款，需署名" },
    ],
  },
  {
    icon: "space", titleKey: "space",
    items: [
      { name: "CelesTrak", note: "TLE 轨道根数，客户端 SGP4 实时推算" },
      { name: "The Space Devs（Launch Library 2）", note: "近期发射计划的实时链路，免费层严格限流（匿名 15 次/小时），只用于即将发射/近期发射；1957 年以来的全量历史发射不走它（见下条档案快照）" },
      { name: "mcval.org / Zenodo 历史发射档案", note: "**1957 年至今约 7,651 次轨道发射 / 51 个发射场**的本地静态快照（Launch Library 2 + CelesTrak SATCAT + Jonathan McDowell GCAT + Wikidata 整合），CC BY 4.0，约 1.8 MB CSV。按发射场/年代/结果/关键词检索，供航天面板「历史档案」分区与「统计与分析」工作台（趋势/成功率/载人探月探火专题）使用。**历史数据低频手动更新**，可在「本地数据」页下载并检查更新" },
      { name: "Wikipedia / Wikimedia Commons（航天媒体）", note: "发射场/回收场/科研设施卡片的精选实景照与机构矢量 Logo、NASA/ESA/Roscosmos 等机构标注，图片与任务摘要经后端代理获取；版权归原权利人、仅作识别用途" },
      { name: "NOAA SWPC", note: "OVATION 极光带预报" },
      { name: "NASA DONKI / OMNI", note: "**日球层空间天气**：DONKI 的 CME / 耀斑 / SEP / 行星际激波事件与 WSA-ENLIL 到达预报，OMNI2 历年太阳风；最近数日用 SWPC 实时数据补充，逐条标注来源" },
      { name: "NASA PDS 重力场（GRAIL GRGM1200A / MRO JGMRO_120F）", note: "**月球与火星重力场**：球谐系数首次流式下载后缓存本地，合成 1° 自由空气异常与大地水准面（月球取前 180 阶，约 30 km 分辨率）" },
      { name: "NASA GIBS / VIIRS Black Marble 2016", note: "**夜光 / 光污染**：2016 年度合成影像（**非实时灯光**），既作地图夜光栅格叠加，也供点位 5×5 像素亮度中位数采样与航天「天文观测工作台」的全球台址光污染批量统计。8-bit 调色灰度值、等级与 Bortle 均为**估算口径、非现场测量**；台址坐标取自半静态预设表（与地图「射电望远镜/天文台」图层同源）。该工作台另复用 MET Norway Sunrise 3.0 官方日月事件与 GGIP 本地天文历算（见「气象与海洋」分类），不新增第三方信源" },
      { name: "NASA/JPL DE440 行星星历（本地文件）", note: "**行星视位置**：太阳系九大天体的官方数值星历（覆盖 1849–2150 年，公有领域），以 skyfield **完全离线**计算——零网络、免密钥、不受代理波动影响。供天文观测工作台「行星天象」分区：视赤经赤纬（of-date）、地平高度方位、相位角/照亮比、Müller 近似视星等与星下点定位。119MB 星历文件已在「本地数据」页「航天」分组登记为「JPL DE440 行星星历」，支持**下载/检查更新/删除**（下载自 JPL NAIF，静态归档基本不会更新；下载后立即生效无需重启）。星历缺失时该分区降级为放置提示，其余功能不受影响。本机文件缺火星~冥王星的行星本体段，自动以**系统质心**口径兜底并在表格如实标注" },
      { name: "JPL Horizons（在线星历）", note: "**深空航天器与小天体**：旅行者 1/2 号、新视野号、先驱者 10/11 号、朱诺号、帕克、Psyche、露西号、JUICE、欧罗巴快船、OSIRIS-APEX、韦布、贝皮可伦坡号、太阳轨道器、罗曼太空望远镜，以及日地 L1/L2 的 SOHO、DSCOVR、Wind、ACE、IMAP、欧几里得共 **22 台**的日心 ICRF 位置矢量与**瞬时轨道根数（倾角、偏心率）**；月球 / 火星轨道器（LRO、Danuri、月船二号、MRO、奥德赛、火星快车、ExoMars TGO、希望号）取母星质心 ICRF 位置 + 速度（三次 Hermite 插值）；太阳系工作区按月预取 ±30 天窗口写盘后**本地插值**（限 2 路并发 + 30 分钟负缓存，播放期零上游请求）。另为卫星轨道根数离线拟合提供数据。免密钥官方接口；结果为**星历计算或预测，不是实时遥测**，部分任务在所选时间无星历" },
      { name: "NORAD 两行根数（地球轨道卫星 / 空间站）", note: "**地球轨道 76 个主要平台**：国际空间站、**中国空间站（天宫）**、哈勃、钱德拉、TESS、Terra / Aqua / Aura、Landsat 8/9、Suomi NPP、NOAA-20、GPM、SWOT、ICESat-2、哨兵-6、SDO；**中国 42 颗**（高分一至七号、资源一 / 三号、中巴 04 / 04A、海洋一 / 二号、陆地探测一号、高景、张衡一号、风云三 / 四号，以及悟空号、慧眼、墨子号；编号取自自然资源卫星遥感云服务平台的卫星目录并经 TLE 源按名称核对）；**日本 10 颗**（大地二 / 四号、GCOM-W1 / C、GOSAT 系列、向日葵 8 / 9 号、XRISM）；以及流星-M、电子-L、北极-M、AstroSat、XMM-牛顿等。数据为公开 NORAD 两行根数（与 CelesTrak 同源），经 tle.ivanstanojevic.me 的公开 JSON 接口逐颗取得并写入本地快照，上游不通时用最近一次快照；前端用 SGP4 传播并经岁差折回 ICRF，与 JPL Horizons 同刻向量比对约 0.3 km。导航星座与巨型星座不收录；轨道倾角取自根数。**精度约公里级，随根数老化下降，不是实时遥测**" },
      { name: "JPL CNEOS CAD（近地天体接近）", note: "**未来 60 天、距地球 0.05 AU 以内**的预测接近事件（可按小行星/彗星筛选），保留名义距离、3σ 最小/最大距离与时间不确定度；这是**接近记录，不代表撞击风险或预警**。上游零结果时返回空列表，界面显示「该范围内暂无返回记录」" },
      { name: "NASA/JPL Solar System Treks（月球/火星 WMTS）", note: "月球 LRO WAC 全球镶嵌（约 100 米/像素）与火星 Viking MDIM 2.1 彩色镶嵌（约 232 米/像素），用于太阳系工作区的天体表面模式；**静态影像、非实时、非全球亚米级**，按天体真实半径构造椭球，叠加 LOLA / MOLA 实测高程网格" },
      { name: "JPL SBDB（小天体轨道根数）", note: "**太阳系工作区约 70 个根数目标**：9 颗矮行星、23 颗小行星、17 颗彗星与星际天体的日心黄道 J2000 吻切根数（scripts/build_solar_elements.py 离线生成快照随代码发布），前端二体开普勒传播（椭圆与双曲线）；25 颗行星卫星的平根数由 Horizons 两年窗口拟合。与 Horizons 真实矢量比对多数卫星角误差 < 1°，强摄动目标（如土卫七）误差较大，界面标注「根数传播（近似）」" },
      { name: "NASA Eyes on the Solar System（航天器模型）", note: "朱诺号、新视野号、Psyche、露西号、JUICE、欧罗巴快船、罗曼太空望远镜，以及国际空间站、哈勃、钱德拉、Terra / Aqua / Aura、Landsat、各火星 / 月球轨道器、日地 L1 / L2 探测器等共 40 个航天器 glTF 模型取自 eyes.nasa.gov 公开静态资产（Courtesy NASA/JPL-Caltech，VTAD 制作），经 gltf-transform 做 Draco 压缩、贴图缩到 1024 px 后随前端发布；本项目为个人非商用项目。仅取模型，不复制其应用程序与星历二进制" },
      { name: "NASA 3D Resources（航天器模型）", note: "旅行者、先驱者、帕克太阳探测器、韦布望远镜、OSIRIS-REx（用于 OSIRIS-APEX）的官方 glTF 模型（NASA/JPL-Caltech，公有领域）；目录页「旅行者的伟大旅程」线框由 Voyager Probe (A) 离线提取" },
      { name: "ESA SciFleet（航天器模型）", note: "贝皮可伦坡号（巡航组合体 MCS，FBX + 4 套 PBR 贴图）与太阳轨道器（低模 OBJ + 面板金属度贴图）的 ESA 官方模型与贴图（Courtesy ESA）；用本机 Blender 重建基础色 / 金属度 / 粗糙度 / 法线材质，贴图缩至 1024 px 后以 Draco 压缩发布（`backend/scripts/build_esa_pbr.py`）；NASA 资源库与 Eyes 均未收录这两项 ESA 任务" },
      { name: "USGS Astrogeology（行星全球镶嵌图 · 地名）", note: "**卫星 / 矮行星近景球贴图**：木卫一至四、土卫二至五与土卫八、土卫六、火卫一、海卫一、冥王星、冥卫一、谷神星 14 幅全球镶嵌图（公有领域，经 PDS 影像节点镜像下载并缩至 2048×1024，`backend/scripts/build_moon_textures.py`）；以及月球 / 火星约 1000 个 **IAU 地名**（行星命名表，`backend/scripts/build_surface_names.py`）。贴图覆盖与分辨率随任务而异，土卫六为红外波段镶嵌" },
      { name: "d3-celestial 星座连线", note: "IAU 88 星座连线与中文名（© Olaf Frohn，BSD-3-Clause），太阳系工作区星座图层使用；与 HYG 星点共用 J2000 天球" },
      { name: "Macrostrat", note: "全球地质图与分层地质柱，标准地质配色" },
    ],
  },
  {
    icon: "sim", titleKey: "sim",
    items: [
      { name: "核打击 / 地震 / 洪水 / 海啸 / 野火 / 风暴", note: "基于公开发表的效应标度律自行计算，外部数据源均为增强项而非前置条件" },
    ],
  },
  {
    icon: "broadcast", titleKey: "broadcast",
    items: [
      { name: "Radio-Browser", note: "全球电台点，多镜像容错（de2/de1/fr1/nl1/at1）" },
      { name: "iptv-org / Free-TV", note: "网络电视频道目录" },
      { name: "KiwiSDR", note: "全球短波接收机，可远程调谐" },
      { name: "Shoutcast", note: "部分电台音频流" },
    ],
  },
  {
    icon: "admin", titleKey: "admin",
    items: [
      { name: "Natural Earth", note: "国家边界、省/州界" },
      { name: "GADM", note: "全球行政区划边界（国/省/市/县四级，GeoJSON），免密钥。**边界系第三方整理，不构成官方领土主张，仅作参考图层**；各国可用层级不同" },
      { name: "WorldPop", note: "全球 100m 高分辨率人口**栅格**目录（DOI/许可/下载链接），免密钥。**只提供下载链接、不提供按经纬度取人口值**；数据是随机森林 dasymetric **模型估算**，不是普查登记数" },
      { name: "GHSL（全球人居栅格）", note: "Copernicus 全球人口/建成区栅格（COG 下载）。**无机器可读目录**，本平台仅登记入口与状态，不做在线查询；与现有的 NASA SEDAC GPW 人口栅格图层是同类可替代产品" },
      { name: "US Census", note: "美国州/县**官方十年普查**人口（2020，权威矢量统计），需免费 CENSUS_API_KEY。**仅美国**；未配置密钥时界面如实显示「未配置密钥」" },
      { name: "Macrostrat", note: "地质图与地层柱（同上，太空与科研栏亦引用）" },
      { name: "Nominatim", note: "地名搜索与逆地理编码代理；「搜索全部源」模式下与 Photon、GeoNames、OpenCage 并行聚合去重（本机外呼多镜像并行提速），单源失败不影响其他源" },
      { name: "Photon（Komoot）", note: "免密钥的地名正向/反向地理编码，作为多源聚合链路的一员与 Nominatim 互补" },
      { name: "OpenCage 地理编码", note: "正向/反向地理编码，需免费 OPENCAGE_API_KEY（2500 次/天）。**第三方数据，地址与边界来自 OSM 等贡献者，不构成官方领土主张**；confidence 是置信度(0~10)非精度米数；无结果与上游失败是两回事" },
      { name: "GeoNames", note: "全球地名与地理要素 gazetteer：名称搜索、地图中心附近居民点、要素类别与地名详情（含行政层级、要素类型、人口/海拔参考值和 GeoNames ID）。需免费用户名；10,000 credits/日、1,000 credits/小时。人口与坐标为参考记录，不是普查或官方边界；按 CC BY 4.0 署名 GeoNames" },
      { name: "mledoze/countries", note: "国家元数据" },
    ],
  },
];

/**
 * 页首正文右侧的留白处（此前完全空着）放大号品牌标——直接用项目现成的官方图标
 * 矢量源（`public/ggip-favicon.svg`，与 `output/ggip-icon-v4/ggip-scan-orbit.svg`
 * 字节一致：几何 G + 倾斜地球 + 绿色扫描光束 + 卫星轨道，深色八边形倒角面板），
 * 不再另画一版装饰图形——favicon/首页角标已经用的就是这一份，同一形象反复出现
 * 才成立"品牌标"，不是随手加一个好看的图案。
 */
function GgipMark() {
  return (
    <img className="ggipsrc-mark" src="/ggip-favicon.svg" alt="" aria-hidden
      width={512} height={512} />
  );
}

export default function DataSourcesPage() {
  const setView = useUIStore((s) => s.setView);
  const { t } = useI18n();
  // 说明文字是高度主因：默认只列信源名称，需要时再展开覆盖/授权/限制说明
  const [showNotes, setShowNotes] = useState(false);
  const [openNotes, setOpenNotes] = useState<Record<string, boolean>>({});
  const isOpen = (name: string) => !!openNotes[name];
  const toggleNote = (name: string) => setOpenNotes((prev) => ({ ...prev, [name]: !prev[name] }));

  return (
    <div style={{ position: "fixed", inset: 0, overflowY: "auto", background: "var(--bg)", color: "var(--text)", fontFamily: "var(--font-body)" }}>
      <style>{SOURCES_CSS}</style>
      <div className="ggipsrc-page">
        <header className="ggipsrc-hud">
          <button type="button" className="ggipsrc-back" onClick={() => setView("landing")}>
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M10 3 L5 8 L10 13" /></svg>
            {t("sources.backHome")}
          </button>
          <span className="ggipsrc-hud-t">GGIP <b>//</b> {t("sources.title")}</span>
          <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <LanguageSelect style={{ color: "var(--text-dim)", borderColor: "var(--border-strong)", fontSize: 9 }} />
            <button type="button" className="ggipsrc-enter" onClick={() => setView("map")}>{t("sources.enterMap")}</button>
          </span>
        </header>

        <main className="ggipsrc-main">
          <div className="ggipsrc-hero">
            <div className="ggipsrc-hero-text">
              <div className="ggipsrc-eyebrow">{t("sources.eyebrow")}</div>
              <h1 className="ggipsrc-h1">{t("sources.title")}</h1>
              <p className="ggipsrc-lede">{t("sources.lede")}</p>
              <button
                className="ggipsrc-toggle"
                onClick={() => setShowNotes((v) => !v)}
                aria-pressed={showNotes}
              >
                {showNotes ? t("sources.hideNotes") : t("sources.showNotes")}
              </button>
            </div>
            <GgipMark />
          </div>

          <div className="ggipsrc-grid">
            {CATEGORIES.map((cat) => (
              <div key={cat.icon} className={`ggipsrc-cell${cat.icon === "basemap" ? " ggipsrc-wide" : ""}`}>
                <section className="ggipsrc-cat">
                  <div className="ggipsrc-cat-head">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--accent-cyan)" strokeWidth="1.5" aria-hidden>
                      <path d={ICON[cat.icon] ?? EXTRA_ICON[cat.icon]} />
                    </svg>
                    <h2>{t(`sources.categories.${cat.titleKey}` as "sources.categories.basemap")}</h2>
                  </div>
                  <ul className="ggipsrc-list">
                    {cat.items.map((it) => {
                      if (!showNotes) {
                        return (
                          <li key={it.name}>
                            <span className="ggipsrc-name">{it.name}</span>
                          </li>
                        );
                      }
                      const long = it.note.length > 46;
                      const open = isOpen(it.name);
                      return (
                        <li key={it.name}>
                          <span className="ggipsrc-name">{it.name}</span>
                          <span
                            className={`ggipsrc-note${long && !open ? " is-clamped" : ""}`}
                            title={long ? it.note.replace(/\*\*/g, "") : undefined}
                            role={long ? "button" : undefined}
                            tabIndex={long ? 0 : undefined}
                            aria-expanded={long ? open : undefined}
                            onClick={long ? () => toggleNote(it.name) : undefined}
                            onKeyDown={long ? (e) => {
                              if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleNote(it.name); }
                            } : undefined}
                            style={long ? { cursor: "pointer" } : undefined}
                          >
                            <NoteText text={it.note} />
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              </div>
            ))}
          </div>

          <div className="ggipsrc-footnote">
            <p>{t("sources.footnote")}</p>
            <div className="ggipsrc-actions">
              <button className="ggipsrc-cta" onClick={() => setView("map")}>
                {t("sources.enterMap")}
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 8 H12 M8 4 L12 8 L8 12" /></svg>
              </button>
              <button className="ggipsrc-cta ggipsrc-cta-g" onClick={() => setView("landing")}>{t("sources.backHome")}</button>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

const SOURCES_CSS = `
.ggipsrc-page { min-height: 100dvh; display: flex; flex-direction: column; }

.ggipsrc-hud {
  position: sticky; top: 0; z-index: 8;
  display: flex; justify-content: space-between; align-items: center; gap: 16px;
  padding: 10px clamp(20px, 4vw, 80px);
  border-bottom: 1px solid var(--border);
  background: rgba(10,10,10,.9); backdrop-filter: blur(8px);
  font-family: var(--font-mono); font-size: 10px;
  letter-spacing: 0.1em; color: var(--text-dim);
}
.ggipsrc-hud-t { color: var(--text-dim); }
.ggipsrc-hud-t b { font-weight: 400; color: var(--text-secondary); }
.ggipsrc-back, .ggipsrc-enter {
  -webkit-appearance: none; appearance: none; font: inherit;
  display: inline-flex; align-items: center; gap: 6px; cursor: pointer;
  background: none; border: 1px solid var(--border-strong); color: var(--text-secondary);
  padding: 5px 10px; letter-spacing: 0.06em; transition: border-color .15s, color .15s;
}
.ggipsrc-back:hover, .ggipsrc-enter:hover { border-color: var(--live); color: var(--live); }
.ggipsrc-enter { color: var(--live); border-color: var(--live); }

.ggipsrc-main { flex: 1; padding: clamp(24px, 5vh, 56px) clamp(20px, 4vw, 80px) 60px; }

.ggipsrc-hero {
  display: flex; align-items: center; justify-content: space-between; gap: clamp(24px, 5vw, 64px);
  margin-bottom: clamp(28px, 5vh, 48px);
}
.ggipsrc-hero-text { max-width: 640px; flex: 1 1 480px; }
.ggipsrc-eyebrow {
  font-family: var(--font-mono); font-size: 10px; letter-spacing: 0.4em;
  color: var(--accent-cyan); display: flex; align-items: center; gap: 12px; margin-bottom: 14px;
}
.ggipsrc-eyebrow::before { content: ""; width: 26px; height: 1px; background: var(--accent-cyan); opacity: .7; }
.ggipsrc-h1 { margin: 0; font-size: clamp(26px, 4vw, 40px); font-weight: 800; letter-spacing: -0.01em; }
.ggipsrc-lede { margin-top: 14px; font-size: 13px; line-height: 1.85; color: var(--text-secondary); }

.ggipsrc-mark {
  flex: 0 0 auto; width: clamp(140px, 16vw, 220px); height: auto;
  filter: drop-shadow(0 0 28px rgba(64,245,138,0.16));
}

.ggipsrc-grid {
  display: grid; gap: 1px; grid-auto-flow: dense;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  background: var(--border-subtle);
  border: 1px solid var(--border-subtle);
}
.ggipsrc-cell { background: var(--bg); }
.ggipsrc-cat { padding: 16px 18px 18px; }
/* 底图与影像条目最多，单列会把整页撑得很高：占横向两格，列表分两列排 */
.ggipsrc-wide { grid-column: span 2; }
.ggipsrc-wide .ggipsrc-list { display: block; column-count: 2; column-gap: 28px; }
.ggipsrc-wide .ggipsrc-list li { break-inside: avoid; margin-bottom: 9px; }
.ggipsrc-cat-head { display: flex; align-items: center; gap: 9px; margin-bottom: 10px; }
.ggipsrc-cat-head h2 { margin: 0; font-size: 13.5px; font-weight: 700; color: var(--text); }
.ggipsrc-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 9px; }
.ggipsrc-list li { display: flex; flex-direction: column; gap: 2px; }
.ggipsrc-name { font-size: 11.5px; font-weight: 600; color: var(--text-secondary); }
.ggipsrc-note { font-size: 10.5px; line-height: 1.55; color: var(--text-dim); }
/* 长说明默认收两行：点条目或「展开全部说明」看完整口径，避免整页被文字撑长 */
.ggipsrc-note.is-clamped { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.ggipsrc-toggle {
  -webkit-appearance: none; appearance: none; font: inherit; cursor: pointer;
  margin-top: 12px; padding: 5px 12px; font-size: 11px; letter-spacing: .06em;
  background: none; border: 1px solid var(--border-strong); color: var(--text-secondary);
  transition: border-color .15s, color .15s;
}
.ggipsrc-toggle:hover { border-color: var(--live); color: var(--live); }

.ggipsrc-footnote { max-width: 760px; margin-top: clamp(28px, 5vh, 48px); }
.ggipsrc-footnote p { font-size: 11px; line-height: 1.8; color: var(--text-muted); }
.ggipsrc-actions { display: flex; gap: 10px; margin-top: 20px; }
.ggipsrc-cta {
  font-family: var(--font-body); font-size: 13px; font-weight: 700; letter-spacing: .05em;
  padding: 10px 22px; cursor: pointer;
  border: 1px solid var(--live); background: var(--live); color: #0a0a0a;
  display: inline-flex; align-items: center; gap: 8px;
  transition: box-shadow .18s, transform .18s;
}
.ggipsrc-cta:hover { box-shadow: 0 0 0 1px var(--live), 0 0 20px rgba(68,255,136,.28); transform: translateY(-1px); }
.ggipsrc-cta-g { border-color: var(--border-strong); background: none; color: var(--text-secondary); font-weight: 500; }
.ggipsrc-cta-g:hover { border-color: var(--text-dim); color: var(--text); box-shadow: none; }

@media (max-width: 640px) {
  .ggipsrc-grid { grid-template-columns: 1fr; }
  .ggipsrc-wide { grid-column: auto; }
  .ggipsrc-wide .ggipsrc-list { column-count: 1; }
  .ggipsrc-hud-t { display: none; }
  .ggipsrc-mark { display: none; }
}
`;
