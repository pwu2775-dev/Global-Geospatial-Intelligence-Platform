/**
 * 搜索请求要发给 Nominatim 的 Accept-Language 回退链。
 *
 * 之前前端从不传 language，后端默认写死 "en"——不管界面还是浏览器是什么
 * 语言，搜索结果的地名永远只显示英文。这里改成：界面语言优先（随界面语言切换），
 * 再叠加浏览器自身的语言偏好（用户可能就是想搜/看某个特定语言的结果），
 * 最后兜底英文，保证覆盖率不降。
 *
 * 界面语言 → 对应搜索语言标签的映射要保守：zh-CN 用 "zh-CN,zh"，ja 用 "ja"，
 * en 用 "en"。不把界面语言之外的东西硬塞进链首。
 */

import { currentLanguage } from "../i18n";

const UI_LANGUAGE_TAGS: Record<string, string[]> = {
  "zh-CN": ["zh-CN", "zh"],
  en: ["en"],
  ja: ["ja"],
};

export function preferredSearchLanguages(): string {
  const uiLang = currentLanguage();
  const chain = [...(UI_LANGUAGE_TAGS[uiLang] ?? ["en"])];
  for (const l of navigator.languages ?? [navigator.language]) {
    if (l && !chain.includes(l)) chain.push(l);
  }
  if (!chain.includes("en")) chain.push("en");
  return chain.join(",");
}
