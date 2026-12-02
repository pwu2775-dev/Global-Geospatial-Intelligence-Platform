/**
 * 演示模式（src/demo/）的三语目录。
 * Trio：r(zh-CN, en, ja)；渲染期用 useCatalog(DEMO_TEXT, "demo")。
 */

import { currentLanguage } from "../store";
import { demoTexts } from "../../demo/flags";
import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

/**
 * 非渲染上下文（错误格式化函数）取词：当前语言下取一条演示文案。
 * 目录本体由演示运行时写入 demoTexts 槽位——普通构建里槽位为 null，返回 undefined，
 * 调用方走原有兜底文案。这样 DEMO_TEXT 只被演示 chunk（runtime / DemoUi）引用，
 * 普通构建能把整张表摇掉。
 */
export function demoText(id: string): string | undefined {
  const row = demoTexts.current?.[id];
  if (!row) return undefined;
  return row[currentLanguage()] || row["zh-CN"];
}

/** 非演示构建下的空表，让 DEMO_TEXT 引用被摇掉（同 FirstRunTour.tsx 的 NO_TEXT 写法）。 */
export const NO_DEMO_TEXT: Record<string, Trio> = {};

export const DEMO_TEXT: Record<string, Trio> = {
  badge: r("在线演示", "Live demo", "オンラインデモ"),
  snapshotAt: r("数据快照于 {{time}}", "Snapshot taken {{time}}", "データは {{time}} 時点のスナップショット"),
  download: r("下载完整版", "Download full version", "フルバージョンをダウンロード"),
  hoverTitle: r(
    "这是只读的在线演示：所有数据来自定时保存的快照，不是实时数据；AI 助手、密钥配置、导出与下载等需要后端或密钥的功能不提供。",
    "This is a read-only online demo: all data comes from periodically saved snapshots, not live services. Features that need a backend or API keys (AI assistant, key settings, export and download) are not available.",
    "これは読み取り専用のオンラインデモです。データはすべて定期的に保存されたスナップショットで、リアルタイムではありません。AI アシスタント、キー設定、エクスポートとダウンロードなど、バックエンドやキーが必要な機能はご利用いただけません。",
  ),
  metaUnavailable: r("快照时间未知", "Snapshot time unknown", "スナップショット時刻不明"),
  cardTitle: r("演示版不提供此功能", "Not available in the demo", "デモ版ではご利用いただけません"),
  cardBody: r(
    "在线演示只读取预先生成的数据快照，不连接实时后端。此功能需要完整版。",
    "The online demo only serves pre-generated data snapshots and does not connect to a live backend. This feature needs the full version.",
    "オンラインデモは事前に生成されたスナップショットのみを表示し、リアルタイムのバックエンドには接続しません。この機能にはフルバージョンが必要です。",
  ),
  "feat.aiChat": r("AI 对话需要配置模型连接与密钥，密钥不会进入公开演示。", "AI chat needs a configured model connection and API keys, which are never part of a public demo.", "AI チャットにはモデル接続とキーの設定が必要で、公開デモには含まれません。"),
  "feat.aiBrief": r("AI 简报与「问 AI」需要配置模型连接与密钥。", "AI briefings and Ask AI need a configured model connection and API keys.", "AI ブリーフィングと「AI に聞く」にはモデル接続とキーの設定が必要です。"),
  "feat.keysEdit": r("演示环境不保存任何密钥；可在完整版里配置。", "The demo environment never stores API keys; configure them in the full version.", "デモ環境ではキーを保存しません。フルバージョンで設定してください。"),
  "feat.regionExport": r("区域数据导出需要实时后端拉取高程、路网与行政区划。", "Region export needs a live backend to fetch elevation, road network and administrative boundaries.", "地域データのエクスポートには、標高・道路網・行政界を取得するリアルタイムのバックエンドが必要です。"),
  "feat.mosaic": r("影像拼接需要实时后端下载并拼接高清瓦片。", "Image mosaicking needs a live backend to download and stitch high-resolution tiles.", "画像モザイクには、高解像度タイルを取得・結合するリアルタイムのバックエンドが必要です。"),
  "feat.localData": r("本地数据下载需要后端把数据集写到本机。", "Local data download needs the backend to write datasets to your machine.", "ローカルデータのダウンロードには、データセットを端末に書き込むバックエンドが必要です。"),
  "feat.mcp": r("MCP 令牌与调用日志涉及个人配置，不进入公开演示。", "MCP tokens and call logs involve personal configuration and are not part of a public demo.", "MCP トークンと呼び出しログは個人設定を含むため、公開デモには含まれません。"),
  "feat.settingsSync": r("设置同步是桌面版功能，需要本机后端。", "Settings sync is a desktop feature that needs the local backend.", "設定の同期はデスクトップ版の機能で、ローカルのバックエンドが必要です。"),
  "feat.tourAgent": r("AI 助手在完整版里可用：下载后可在密钥面板配置模型连接。", "The AI assistant is available in the full version: set up a model connection in the Keys panel after downloading.", "AI アシスタントはフルバージョンでご利用いただけます。ダウンロード後、キーパネルでモデル接続を設定してください。"),
  tourAgentButton: r("完整版可用", "Available in the full version", "フルバージョンで利用可能"),
  tourAgentBody: r(
    "「智能体」面板可在完整版里直接对话：模型会调用平台自己的数据工具（新闻、地图、气象、灾害等）并把结论推回地图。在线演示不含 AI 助手与 MCP 接入。",
    "In the full version the Agent panel lets you chat directly; the model calls the platform's own data tools (news, map, weather, disasters) and pushes results back to the map. The online demo does not include the AI assistant or MCP access.",
    "フルバージョンの「エージェント」パネルでは直接対話でき、モデルはプラットフォーム独自のデータツール（ニュース、地図、気象、災害など）を呼び出して結果を地図に反映します。オンラインデモには AI アシスタントと MCP 接続は含まれません。",
  ),
  // ── 图层开关上的「演示版无数据」灰色小标签 ──
  layerNoData: r("演示版无数据", "No demo data", "デモにデータなし"),
  layerNoDataHover: r(
    "在线演示只读预先生成的快照，此图层在快照里没有数据；完整版可用。",
    "The online demo only serves pre-generated snapshots and this layer has no data in them; available in the full version.",
    "オンラインデモは事前生成のスナップショットのみを表示し、このレイヤーのデータはスナップショットに含まれていません。フルバージョンで利用できます。",
  ),
  solarNote: r(
    "在线演示：行星、轨道与航天器位置固定在快照时刻，推进时间不会更新；小天体、日球层空间天气、磁层、小天体带、月球 / 火星表面与天体动力学需要完整版。",
    "Online demo: planet, orbit and spacecraft positions are frozen at the snapshot time and do not change as time advances. Small bodies, heliospheric space weather, the magnetosphere, small-body belts, Moon / Mars surface and orbital dynamics need the full version.",
    "オンラインデモ：惑星・軌道・探査機の位置はスナップショット時刻に固定され、時間を進めても更新されません。小天体、太陽圏の宇宙天気、磁気圏、小天体帯、月・火星表面、天体力学にはフルバージョンが必要です。",
  ),
  solarToolNoData: r("演示版无数据，完整版可用", "No data in the demo; available in the full version", "デモにデータなし（フルバージョンで利用可能）"),
  // ── 受限页签顶部的提示条 ──
  noticeText: r("在线演示只读快照，此处的查询 / 推演需要完整版", "The online demo serves snapshots only; queries and simulations here need the full version", "オンラインデモはスナップショットのみを表示します。ここの照会・推演にはフルバージョンが必要です"),
  // ── 演示模式下统一替换「请稍后重试」类失败文案 ──
  unavailableQuery: r("在线演示不提供此查询", "This query is not available in the online demo", "オンラインデモではこの照会はご利用いただけません"),
};
