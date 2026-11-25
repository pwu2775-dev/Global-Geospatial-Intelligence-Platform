/**
 * 翻译引擎核心：键解析（点路径）、插值、复数、缺失键回退中文 + 开发警告。
 *
 * 与 react-i18next 的差异：
 *  - 用静态词典（zh-CN 为全量 truth source，en/ja 为 DeepPartial）做编译期键校验，
 *    不引入运行时资源解析器；
 *  - 缺失键永不抛错：先回退中文，再回退键名本身；开发环境 console.warn。
 */

import { useLanguageStore } from "./store";
import type { Language } from "./types";
import zhCN, { type Translation } from "./locales/zh-CN";
import en from "./locales/en";
import ja from "./locales/ja";

/** 语言 → 词典（en/ja 是 partial，缺失时由 getText 回退中文）。 */
const DICTS: Record<Language, Record<string, unknown>> = {
  "zh-CN": zhCN as unknown as Record<string, unknown>,
  en: en as unknown as Record<string, unknown>,
  ja: ja as unknown as Record<string, unknown>,
};

type InterpValues = Record<string, string | number>;

/**
 * 按点路径取值。返回 undefined 表示该语言词典里没有此键（需要回退）。
 * 路径形如 "landing.features.track.title"；也接受 "landing" 直接取整个对象。
 */
function nestedGet(obj: Record<string, unknown>, path: string): unknown {
  let cur: unknown = obj;
  for (const seg of path.split(".")) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[seg];
  }
  return cur;
}

/** 把 {{name}} 占位符替换为值；plurals 对象按 count 选 one/other。 */
function interpolate(template: string, values?: InterpValues, count?: number): string {
  let out = template;
  if (count != null) {
    const rule = new Intl.PluralRules("en").select(count);
    const key = rule === "one" ? "one" : "other";
    out = (values?.[key] as string) ?? out;
  }
  if (values) {
    for (const [k, v] of Object.entries(values)) {
      if (k === "one" || k === "other") continue;
      // 用 split/join 或全局正则做到 replaceAll 的效果（target 是 ES2020，无 replaceAll）
      out = out.split(`{{${k}}}`).join(String(v));
    }
  }
  return out;
}

let warned = new Set<string>();

/**
 * 取翻译文本。
 * @param path  点路径键，如 "common.enterMap"（用 satisfies 约束 + t() 的泛型保证合法）。
 * @param values 插值 / 复数参数；复数对象 { one, other } 与 count 一起使用时生效。
 * @param count  复数数量（可选）。
 */
export function translate(
  language: Language,
  path: string,
  values?: InterpValues,
  count?: number,
): string {
  const own = nestedGet(DICTS[language], path);
  if (own !== undefined) {
    if (typeof own === "string") return interpolate(own, values, count);
    if (typeof own === "object") {
      // 值本身就是复数对象 { one, other }
      if (count != null && "one" in (own as object)) {
        const rule = new Intl.PluralRules("en").select(count);
        const key = rule === "one" ? "one" : "other";
        const v = (own as Record<string, unknown>)[key];
        if (typeof v === "string") return interpolate(v, values);
      }
      // 兜底：字符串化（一般不会走到这，词典里对象通常只作命名空间）
    }
  }
  // 回退中文
  const zh = nestedGet(zhCN as unknown as Record<string, unknown>, path);
  if (typeof zh === "string") {
    devWarn(language, path);
    return interpolate(zh, values, count);
  }
  if (zh !== undefined && typeof zh === "object" && count != null && "one" in (zh as object)) {
    const rule = new Intl.PluralRules("en").select(count);
    const key = rule === "one" ? "one" : "other";
    const v = (zh as Record<string, unknown>)[key];
    if (typeof v === "string") {
      devWarn(language, path);
      return interpolate(v, values);
    }
  }
  // 连中文都没有：回退键名（开发期错误标识）
  devWarn(language, path);
  return path;
}

function devWarn(language: Language, path: string): void {
  if (import.meta.env.PROD) return;
  const key = `${language}:${path}`;
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(`[i18n] 缺失「${path}」在 ${language} 中的翻译，已回退到中文。`);
}

// ─── React hook 层（在 createI18n.tsx 里定义 Provider，这里只提供纯函数）────────

/** 生成对外使用的 t 函数（绑定当前语言，供 React 组件 / 工具函数调用）。 */
export function makeT(language: Language) {
  // 泛型约束键必须来自基准语言，但运行时仍按语言查表
  return <K extends FlattenKeys<Translation>>(
    path: K & string,
    values?: InterpValues,
    count?: number,
  ): string => translate(language, path as string, values, count);
}

/** 把嵌套对象拍平成点路径联合类型（用于 t() 的编译期键提示）。 */
type FlattenKeys<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends object
    ? FlattenKeys<T[K], `${P}${K}.`>
    : `${P}${K}`;
}[keyof T & string];

export type TFunction = ReturnType<typeof makeT>;

/** 宽松版 t：键不限于编译期字典（跨组件传函数、数据驱动键的场景用）。 */
export type TLoose = (path: string, values?: InterpValues, count?: number) => string;

/** 把严格 t 交给需要宽松签名的回调（数据驱动键的工具栏 / 表格等）。 */
export function asLoose(t: TFunction): TLoose {
  return (path, values, count) => t(path as Parameters<TFunction>[0], values, count);
}

/** 便捷导出：直接读当前语言并翻译（非 React 场景 / 模块顶层可用的最近语言）。 */
export const useT = () => makeT(useLanguageStore((s) => s.language));

export { DICTS };