/**
 * 搜索请求要发给 Nominatim 的 Accept-Language 回退链。
 *
 * 之前前端从不传 language，后端默认写死 "en"——不管界面还是浏览器是什么
 * 语言，搜索结果的地名永远只显示英文。这里改成：界面固定用中文优先，
 * 再叠加浏览器自身的语言偏好（用户可能就是想搜/看某个特定语言的结果），
 * 最后兜底英文，保证覆盖率不降。
 */
export function preferredSearchLanguages(): string {
  const chain = ["zh-CN", "zh"];
  for (const l of navigator.languages ?? [navigator.language]) {
    if (l && !chain.includes(l)) chain.push(l);
  }
  if (!chain.includes("en")) chain.push("en");
  return chain.join(",");
}
