import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const TRANSPORT_SECTION_TEXT: Record<string, Trio> = {
  liveTransport: r("交通实时", "Live transport", "交通リアルタイム"),
  unavailable: r("不可用", "Unavailable", "利用不可"),
  pullingGlobalPortData: r("正在拉取全球港口数据（全量分页约 1 分钟）…", "Pulling global port data (full page load takes about 1 minute)...", "世界の港湾データを取得中（全件のページ取得に約 1 分）…"),
  totalVesselsInPort: r("在港船舶总数", "Total Vessels in Port", "在港船舶の総数"),
  coveredPorts: r("覆盖港口", "Covered Ports", "対象港湾"),
  percentageContainerShips: r("集装箱船占比", "Percentage of Container Ships", "コンテナ船の割合"),
  vesselsInPortBuckets: r("在港船舶数分档", "Vessels in Port Buckets", "在港船舶数の階級"),
  top10Ports: r("Top 10 港口（点击定位）", "Top 10 Ports (Click to Locate)", "上位 10 港（クリックで地図に移動）"),
  vesselsInPortFormat: r("{{v1}} · {{v2}} · {{v3}} 艘在港", "{{v1}} · {{v2}} · {{v3}} Vessels in Port", "{{v1}} · {{v2}} · 在港 {{v3}} 隻"),
  pullingData: r("正在拉取…", "Pulling...", "取得中…"),
  inTransit: r("行驶中", "In Transit", "航行中"),
  averageSpeed: r("平均速度", "Average Speed", "平均速度"),
  speedDistribution: r("速度分布", "Speed Distribution", "速度分布"),
  data: r("数据：", "Data:", "データ："),
  updatedOn: r("· 更新于", "· Updated on", "· 更新"),
};
