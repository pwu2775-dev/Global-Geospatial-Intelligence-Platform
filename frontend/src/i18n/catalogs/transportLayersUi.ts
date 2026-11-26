/**
 * 交通实时状态图层（TransportLayers：港口在港船舶 / 荷兰公交 / 芬兰列车 /
 * 芬兰路网 TMS / 港口中断事件 / 共享单车）弹窗三语目录：zh-CN 基准 + en + ja。
 *
 * 六个子图层各自注册一次点击处理器，弹窗在点击时才拼装，因此取词发生在渲染期：
 * 每个子组件 useCatalog 拿 tx、useI18n 拿 language，处理器读 ref 里的最新值；
 * 模块顶层零翻译调用。计数与读数一律走 Intl（formatNumber / formatDecimal），
 * 日期时间走 formatDateTime / formatTime，随语言变化。数据源原始字段原样显示。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const TRANSPORT_LAYERS_TEXT: Record<string, Trio> = {
  // ── 通用字段 ──
  country: r("国家", "Country", "国"),
  updated: r("更新", "Updated", "更新"),

  // ── global port activity ──
  portVessels: r("在港船舶", "Vessels in port", "入港船舶"),
  portContainers: r("其中集装箱船", "of which container ships", "うちコンテナ船"),
  vesselCountUnit: r("{{v}} 艘", "{{v}} vessels", "{{v}} 隻"),
  portNote: r(
    "来源 PortWatch (IMF) · 卫星 AIS 日级估算，非分钟级实时",
    "Source: PortWatch (IMF) · satellite AIS daily estimate, not minute-level real time",
    "出典：PortWatch (IMF)・衛星 AIS の日次推定（分単位のリアルタイムではありません）",
  ),

  // ── Dutch transit vehicles ──
  vehicleFallback: r("车辆", "Vehicle", "車両"),
  vehicleType: r("车型", "Vehicle type", "車種"),
  destination: r("目的地", "Destination", "行き先"),
  bearing: r("航向", "Bearing", "方位"),
  transitNote: r(
    "来源 OVapi（荷兰开放公交数据 · GTFS-RT）",
    "Source: OVapi (Dutch open public transport data · GTFS-RT)",
    "出典：OVapi（オランダ公共交通オープンデータ・GTFS-RT）",
  ),

  // ── Finnish trains ──
  trainTitle: r("列车 {{n}}", "Train {{n}}", "列車 {{n}}"),
  operatingDay: r("运行日", "Operating day", "運行日"),
  speed: r("速度", "Speed", "速度"),
  kmhUnit: r("{{v}} km/h", "{{v}} km/h", "{{v}} km/h"),
  trainNote: r(
    "来源 Digitraffic (Fintraffic) · 来自行车控制系统",
    "Source: Digitraffic (Fintraffic) · from the traffic control system",
    "出典：Digitraffic (Fintraffic)・列車運行管理システム由来",
  ),

  // ── Finnish road TMS sensors ──
  tmsFallback: r("TMS 测站", "TMS station", "TMS 観測局"),
  tmsStationNo: r("TMS 站号", "TMS station ID", "TMS 局 ID"),
  tmsDirection1: r("方向1 车速/流量", "Direction 1 speed / flow", "方向1 速度・流量"),
  tmsDirection2: r("方向2 车速/流量", "Direction 2 speed / flow", "方向2 速度・流量"),
  speedFlowUnit: r("{{speed}} · {{flow}}", "{{speed}} · {{flow}}", "{{speed}} · {{flow}}"),
  roadNote: r(
    "来源 Digitraffic (Fintraffic) · 芬兰路网 TMS 传感器",
    "Source: Digitraffic (Fintraffic) · Finnish road network TMS sensors",
    "出典：Digitraffic (Fintraffic)・フィンランド道路網 TMS センサー",
  ),

  // ── PortWatch disruption polygons ──
  disrTypeTC: r("气旋", "Cyclone", "サイクロン"),
  disrTypeFL: r("洪水", "Flood", "洪水"),
  disrTypeDR: r("干旱", "Drought", "干ばつ"),
  typeLabel: r("类型", "Type", "種類"),
  alertLevel: r("警报级别", "Alert level", "警報レベル"),
  severity: r("严重度", "Severity", "深刻度"),
  countryRegion: r("国家/地区", "Country / region", "国・地域"),
  dateRange: r("起止日期", "Period", "期間"),
  affectedPorts: r("受影响港口", "Affected ports", "影響港湾"),
  portCountUnit: r("{{v}} 个", "{{v}}", "{{v}} 港"),
  disrNote: r(
    "来源 PortWatch (IMF) · 港口运营中断事件区",
    "Source: PortWatch (IMF) · port disruption event areas",
    "出典：PortWatch (IMF)・港湾運営障害イベント区域",
  ),

  // ── CityBikes networks / stations ──
  bikeshareLoading: r("正在加载实时站点…", "Loading live stations…", "リアルタイムステーションを読み込み中…"),
  bikeshareUnavailable: r(
    "该运营商站点数据暂不可达，请稍后重试",
    "Station data for this operator is temporarily unreachable, try again later",
    "この事業者のステーション情報に一時的に接続できません。後でもう一度お試しください",
  ),
  city: r("城市", "City", "都市"),
  company: r("运营方", "Operator", "運営者"),
  stationCount: r("站点数", "Stations", "ステーション数"),
  freeBikesNow: r("当前可用车辆", "Bikes available now", "現在の利用可能台数"),
  bikesApproxUnit: r("约 {{v}} 辆", "~{{v}} bikes", "約 {{v}} 台"),
  bikeshareNote: r(
    "来源 CityBikes (citybik.es) · 放大查看逐站点可用车辆/空位",
    "Source: CityBikes (citybik.es) · zoom in for per-station bikes / free slots",
    "出典：CityBikes (citybik.es)・拡大すると各ステーションの利用可能台数と空きが表示されます",
  ),
  stationFallback: r("站点", "Station", "ステーション"),
  availableBikes: r("可用车辆", "Bikes available", "利用可能台数"),
  emptySlots: r("空位", "Free slots", "空きスロット"),
  availabilityRatio: r("可用占比", "Availability ratio", "利用可能率"),
  stationNote: r("来源 CityBikes (citybik.es)", "Source: CityBikes (citybik.es)", "出典：CityBikes (citybik.es)"),
};

/** PortWatch eventtype 取值 → 目录键（原 DISR_TYPE_ZH）。未收录的取值原样显示。 */
export const DISR_TYPE_KEY: Record<string, string> = {
  TC: "disrTypeTC",
  FL: "disrTypeFL",
  DR: "disrTypeDR",
};
