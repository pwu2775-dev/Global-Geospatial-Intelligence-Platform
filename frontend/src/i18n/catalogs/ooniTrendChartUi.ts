import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const OONI_TREND_CHART_TEXT: Record<string, Trio> = {
  noTrendData: r("当前时段没有趋势数据", "No trend data for this period", "この期間のトレンドデータはありません"),
  dailyMeasurements: r("每日测量结果", "Daily measurements", "日別の測定結果"),
  ooniDailyTrends: r("OONI 每日正常、异常和失败测量趋势", "OONI daily normal, anomalous, and failed measurement trends", "OONIの日別の正常、異常、および失敗した測定のトレンド"),
};
