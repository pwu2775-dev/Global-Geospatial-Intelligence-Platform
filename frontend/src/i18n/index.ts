/**
 * i18n 公共出口。
 *
 *   - useI18n / useLanguage / I18nProvider  —— React 层
 *   - makeT / translate                    —— 纯函数层（非 React 工具 / 标注）
 *   - formatNumber / formatDateTime / formatTime / formatRelative —— Intl 格式化
 *   - useLanguageStore / currentLanguage   —— 语言状态
 *   - detectLanguage / LANGUAGES / Language —— 类型与探测
 */

export { I18nProvider, useI18n, useLanguage } from "./createI18n";
export { makeT, translate, asLoose } from "./engine";
export type { TFunction, TLoose } from "./engine";
export { useLanguageStore, currentLanguage } from "./store";
export { formatNumber, formatDecimal, formatDateTime, formatTime, formatRelative, localeTag } from "./format";
export { detectLanguage, LANGUAGES, LANG_STORAGE_KEY } from "./types";
export type { Language } from "./types";
export type { Translation } from "./locales/zh-CN";
