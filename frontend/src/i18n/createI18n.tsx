/**
 * i18n 顶层 Provider 与 hook。
 *
 * 设计：hook 直接订阅 zustand store（不依赖 React context），因此在任何组件、
 * 任何测试里都能直接用，无需包 Provider。Provider 只负责把 <html lang> 同步到
 * 当前语言（供 :lang() 字体选择、无障碍与搜索引擎使用），在 App 顶层挂一次即可。
 *
 * 组件内：
 *   const { t, language } = useI18n();
 *   t("common.enterMap")            // 编译期键校验
 *   t("header.updatedAt", { rel })  // 插值
 */

import { useEffect, useMemo, type ReactNode } from "react";
import { makeT, type TFunction } from "./engine";
import { useLanguageStore } from "./store";
import type { Language } from "./types";

export interface I18nValue {
  language: Language;
  t: TFunction;
  setLanguage: (l: Language) => void;
}

/** 订阅当前语言并返回翻译函数；无需 Provider。 */
export function useI18n(): I18nValue {
  const language = useLanguageStore((s) => s.language);
  const setLanguage = useLanguageStore((s) => s.setLanguage);
  // 语言不变时 t 保持同一引用，避免子组件无谓重渲染
  const t = useMemo(() => makeT(language), [language]);
  return { language, t, setLanguage };
}

/** 仅取语言（不触发 t 函数重建）。 */
export function useLanguage(): Language {
  return useLanguageStore((s) => s.language);
}

/** 同步 <html lang>。在 App 顶层挂一次即可；不渲染任何 DOM。 */
export function I18nProvider({ children }: { children?: ReactNode }) {
  const language = useLanguageStore((s) => s.language);
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  return <>{children}</>;
}