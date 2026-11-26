import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const FOREX_PANEL_TEXT: Record<string, Trio> = {
  globalForexHistoricalReferenceRates: r("全球外汇 · 历史与参考汇率分析", "Global Forex · Historical and Reference Rates Analysis", "グローバル為替 · 歴史的および参照レート分析"),
};
