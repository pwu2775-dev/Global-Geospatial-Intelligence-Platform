/**
 * Vitest 全局初始化。
 *
 * 现有测试大量断言中文文案（项目原本的界面语言就是中文）。jsdom 的
 * navigator.language 默认是 "en-US"，若不处理，语言探测会把测试环境判成英文，
 * 让这些断言集体失效。这里在每个用例前把语言固定回 zh-CN —— 等价于「用户
 * 使用的是中文环境」，与被测功能的实际契约一致；专门测语言切换/探测的用例
 * 会在自己内部覆盖这一设置。
 */

import { beforeEach } from "vitest";
import { useLanguageStore } from "./i18n";

beforeEach(() => {
  try { localStorage.removeItem("ggip-locale"); } catch { /* 无 localStorage 的环境忽略 */ }
  useLanguageStore.setState({ language: "zh-CN", manual: false });
});