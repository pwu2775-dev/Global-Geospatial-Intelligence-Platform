/**
 * 国家/地区名称三语目录（ISO 3166-1 alpha-3 为稳定 id）。
 *
 * 后端（世界银行 / UN Comtrade / EIA / UNCTAD 等）返回的 country 字段是中文基准名，
 * 前端一律按返回的 ISO 代码在本表取名，不在渲染里做中文字符串匹配。
 * 拿不准的通行译名按「保留英文原名」处理，并在 docs/i18n-glossary.md 记录。
 */

import type { Trio } from "../catalog";
import type { Language } from "../types";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const COUNTRY_NAMES = {
  USA: r("美国", "United States", "アメリカ"),
  CYP: r("塞浦路斯", "Cyprus", "キプロス"),
  MLT: r("马耳他", "Malta", "マルタ"),
  CHN: r("中国", "China", "中国"),
  JPN: r("日本", "Japan", "日本"),
  DEU: r("德国", "Germany", "ドイツ"),
  GBR: r("英国", "United Kingdom", "イギリス"),
  FRA: r("法国", "France", "フランス"),
  IND: r("印度", "India", "インド"),
  ITA: r("意大利", "Italy", "イタリア"),
  BRA: r("巴西", "Brazil", "ブラジル"),
  CAN: r("加拿大", "Canada", "カナダ"),
  RUS: r("俄罗斯", "Russia", "ロシア"),
  KOR: r("韩国", "South Korea", "韓国"),
  AUS: r("澳大利亚", "Australia", "オーストラリア"),
  ESP: r("西班牙", "Spain", "スペイン"),
  MEX: r("墨西哥", "Mexico", "メキシコ"),
  IDN: r("印度尼西亚", "Indonesia", "インドネシア"),
  TUR: r("土耳其", "Türkiye", "トルコ"),
  SAU: r("沙特阿拉伯", "Saudi Arabia", "サウジアラビア"),
  NLD: r("荷兰", "Netherlands", "オランダ"),
  CHE: r("瑞士", "Switzerland", "スイス"),
  POL: r("波兰", "Poland", "ポーランド"),
  SWE: r("瑞典", "Sweden", "スウェーデン"),
  BEL: r("比利时", "Belgium", "ベルギー"),
  ARG: r("阿根廷", "Argentina", "アルゼンチン"),
  NOR: r("挪威", "Norway", "ノルウェー"),
  AUT: r("奥地利", "Austria", "オーストリア"),
  IRN: r("伊朗", "Iran", "イラン"),
  ISR: r("以色列", "Israel", "イスラエル"),
  ZAF: r("南非", "South Africa", "南アフリカ"),
  EGY: r("埃及", "Egypt", "エジプト"),
  NGA: r("尼日利亚", "Nigeria", "ナイジェリア"),
  PAK: r("巴基斯坦", "Pakistan", "パキスタン"),
  BGD: r("孟加拉国", "Bangladesh", "バングラデシュ"),
  VNM: r("越南", "Vietnam", "ベトナム"),
  THA: r("泰国", "Thailand", "タイ"),
  MYS: r("马来西亚", "Malaysia", "マレーシア"),
  SGP: r("新加坡", "Singapore", "シンガポール"),
  PHL: r("菲律宾", "Philippines", "フィリピン"),
  UKR: r("乌克兰", "Ukraine", "ウクライナ"),
  ROU: r("罗马尼亚", "Romania", "ルーマニア"),
  CZE: r("捷克", "Czechia", "チェコ"),
  GRC: r("希腊", "Greece", "ギリシャ"),
  PRT: r("葡萄牙", "Portugal", "ポルトガル"),
  FIN: r("芬兰", "Finland", "フィンランド"),
  DNK: r("丹麦", "Denmark", "デンマーク"),
  IRL: r("爱尔兰", "Ireland", "アイルランド"),
  NZL: r("新西兰", "New Zealand", "ニュージーランド"),
  CHL: r("智利", "Chile", "チリ"),
  COL: r("哥伦比亚", "Colombia", "コロンビア"),
  PER: r("秘鲁", "Peru", "ペルー"),
  VEN: r("委内瑞拉", "Venezuela", "ベネズエラ"),
  KAZ: r("哈萨克斯坦", "Kazakhstan", "カザフスタン"),
  ARE: r("阿联酋", "United Arab Emirates", "アラブ首長国連邦"),
  QAT: r("卡塔尔", "Qatar", "カタール"),
  KWT: r("科威特", "Kuwait", "クウェート"),
  IRQ: r("伊拉克", "Iraq", "イラク"),
  MAR: r("摩洛哥", "Morocco", "モロッコ"),
  DZA: r("阿尔及利亚", "Algeria", "アルジェリア"),
  ETH: r("埃塞俄比亚", "Ethiopia", "エチオピア"),
  KEN: r("肯尼亚", "Kenya", "ケニア"),
  GHA: r("加纳", "Ghana", "ガーナ"),
  TZA: r("坦桑尼亚", "Tanzania", "タンザニア"),
  HUN: r("匈牙利", "Hungary", "ハンガリー"),
  BGR: r("保加利亚", "Bulgaria", "ブルガリア"),
  HRV: r("克罗地亚", "Croatia", "クロアチア"),
  SVK: r("斯洛伐克", "Slovakia", "スロバキア"),
  SVN: r("斯洛文尼亚", "Slovenia", "スロベニア"),
  SRB: r("塞尔维亚", "Serbia", "セルビア"),
  LTU: r("立陶宛", "Lithuania", "リトアニア"),
  LVA: r("拉脱维亚", "Latvia", "ラトビア"),
  EST: r("爱沙尼亚", "Estonia", "エストニア"),
  ISL: r("冰岛", "Iceland", "アイスランド"),
  LUX: r("卢森堡", "Luxembourg", "ルクセンブルク"),
  CUB: r("古巴", "Cuba", "キューバ"),
  ECU: r("厄瓜多尔", "Ecuador", "エクアドル"),
  URY: r("乌拉圭", "Uruguay", "ウルグアイ"),
  PRY: r("巴拉圭", "Paraguay", "パラグアイ"),
  BOL: r("玻利维亚", "Bolivia", "ボリビア"),
  MNG: r("蒙古", "Mongolia", "モンゴル"),
  NPL: r("尼泊尔", "Nepal", "ネパール"),
  LKA: r("斯里兰卡", "Sri Lanka", "スリランカ"),
  MMR: r("缅甸", "Myanmar", "ミャンマー"),
  KHM: r("柬埔寨", "Cambodia", "カンボジア"),
  LAO: r("老挝", "Laos", "ラオス"),
  TWN: r("台湾", "Taiwan", "台湾"),
  HKG: r("香港", "Hong Kong", "香港"),
  MAC: r("澳门", "Macao", "マカオ"),
  BLR: r("白俄罗斯", "Belarus", "ベラルーシ"),
  GEO: r("格鲁吉亚", "Georgia", "ジョージア"),
  ARM: r("亚美尼亚", "Armenia", "アルメニア"),
  AZE: r("阿塞拜疆", "Azerbaijan", "アゼルバイジャン"),
  UZB: r("乌兹别克斯坦", "Uzbekistan", "ウズベキスタン"),
  AFG: r("阿富汗", "Afghanistan", "アフガニスタン"),
  SYR: r("叙利亚", "Syria", "シリア"),
  JOR: r("约旦", "Jordan", "ヨルダン"),
  LBN: r("黎巴嫩", "Lebanon", "レバノン"),
  YEM: r("也门", "Yemen", "イエメン"),
  OMN: r("阿曼", "Oman", "オマーン"),
  LBY: r("利比亚", "Libya", "リビア"),
  SDN: r("苏丹", "Sudan", "スーダン"),
  TUN: r("突尼斯", "Tunisia", "チュニジア"),
  SEN: r("塞内加尔", "Senegal", "セネガル"),
  CIV: r("科特迪瓦", "Côte d'Ivoire", "コートジボワール"),
  CMR: r("喀麦隆", "Cameroon", "カメルーン"),
  COD: r("刚果（金）", "DR Congo", "コンゴ民主共和国"),
  AGO: r("安哥拉", "Angola", "アンゴラ"),
  ZMB: r("赞比亚", "Zambia", "ザンビア"),
  ZWE: r("津巴布韦", "Zimbabwe", "ジンバブエ"),
  MOZ: r("莫桑比克", "Mozambique", "モザンビーク"),
  MDG: r("马达加斯加", "Madagascar", "マダガスカル"),
} satisfies Record<string, Trio>;

export type CountryCode = keyof typeof COUNTRY_NAMES;

const names = COUNTRY_NAMES as Record<string, Trio | undefined>;

/** ISO3 或 ISO2 → 三语国家名；查不到返回 undefined（调用方回退后端原文）。 */
export function countryName(code: string | null | undefined, language: Language): string | undefined {
  if (!code) return undefined;
  const row = names[code.toUpperCase()] ?? names[ISO2_TO_ISO3[code.toUpperCase()]];
  if (!row) return undefined;
  return row[language] || row["zh-CN"];
}

/** 少量常见的 ISO2 → ISO3 别名（后端不同接口偶尔给两字母码）。 */
const ISO2_TO_ISO3: Record<string, string> = {
  US: "USA", CN: "CHN", JP: "JPN", DE: "DEU", GB: "GBR", UK: "GBR", FR: "FRA", IN: "IND",
  IT: "ITA", BR: "BRA", CA: "CAN", RU: "RUS", KR: "KOR", AU: "AUS", ES: "ESP", MX: "MEX",
  ID: "IDN", TR: "TUR", SA: "SAU", NL: "NLD", CH: "CHE", PL: "POL", SE: "SWE", BE: "BEL",
  AR: "ARG", NO: "NOR", AT: "AUT", IR: "IRN", IL: "ISR", ZA: "ZAF", EG: "EGY", NG: "NGA",
  PK: "PAK", BD: "BGD", VN: "VNM", TH: "THA", MY: "MYS", SG: "SGP", PH: "PHL", UA: "UKR",
  RO: "ROU", CZ: "CZE", GR: "GRC", PT: "PRT", FI: "FIN", DK: "DNK", IE: "IRL", NZ: "NZL",
  CL: "CHL", CO: "COL", PE: "PER", VE: "VEN", KZ: "KAZ", AE: "ARE", QA: "QAT", KW: "KWT",
  IQ: "IRQ", MA: "MAR", DZ: "DZA", ET: "ETH", KE: "KEN", GH: "GHA", TZ: "TZA", HU: "HUN",
  BG: "BGR", HR: "HRV", SK: "SVK", SI: "SVN", RS: "SRB", LT: "LTU", LV: "LVA", EE: "EST",
  IS: "ISL", LU: "LUX", CU: "CUB", EC: "ECU", UY: "URY", PY: "PRY", BO: "BOL", MN: "MNG",
  NP: "NPL", LK: "LKA", MM: "MMR", KH: "KHM", LA: "LAO", TW: "TWN", HK: "HKG", MO: "MAC",
  BY: "BLR", GE: "GEO", AM: "ARM", AZ: "AZE", UZ: "UZB", AF: "AFG", SY: "SYR", JO: "JOR",
  LB: "LBN", YE: "YEM", OM: "OMN", LY: "LBY", SD: "SDN", TN: "TUN", SN: "SEN", CI: "CIV",
  CM: "CMR", CD: "COD", AO: "AGO", ZM: "ZMB", ZW: "ZWE", MZ: "MOZ", MG: "MDG",
};
