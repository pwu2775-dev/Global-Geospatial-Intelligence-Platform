/**
 * 「AI 简报」卡片与「问 AI」入口的全部文案（Trio 三语）。
 * 渲染期用 useCatalog(NEWS_AI_TEXT, "newsAi")；纯函数（askAi.ts）用 textOf + fill。
 * 提示词模板也放这里，占位符统一 {{name}}，缺失字段由调用方整行省略。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const NEWS_AI_TEXT: Record<string, Trio> = {
  briefTitle: r("AI 简报", "AI Brief", "AI ブリーフ"),
  countryBriefTitle: r("AI 国家简报 · {{country}}", "AI Country Brief · {{country}}", "AI 国別ブリーフ · {{country}}"),
  intro: r(
    "会使用你在密钥面板配置的默认模型连接；只把新闻标题发给模型，不发送正文。",
    "Uses the default model connection configured in the Keys panel; only news headlines are sent to the model, not article bodies.",
    "「キー」パネルで設定した既定のモデル接続を使用します。モデルに送るのはニュースの見出しのみで、本文は送信しません。",
  ),
  generate: r("生成", "Generate", "生成"),
  generating: r("生成中…", "Generating…", "生成中…"),
  regenerate: r("重新生成", "Regenerate", "再生成"),
  sourcesLabel: r("来源", "Sources", "出典"),
  outletsCount: r("{{n}} 家报道", "{{n}} outlets", "{{n}} 社が報道"),
  cached: r("缓存", "Cached", "キャッシュ"),
  truncated: r("内容被截断", "Content truncated", "内容が切り詰められました"),
  askDeep: r("问 AI 深入分析", "Ask AI for deeper analysis", "AI に深掘り分析を依頼"),
  askAiButton: r("问 AI", "Ask AI", "AI に質問"),
  noNews: r(
    "当前时间窗内没有可用的新闻。",
    "No news available in the current time window.",
    "現在の時間帯に利用できるニュースはありません。",
  ),
  errNoConnection: r(
    "还没有配置模型连接。",
    "No model connection configured yet.",
    "モデル接続がまだ設定されていません。",
  ),
  goConfigure: r("去配置", "Configure", "設定する"),
  retry: r("重试", "Retry", "再試行"),
  errAuthFailed: r(
    "模型连接认证失败，请检查密钥。",
    "Model connection authentication failed; check the key.",
    "モデル接続の認証に失敗しました。キーを確認してください。",
  ),
  errRateLimited: r(
    "请求过于频繁，请稍后重试。",
    "Too many requests; try again later.",
    "リクエストが多すぎます。後で再試行してください。",
  ),
  errUpstream: r(
    "模型服务暂时不可用，请稍后重试。",
    "The model service is unavailable; try again later.",
    "モデルサービスが利用できません。後で再試行してください。",
  ),
  errNetwork: r(
    "网络连接失败，请检查网络。",
    "Network request failed; check your connection.",
    "ネットワーク接続に失敗しました。接続を確認してください。",
  ),
  errTimeout: r(
    "请求超时，请重试。",
    "Request timed out; try again.",
    "リクエストがタイムアウトしました。再試行してください。",
  ),
  errBadRequest: r("请求无效。", "Invalid request.", "無効なリクエストです。"),
  errModelNotFound: r("找不到指定模型。", "Model not found.", "指定されたモデルが見つかりません。"),
  errRefusal: r(
    "模型拒绝生成简报。",
    "The model refused to generate a brief.",
    "モデルがブリーフの生成を拒否しました。",
  ),
  errBadResponse: r(
    "模型返回了无法使用的内容。",
    "The model returned unusable output.",
    "モデルが使用できない内容を返しました。",
  ),
  errGeneric: r("生成失败，请重试。", "Generation failed; try again.", "生成に失敗しました。再試行してください。"),

  // ── 新闻「问 AI」提示词模板 ──
  newsAskHeader: r("请分析这条新闻：", "Please analyze this news item:", "このニュースを分析してください："),
  newsTitleLine: r("标题：{{title}}", "Title: {{title}}", "見出し：{{title}}"),
  newsSourceTimeLine: r("来源：{{source}}（{{time}}）", "Source: {{source}} ({{time}})", "出典：{{source}}（{{time}}）"),
  newsSourceOnlyLine: r("来源：{{source}}", "Source: {{source}}", "出典：{{source}}"),
  newsTimeOnlyLine: r("时间：{{time}}", "Time: {{time}}", "時刻：{{time}}"),
  newsUrlLine: r("链接：{{url}}", "Link: {{url}}", "リンク：{{url}}"),
  newsAskTail: r(
    "请结合平台数据（相关地区的实时动态、灾害、冲突、气象等）说明背景、可能影响，以及还有哪些媒体在报道。",
    "Using platform data (live developments, disasters, conflicts, weather, etc. for the area), explain the background, possible impact, and which other outlets are reporting it.",
    "プラットフォームのデータ（関連地域のリアルタイム動向、災害、紛争、気象など）を踏まえ、背景、起こりうる影響、他にどのメディアが報じているかを説明してください。",
  ),

  // ── 警报「问 AI」提示词模板 ──
  alertAskHeader: r("请分析这条警报：", "Please analyze this alert:", "この警報を分析してください："),
  alertTitleLine: r("标题：{{title}}", "Title: {{title}}", "見出し：{{title}}"),
  alertSourceLine: r("来源：{{source}}", "Source: {{source}}", "出典：{{source}}"),
  alertKindLine: r("类型：{{kind}}", "Type: {{kind}}", "種類：{{kind}}"),
  alertLevelLine: r("级别：{{level}}", "Level: {{level}}", "レベル：{{level}}"),
  alertDetailLine: r("详情：{{detail}}", "Details: {{detail}}", "詳細：{{detail}}"),
  alertUrlLine: r("链接：{{url}}", "Link: {{url}}", "リンク：{{url}}"),
  alertAskTail: r(
    "请判断严重程度、影响范围，并查询相关实时数据核实。",
    "Assess its severity and scope of impact, and verify it against relevant live data.",
    "深刻度と影響範囲を判断し、関連するリアルタイムデータで裏付けてください。",
  ),

  // ── 简报「深入分析」提示词模板 ──
  briefAskTemplate: r(
    "请基于以下 AI 简报深入分析，并用平台数据核实：\n{{body}}",
    "Please analyze the following AI brief in depth and verify it with platform data:\n{{body}}",
    "以下の AI ブリーフを深く分析し、プラットフォームのデータで裏付けてください：\n{{body}}",
  ),
};
