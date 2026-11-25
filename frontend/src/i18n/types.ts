/**
 * 多语言类型定义。
 *
 * 架构约定：
 *  - zh-CN 是「基准语言」，其类型 `Translation` 是全部键的唯一 truth source。
 *    en / ja 用 `DeepPartial<Translation>` 约束，键写错、多写都会 tsc 报错，
 *    缺键则运行时回退到中文。
 *  - 语言代码只允许这三个值（后端 / 日志 / 导出文件里也复用同一集合）。
 */

export type Language = "zh-CN" | "en" | "ja";

export const LANGUAGES: { id: Language; label: string }[] = [
  { id: "zh-CN", label: "简体中文" },
  { id: "en", label: "English" },
  { id: "ja", label: "日本語" },
];

/** 递归地把 T 的所有属性变为可选（用于 en / ja 的 partial 翻译）。 */
export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K];
};

/** 递归地把字面量类型拓宽为原始类型（"进入地图" → string，保留嵌套结构）。 */
export type DeepWiden<T> = T extends string
  ? string
  : T extends number
    ? number
    : T extends boolean
      ? boolean
      : T extends readonly (infer U)[]
        ? DeepWiden<U>[]
        : { [K in keyof T]: DeepWiden<T[K]> };

/** 语言探测：首次访问按 navigator.language 匹配；zh*→zh-CN，ja*→ja，其余→en。 */
export function detectLanguage(nav?: Pick<Navigator, "language" | "languages">): Language {
  const primary = nav?.language?.toLowerCase() ?? "";
  const list = (nav?.languages ?? [primary]).map((l) => l.toLowerCase());
  for (const l of [primary, ...list]) {
    if (!l) continue;
    if (l.startsWith("ja")) return "ja";
    if (l.startsWith("zh")) return "zh-CN";
  }
  return "en";
}

/** localStorage 键：与 appearanceStore（ggip-appearance）等保持 ggip- 前缀一致。 */
export const LANG_STORAGE_KEY = "ggip-locale";