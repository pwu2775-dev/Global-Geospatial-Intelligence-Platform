/**
 * 侧栏「经济」面板（EconomyPanel.tsx）的三语目录。
 * Trio：r(zh-CN, en, ja)；渲染期用 useCatalog(ECONOMY_PANEL_TEXT, "economyPanelUi")。
 *
 * 口径：
 *  - 组件里不再出现任何中文字面量；Hint / 段落标题 / 后缀（免密钥、需密钥）/ 全角括号
 *    拼接一律走本表的 {{占位符}} 模板。
 *  - 国家名不在这里新建名称表，统一走 catalogs/countryNames.ts 的 countryName()。
 *    UN Comtrade 只给 M49 数字码，故本文件只补一张「M49 → ISO3」的代码别名表
 *    （M49_TO_ISO3，纯代码映射，不含任何译名），再交给 countryName 取三语。
 *  - 后端返回的中文名（FRED 22 项、EIA 3 项、世界银行 17 项指标、11 类 HS 商品）
 *    按稳定 id / 代码匹配到本表键，不按中文字符串匹配；匹配不到时回退后端原文。
 *  - 单位与量级后缀（万亿/亿/万、T/B/M）随语言：英文用 T/B/M/K，日文用 兆/億/万。
 *  - 后端长段说明（worldbank.note、未配置密钥的 note）属于数据，保留原文。
 */

import type { Trio } from "../catalog";
import type { Language } from "../types";
import { countryName } from "./countryNames";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const ECONOMY_PANEL_TEXT: Record<string, Trio> = {
  // ── 段落标题（沿用既有键）──
  messageUsTreasuriesTreasuryDepartment: r("美国国债 · 财政部", "US Treasuries · Treasury Department", "アメリカ国債 · 財務省"),
  messageTotalFederalDebt: r("联邦债务总额", "Total Federal Debt", "連邦債務総額"),
  messageUsMacroIndicatorsFred: r("美国宏观指标 · FRED", "US Macro Indicators · FRED", "アメリカマクロ指標 · FRED"),
  messageEnergyPricesEia: r("能源价格 · EIA", "Energy Prices · EIA", "エネルギー価格 · EIA"),
  messageMajorEconomiesWorldBank: r("主要经济体 · 世界银行", "Major Economies · World Bank", "主要経済圏 · 世界銀行"),
  messageStrategicCommodityTradeFlowsUnComtrade: r("战略商品贸易流 · UN Comtrade", "Strategic Commodity Trade Flows · UN Comtrade", "戦略商品取引流動 · UN Comtrade"),
  messageExports: r("出口", "Exports", "輸出"),
  messageImports: r("进口", "Imports", "輸入"),
  messageQuery2023TradeAmount: r("查询 2023 年贸易额", "Query 2023 Trade Amount", "2023年取引額の照会"),

  // ── 段落右侧后缀 ──
  noKeyRequired: r("免密钥", "No API key required", "APIキー不要"),
  apiKeyRequired: r("需密钥", "API key required", "APIキーが必要"),
  fredSeriesCount: r("{{n}} 项", "{{n}} series", "{{n}} 系列"),

  // ── 状态 / 提示 ──
  loading: r("加载中…", "Loading…", "読み込み中…"),
  treasuryUnavailable: r(
    "财政部数据暂不可用。",
    "Treasury data is temporarily unavailable.",
    "財務省データは一時的に利用できません。",
  ),
  worldBankUnavailable: r(
    "世界银行数据暂不可用，请稍后重试。",
    "World Bank data is temporarily unavailable. Try again later.",
    "世界銀行データは一時的に利用できません。しばらくしてから再試行してください。",
  ),
  indicatorNoData: r("该指标暂无数据。", "No data for this indicator.", "この指標のデータはありません。"),
  annualOfficialStatistic: r("年度官方统计", "Annual official statistics", "年次公式統計"),
  tradeQuerying: r(
    "查询中…（UN Comtrade 逐国查询，首次约需 30-60 秒，之后有缓存）",
    "Querying… (UN Comtrade is queried country by country; the first run takes about 30-60 s, then it is cached)",
    "照会中…（UN Comtrade は国別に照会するため、初回は約 30〜60 秒かかります。以降はキャッシュされます）",
  ),
  tradeNoData: r(
    "未取得数据，可能触发了接口速率限制，请稍后重试。",
    "No data returned. The API rate limit may have been hit; try again later.",
    "データを取得できませんでした。API のレート制限に達した可能性があります。しばらくしてから再試行してください。",
  ),

  // ── 模板 ──
  /** 下拉项：指标名 + 单位，全角括号只在中文里出现。 */
  indicatorWithUnit: r("{{name}}（{{unit}}）", "{{name}} ({{unit}})", "{{name}}（{{unit}}）"),
  /** 量级拼接：{{value}} 已按语言分组，{{scale}} 是万亿/亿/万 或 T/B/M，{{unit}} 可为空。 */
  scaledValue: r("{{value}} {{scale}}{{unit}}", "{{value}} {{scale}} {{unit}}", "{{value}}{{scale}}{{unit}}"),
  /** 贸易商品下拉项。 */
  tradeCommodityOption: r("HS{{code}} · {{name}}", "HS{{code}} · {{name}}", "HS{{code}} · {{name}}"),

  // ── 量级后缀 ──
  scaleTrillion: r("万亿", "T", "兆"),
  scaleBillion: r("十亿", "B", "十億"),
  scaleHundredMillion: r("亿", "100M", "億"),
  scaleMillion: r("百万", "M", "百万"),
  scaleTenThousand: r("万", "10K", "万"),
  scaleThousand: r("千", "K", "千"),

  // ── 美国国债券种（后端 security_desc 为英文）──
  treasuryBills: r("短期国库券 (T-Bills)", "Treasury Bills (T-Bills)", "短期国庫証券（T-Bills）"),
  treasuryNotes: r("中期国债 (T-Notes)", "Treasury Notes (T-Notes)", "中期国債（T-Notes）"),
  treasuryBonds: r("长期国债 (T-Bonds)", "Treasury Bonds (T-Bonds)", "長期国債（T-Bonds）"),
  treasuryTips: r("通胀保值债券 (TIPS)", "Treasury Inflation-Protected Securities (TIPS)", "物価連動国債（TIPS）"),

  // ── FRED 分组 ──
  fredGroupRates: r("利率", "Rates", "金利"),
  fredGroupInflation: r("通胀", "Inflation", "インフレ"),
  fredGroupEmployment: r("就业", "Employment", "雇用"),
  fredGroupGrowth: r("增长", "Growth", "成長"),
  fredGroupMoney: r("货币", "Money", "マネー"),
  fredGroupRisk: r("风险", "Risk", "リスク"),
  fredGroupOther: r("其他", "Other", "その他"),

  // ── FRED 22 项指标名（按 series id 匹配）──
  fredNameDgs10: r("10年期国债收益率", "10-Year Treasury Yield", "10年国債利回り"),
  fredNameDgs2: r("2年期国债收益率", "2-Year Treasury Yield", "2年国債利回り"),
  fredNameT10y2y: r("10年-2年利差", "10Y-2Y Spread", "10年−2年スプレッド"),
  fredNameT10y3m: r("10年-3月利差", "10Y-3M Spread", "10年−3か月スプレッド"),
  fredNameFedfunds: r("联邦基金利率", "Federal Funds Rate", "フェデラルファンド金利"),
  fredNameMortgage30us: r("30年期房贷利率", "30-Year Mortgage Rate", "30年住宅ローン金利"),
  fredNameCpiaucsl: r("消费者价格指数 CPI", "Consumer Price Index (CPI)", "消費者物価指数（CPI）"),
  fredNamePcepilfe: r("核心PCE物价指数", "Core PCE Price Index", "コア PCE 物価指数"),
  fredNameT5yie: r("5年期盈亏平衡通胀率", "5-Year Breakeven Inflation", "5年ブレークイーブン・インフレ率"),
  fredNameUnrate: r("失业率", "Unemployment Rate", "失業率"),
  fredNamePayems: r("非农就业人数", "Nonfarm Payrolls", "非農業部門雇用者数"),
  fredNameIcsa: r("初请失业金人数", "Initial Jobless Claims", "新規失業保険申請件数"),
  fredNameGdpc1: r("实际GDP", "Real GDP", "実質 GDP"),
  fredNameIndpro: r("工业生产指数", "Industrial Production Index", "鉱工業生産指数"),
  fredNameRsafs: r("零售销售额", "Retail Sales", "小売売上高"),
  fredNameHoust: r("新屋开工", "Housing Starts", "住宅着工件数"),
  fredNameUmcsent: r("密歇根消费者信心", "Michigan Consumer Sentiment", "ミシガン大学消費者信頼感"),
  fredNameM2sl: r("M2货币供应量", "M2 Money Stock", "M2 マネーストック"),
  fredNameGfdebtn: r("联邦政府债务", "Federal Government Debt", "連邦政府債務"),
  fredNameVixcls: r("VIX波动率指数", "VIX Volatility Index", "VIX ボラティリティ指数"),
  fredNameBamlh0a0hym2: r("高收益债利差", "High-Yield Bond Spread", "ハイイールド債スプレッド"),
  fredNameDtwexbgs: r("美元贸易加权指数", "Trade-Weighted Dollar Index", "貿易加重ドル指数"),

  // ── EIA 3 项能源价格名（按 series id 匹配）──
  eiaNameRwtc: r("WTI 原油现货", "WTI Crude Spot", "WTI 原油スポット"),
  eiaNameRbrte: r("Brent 原油现货", "Brent Crude Spot", "ブレント原油スポット"),
  eiaNameRngwhhd: r("亨利港天然气", "Henry Hub Natural Gas", "ヘンリーハブ天然ガス"),

  // ── 世界银行 17 项指标名（按指标代码匹配）──
  wbGdp: r("GDP 总量", "GDP", "GDP"),
  wbGdpPerCapita: r("人均 GDP", "GDP per capita", "一人当たり GDP"),
  wbGdpGrowth: r("GDP 增长率", "GDP growth", "GDP 成長率"),
  wbInflation: r("通货膨胀率", "Inflation", "インフレ率"),
  wbUnemployment: r("失业率", "Unemployment rate", "失業率"),
  wbMilitaryShare: r("军费占GDP比重", "Military expenditure share of GDP", "軍事支出の GDP 比"),
  wbExportsShare: r("出口占GDP比重", "Exports share of GDP", "輸出の GDP 比"),
  wbAirPassengers: r("航空载客量（注册承运人）", "Air passengers carried", "航空旅客数"),
  wbAirDepartures: r("航空起飞次数（注册承运人）", "Air carrier departures", "航空便の出発回数"),
  wbAirFreight: r("航空货运周转量", "Air freight volume", "航空貨物輸送量"),
  wbContainerPort: r("集装箱港口运输量", "Container port traffic", "港湾コンテナ取扱量"),
  wbRailFreight: r("铁路货运周转量", "Rail freight volume", "鉄道貨物輸送量"),
  wbRailPassengers: r("铁路客运周转量", "Rail passenger volume", "鉄道旅客輸送量"),
  wbRailLength: r("铁路线路长度", "Rail route length", "鉄道路線延長"),
  wbPopulation: r("人口规模", "Population", "人口"),
  wbBirthRate: r("粗出生率", "Crude birth rate", "粗出生率"),
  wbDeathRate: r("粗死亡率", "Crude death rate", "粗死亡率"),

  // ── 战略商品（HS 2 位码）──
  tradeCommodityFuel: r("矿物燃料/石油", "Mineral fuels / petroleum", "鉱物性燃料／石油"),
  tradeCommodityElectrical: r("电机电气设备", "Electrical machinery", "電気機器"),
  tradeCommodityMachinery: r("机械设备", "Machinery", "機械類"),
  tradeCommodityVehicles: r("车辆", "Vehicles", "車両"),
  tradeCommoditySteel: r("钢铁", "Iron and steel", "鉄鋼"),
  tradeCommodityOres: r("矿砂/矿渣", "Ores and slag", "鉱石／スラグ"),
  tradeCommodityCereals: r("谷物", "Cereals", "穀物"),
  tradeCommodityPharma: r("药品", "Pharmaceuticals", "医薬品"),
  tradeCommodityAircraft: r("航空器", "Aircraft", "航空機"),
  tradeCommodityArms: r("武器弹药", "Arms and ammunition", "武器・弾薬"),
  tradeCommodityPrecious: r("贵金属/宝石", "Precious metals / gems", "貴金属／宝石"),

  // ── 单位（键是后端返回的中文单位串，属于已知枚举映射，不做中文字符串匹配判断）──
  unitPercent: r("%", "%", "%"),
  unitIndex: r("指数", "index", "指数"),
  unitUsd: r("美元", "USD", "米ドル"),
  unitUsdPerPerson: r("美元/人", "USD/person", "米ドル／人"),
  unitMillionUsd: r("百万美元", "USD million", "百万米ドル"),
  unitBillionUsd: r("十亿美元", "USD billion", "十億米ドル"),
  unitThousandPersons: r("千人", "thousand persons", "千人"),
  unitPersons: r("人", "persons", "人"),
  unitThousandUnits: r("千套", "thousand units", "千戸"),
  unitPassengers: r("人次", "passengers", "人"),
  unitDepartures: r("架次", "departures", "回"),
  unitMillionTonneKm: r("百万吨公里", "million tonne-km", "百万トンキロ"),
  unitMillionPassengerKm: r("百万人公里", "million passenger-km", "百万人キロ"),
  unitKm: r("公里", "km", "km"),
  unitTeu: r("TEU", "TEU", "TEU"),
  unitPerMille: r("‰", "‰", "‰"),
  unitUsdPerBarrel: r("美元/桶", "USD/barrel", "米ドル／バレル"),
  unitUsdPerMillionBtu: r("美元/百万英热", "USD/million Btu", "米ドル／百万 Btu"),
};

/** 美国财政部 security_desc → 目录键（后端给的是英文原始描述）。 */
export const TREASURY_NAME_KEY: Record<string, string> = {
  "Treasury Bills": "treasuryBills",
  "Treasury Notes": "treasuryNotes",
  "Treasury Bonds": "treasuryBonds",
  "Treasury Inflation-Protected Securities (TIPS)": "treasuryTips",
};

/** FRED 后端分组中文名 → 目录键。 */
export const FRED_GROUP_KEY: Record<string, string> = {
  "利率": "fredGroupRates",
  "通胀": "fredGroupInflation",
  "就业": "fredGroupEmployment",
  "增长": "fredGroupGrowth",
  "货币": "fredGroupMoney",
  "风险": "fredGroupRisk",
};

/** FRED series id（大写）→ 目录键。 */
export const FRED_NAME_KEY: Record<string, string> = {
  DGS10: "fredNameDgs10",
  DGS2: "fredNameDgs2",
  T10Y2Y: "fredNameT10y2y",
  T10Y3M: "fredNameT10y3m",
  FEDFUNDS: "fredNameFedfunds",
  MORTGAGE30US: "fredNameMortgage30us",
  CPIAUCSL: "fredNameCpiaucsl",
  PCEPILFE: "fredNamePcepilfe",
  T5YIE: "fredNameT5yie",
  UNRATE: "fredNameUnrate",
  PAYEMS: "fredNamePayems",
  ICSA: "fredNameIcsa",
  GDPC1: "fredNameGdpc1",
  INDPRO: "fredNameIndpro",
  RSAFS: "fredNameRsafs",
  HOUST: "fredNameHoust",
  UMCSENT: "fredNameUmcsent",
  M2SL: "fredNameM2sl",
  GFDEBTN: "fredNameGfdebtn",
  VIXCLS: "fredNameVixcls",
  BAMLH0A0HYM2: "fredNameBamlh0a0hym2",
  DTWEXBGS: "fredNameDtwexbgs",
};

/** EIA series id（大写）→ 目录键。 */
export const EIA_NAME_KEY: Record<string, string> = {
  RWTC: "eiaNameRwtc",
  RBRTE: "eiaNameRbrte",
  RNGWHHD: "eiaNameRngwhhd",
};

/** 世界银行指标代码 → 目录键。 */
export const WB_INDICATOR_KEY: Record<string, string> = {
  "NY.GDP.MKTP.CD": "wbGdp",
  "NY.GDP.PCAP.CD": "wbGdpPerCapita",
  "NY.GDP.MKTP.KD.ZG": "wbGdpGrowth",
  "FP.CPI.TOTL.ZG": "wbInflation",
  "SL.UEM.TOTL.ZS": "wbUnemployment",
  "MS.MIL.XPND.GD.ZS": "wbMilitaryShare",
  "NE.EXP.GNFS.ZS": "wbExportsShare",
  "IS.AIR.PSGR": "wbAirPassengers",
  "IS.AIR.DPRT": "wbAirDepartures",
  "IS.AIR.GOOD.MT.K1": "wbAirFreight",
  "IS.SHP.GOOD.TU": "wbContainerPort",
  "IS.RRS.GOOD.MT.K6": "wbRailFreight",
  "IS.RRS.PASG.KM": "wbRailPassengers",
  "IS.RRS.TOTL.KM": "wbRailLength",
  "SP.POP.TOTL": "wbPopulation",
  "SP.DYN.CBRT.IN": "wbBirthRate",
  "SP.DYN.CDRT.IN": "wbDeathRate",
};

/** HS 2 位商品码 → 目录键。 */
export const TRADE_COMMODITY_KEY: Record<string, string> = {
  "27": "tradeCommodityFuel",
  "85": "tradeCommodityElectrical",
  "84": "tradeCommodityMachinery",
  "87": "tradeCommodityVehicles",
  "72": "tradeCommoditySteel",
  "26": "tradeCommodityOres",
  "10": "tradeCommodityCereals",
  "30": "tradeCommodityPharma",
  "88": "tradeCommodityAircraft",
  "93": "tradeCommodityArms",
  "71": "tradeCommodityPrecious",
};

/** 后端中文单位串 → 目录键。 */
export const UNIT_KEY: Record<string, string> = {
  "%": "unitPercent",
  "指数": "unitIndex",
  "美元": "unitUsd",
  "美元/人": "unitUsdPerPerson",
  "百万美元": "unitMillionUsd",
  "十亿美元": "unitBillionUsd",
  "千人": "unitThousandPersons",
  "人": "unitPersons",
  "千套": "unitThousandUnits",
  "人次": "unitPassengers",
  "架次": "unitDepartures",
  "百万吨公里": "unitMillionTonneKm",
  "百万人公里": "unitMillionPassengerKm",
  "公里": "unitKm",
  "TEU": "unitTeu",
  "‰": "unitPerMille",
  "美元/桶": "unitUsdPerBarrel",
  "美元/百万英热": "unitUsdPerMillionBtu",
};

/** 单位的量级语义：决定数值怎么摆（百分比 / 指数 / 美元大数 / 普通计数）。 */
export type UnitKind = "percent" | "index" | "usd" | "plain";

export const UNIT_KIND: Record<string, UnitKind> = {
  "%": "percent",
  "指数": "index",
  "美元": "usd",
  "百万美元": "usd",
  "十亿美元": "usd",
};

/** 已知单位取三语，未知单位原样返回（后端可能新增单位）。 */
export function unitText(unit: string, language: Language): string {
  const key = UNIT_KEY[unit];
  return key ? ECONOMY_PANEL_TEXT[key][language] || unit : unit;
}

/** 单位语义，未知按普通计数处理。 */
export function unitKind(unit: string): UnitKind {
  return UNIT_KIND[unit] ?? "plain";
}

/**
 * UN Comtrade 只返回 M49 数字报告国代码；这里只做代码别名，译名仍取 countryNames。
 */
export const M49_TO_ISO3: Record<string, string> = {
  "842": "USA",
  "156": "CHN",
  "276": "DEU",
  "392": "JPN",
  "643": "RUS",
  "699": "IND",
  "826": "GBR",
  "250": "FRA",
  "410": "KOR",
  "76": "BRA",
};

/** M49 / ISO3 / ISO2 代码 → 三语国家名；查不到返回 undefined（调用方回退后端原文）。 */
export function tradeCountryName(
  code: number | string | null | undefined,
  language: Language,
): string | undefined {
  if (code == null || code === "") return undefined;
  const raw = String(code).trim().toUpperCase();
  return countryName(M49_TO_ISO3[raw] ?? raw, language);
}
