import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const ECONOMY_PANEL_TEXT: Record<string, Trio> = {
  messageUsTreasuriesTreasuryDepartment: r("美国国债 · 财政部", "US Treasuries · Treasury Department", "アメリカ国債 · 財務省"),
  messageTotalFederalDebt: r("联邦债务总额", "Total Federal Debt", "連邦債務総額"),
  messageUsMacroIndicatorsFred: r("美国宏观指标 · FRED", "US Macro Indicators · FRED", "アメリカマクロ指標 · FRED"),
  messageEnergyPricesEia: r("能源价格 · EIA", "Energy Prices · EIA", "エネルギー価格 · EIA"),
  messageMajorEconomiesWorldBank: r("主要经济体 · 世界银行", "Major Economies · World Bank", "主要経済圏 · 世界銀行"),
  messageStrategicCommodityTradeFlowsUnComtrade: r("战略商品贸易流 · UN Comtrade", "Strategic Commodity Trade Flows · UN Comtrade", "戦略商品取引流動 · UN Comtrade"),
  messageExports: r("出口", "Exports", "輸出"),
  messageImports: r("进口", "Imports", "輸入"),
  messageQuery2023TradeAmount: r("查询 2023 年贸易额", "Query 2023 Trade Amount", "2023年取引額の照会"),
};
