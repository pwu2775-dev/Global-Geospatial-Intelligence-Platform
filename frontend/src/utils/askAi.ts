/**
 * 「问 AI」入口：把一段带上下文的问题写进 uiStore，并让侧栏切到「智能体」页签。
 *
 * 对话页签由智能体组件实现，它消费 agentPrompt 后置回 null；这里只负责设置。
 * 提示词按界面语言由 newsAi.ts 的模板填充，缺失字段整行省略。
 */

import { useUIStore } from "../store/uiStore";
import { fill, textOf } from "../i18n/catalog";
import { NEWS_AI_TEXT } from "../i18n/catalogs/newsAi";
import type { Language } from "../i18n";

const NS = "newsAi";

function tx(id: string, lang: Language): string {
  return textOf(lang, NEWS_AI_TEXT[id], NS, id);
}

/** 设置预填提示并切到智能体页签（以 Sidebar 实际页签 id "agent" 为准）。 */
export function askAi(prompt: string): void {
  useUIStore.setState({ agentPrompt: prompt, sidebarTab: "agent" });
}

export interface NewsPromptItem {
  title: string;
  source_name?: string;
  url?: string | null;
  time?: string | null;
}

/** 新闻条目的「问 AI」问题。 */
export function newsPrompt(item: NewsPromptItem, lang: Language): string {
  const lines: string[] = [tx("newsAskHeader", lang)];
  if (item.title) lines.push(fill(tx("newsTitleLine", lang), { title: item.title }));
  if (item.source_name && item.time) {
    lines.push(fill(tx("newsSourceTimeLine", lang), { source: item.source_name, time: item.time }));
  } else if (item.source_name) {
    lines.push(fill(tx("newsSourceOnlyLine", lang), { source: item.source_name }));
  } else if (item.time) {
    lines.push(fill(tx("newsTimeOnlyLine", lang), { time: item.time }));
  }
  if (item.url) lines.push(fill(tx("newsUrlLine", lang), { url: item.url }));
  lines.push(tx("newsAskTail", lang));
  return lines.join("\n");
}

export interface AlertPromptItem {
  title: string;
  source_name?: string;
  kind?: string;
  level?: string;
  detail?: string | null;
  url?: string | null;
}

/** 警报道条的「问 AI」问题。 */
export function alertPrompt(item: AlertPromptItem, lang: Language): string {
  const lines: string[] = [tx("alertAskHeader", lang)];
  if (item.title) lines.push(fill(tx("alertTitleLine", lang), { title: item.title }));
  if (item.source_name) lines.push(fill(tx("alertSourceLine", lang), { source: item.source_name }));
  if (item.kind) lines.push(fill(tx("alertKindLine", lang), { kind: item.kind }));
  if (item.level) lines.push(fill(tx("alertLevelLine", lang), { level: item.level }));
  if (item.detail) lines.push(fill(tx("alertDetailLine", lang), { detail: item.detail }));
  if (item.url) lines.push(fill(tx("alertUrlLine", lang), { url: item.url }));
  lines.push(tx("alertAskTail", lang));
  return lines.join("\n");
}

/** 简报「问 AI 深入分析」问题。 */
export function briefPrompt(body: string, lang: Language): string {
  return fill(tx("briefAskTemplate", lang), { body });
}
