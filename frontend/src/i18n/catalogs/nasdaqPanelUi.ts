import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const NASDAQ_PANEL_TEXT: Record<string, Trio> = {
  nasdaqCompositeIndex: r("纳斯达克综合指数", "NASDAQ Composite Index", "ナスダック総合指数"),
  refresh: r("刷新", "Refresh", "更新"),
  nasdaqComDailyClose: r("NASDAQCOM · 每日收盘 · 非盘中实时行情", "NASDAQCOM · Daily Close · Non-Real-Time", "NASDAQCOM · 毎日終値 · 非リアルタイム"),
  loading: r("加载中…", "Loading…", "読み込み中…"),
  point: r("点", "Point", "ポイント"),
  close: r("收盘", "Close", "終値"),
  pointSlash: r("点 /", "Point /", "ポイント /"),
  previousEffectiveClose: r("较前一有效收盘日", "Previous Effective Close", "前日有効終値"),
  historyRange: r("历史范围", "History Range", "履歴範囲"),
  oneMonth: r("1 个月", "1 Month", "1ヶ月"),
  threeMonths: r("3 个月", "3 Months", "3ヶ月"),
  oneYear: r("1 年", "1 Year", "1年"),
  fiveYears: r("5 年", "5 Years", "5年"),
  nasdaqFredSourceDataNote: r("Nasdaq / FRED 来源与数据说明", "Nasdaq / FRED Source and Data Note", "ナスダック / FRED 来源とデータ説明"),
};
