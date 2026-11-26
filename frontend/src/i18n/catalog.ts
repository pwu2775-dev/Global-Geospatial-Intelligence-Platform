/**
 * 大表文案（图例、图层说明、数据源长文、城市、预设）不塞进 Translation，
 * 避免把 t() 的键联合类型撑到拖慢 tsc。每条是三语齐全的 Trio。
 *
 * 缺 en/ja 时回退中文，开发环境对每个 id 只警告一次。
 * 不要在模块顶层调用 textOf / useCatalog：语言切换后不会更新。
 * 组件里用 useCatalog，或在渲染函数里把 language 传进去。
 */

import { useMemo } from "react";
import { useI18n } from "./createI18n";
import type { Language } from "./types";

export type Trio = { "zh-CN": string; en: string; ja: string };

const warned = new Set<string>();

function devWarn(lang: Language, ns: string, id: string): void {
  if (lang === "zh-CN") return;
  try {
    if (import.meta.env?.PROD) return;
  } catch {
    /* 非 Vite 环境（纯 node）照常警告一次 */
  }
  const key = `${lang}:${ns}:${id}`;
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(`[i18n] 缺失「${ns}.${id}」在 ${lang} 中的翻译，已回退到中文。`);
}

/** 按语言取一条文案。row 缺失或该语言为空时回退中文。 */
export function textOf(
  lang: Language,
  row: Trio | undefined,
  ns: string,
  id: string,
  zhFallback = "",
): string {
  const zh = row?.["zh-CN"] || zhFallback;
  if (!row || lang === "zh-CN") {
    if (!row) devWarn(lang, ns, id);
    return zh;
  }
  const own = row[lang];
  if (own) return own;
  devWarn(lang, ns, id);
  return zh;
}

/** {{name}} 插值。与引擎同一写法，给目录文案用。 */
export function fill(template: string, values: Record<string, string | number>): string {
  let out = template;
  for (const [k, v] of Object.entries(values)) out = out.split(`{{${k}}}`).join(String(v));
  return out;
}

/** 渲染期查表。语言变化时闭包更新，因此不要放到模块顶层。 */
export function useCatalog(table: Record<string, Trio>, ns: string) {
  const { language } = useI18n();
  return useMemo(() => {
    return (id: string, values?: Record<string, string | number>) => {
      const raw = textOf(language, table[id], ns, id);
      return values ? fill(raw, values) : raw;
    };
  }, [language, table, ns]);
}

/** 测试用：返回三语里有空串的 id。 */
export function incompleteIds(table: Record<string, Trio>): string[] {
  const bad: string[] = [];
  for (const [id, row] of Object.entries(table)) {
    if (!row?.["zh-CN"] || !row.en || !row.ja) bad.push(id);
  }
  return bad;
}
