import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const FOREX_INTRADAY_PANEL_TEXT: Record<string, Trio> = {
  minuteQuotesOptional: r("分钟行情（可选）", "Minute Quotes (Optional)", "分足チャート（オプション）"),
  collapse: r("收起", "Collapse", "折りたたむ"),
  expand: r("展开", "Expand", "展開"),
  twelveDataRequest: r("Twelve Data · 按需请求，可能受市场休市、套餐覆盖与额度影响；再分发权限须由账户确认。当前币对", "Twelve Data · On-Demand Requests, May Be Affected by Market Closures, Plan Coverage, and Quota; Redistribution Rights Must Be Confirmed by Account. Current Currency Pair", "Twelve Data · 必要に応じてリクエスト、市場休場、プランのカバレッジ、クォータにより影響を受ける可能性があります；再配布権限はアカウント確認が必要です。現在の通貨ペア"),
  configureTwelveDataKey: r("配置 Twelve Data 密钥可用分钟行情。", "Configure Twelve Data Key to Enable Minute Quotes.", "Twelve Data キーを設定して分足チャートを有効化します。"),
  openKeyManagement: r("打开密钥管理", "Open Key Management", "キー管理を開く"),
  loading: r("加载中…", "Loading…", "読み込み中…"),
  manualLoadQuotes: r("手动加载报价与5分钟图", "Manual Load Quotes and 5-Minute Chart", "手動でレートと5分足チャートを読み込む"),
  quote: r("报价：", "Quote:", "レート："),
  upstreamTime: r("· 上游时间：", "· Upstream Time:", "・ 上流時間："),
  unknown: r("未知", "Unknown", "不明"),
  intervalClosePrice: r("{{v1}}/{{v2}} 5分钟收盘价", "{{v1}}/{{v2}} 5 minute close price", "{{v1}}/{{v2}} 5分間終値"),
};
