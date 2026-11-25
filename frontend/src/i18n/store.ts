/**
 * 语言状态 store（Zustand + persist）。
 *
 * 职责：当前语言、手动切换、持久化到 localStorage（键 ggip-locale）。
 * 首次访问用 navigator.language 探测；一旦用户手动选择就写入并固定。
 * <html lang> 的同步放在 createI18n 的 useEffect 里，避免 store 与 DOM 耦合。
 */

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { detectLanguage, LANG_STORAGE_KEY, type Language } from "./types";

/** 从持久化读数中容错解析语言；非法/缺失回退到探测结果。 */
function bootstrapLanguage(): Language {
  try {
    const raw = localStorage.getItem(LANG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { state?: { language?: Language } };
      const lang = parsed?.state?.language;
      if (lang === "zh-CN" || lang === "en" || lang === "ja") return lang;
    }
  } catch {
    /* 隐私模式 / 损坏的 JSON：走探测。 */
  }
  return detectLanguage(navigator);
}

interface LanguageState {
  language: Language;
  /** 是否由用户手动选择过（用于区分「探测默认」与「显式选择」）。 */
  manual: boolean;
  setLanguage: (lang: Language) => void;
}

export const useLanguageStore = create<LanguageState>()(
  persist(
    (set) => ({
      language: bootstrapLanguage(),
      manual: false,
      setLanguage: (language) => set({ language, manual: true }),
    }),
    { name: LANG_STORAGE_KEY },
  ),
);

/** 非 React 环境（工具函数、地图标注、格式化器）读取当前语言。 */
export function currentLanguage(): Language {
  return useLanguageStore.getState().language;
}