/**
 * 「AI 模型连接」分组与共用连接表单（AiConnectionsSection / AiConnectionForm）的三语目录。
 * Trio：r(zh-CN, en, ja)；渲染期用 useCatalog(AI_CONNECTIONS_TEXT, "aiConnections")。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const AI_CONNECTIONS_TEXT: Record<string, Trio> = {
  // ── 分组标题与说明 ──
  sectionTitle: r("AI 模型连接", "AI model connections", "AI モデル接続"),
  sectionIntro: r(
    "配置供侧栏「智能体」对话使用的模型连接。",
    "Configure model connections used by the sidebar Agent chat.",
    "サイドバーの「エージェント」チャットで使うモデル接続を設定します。",
  ),

  // ── 列表 ──
  loading: r("加载中…", "Loading…", "読み込み中…"),
  loadFailed: r("加载失败", "Failed to load", "読み込みに失敗しました"),
  retry: r("重试", "Retry", "再試行"),
  emptyList: r("还没有连接，点击下方按钮新增。", "No connections yet. Add one below.", "接続がありません。下のボタンから追加してください。"),
  addConnection: r("新增连接", "Add connection", "接続を追加"),
  protocolAnthropic: r("Anthropic", "Anthropic", "Anthropic"),
  protocolOpenai: r("OpenAI 兼容", "OpenAI compatible", "OpenAI 互換"),
  defaultTag: r("默认", "Default", "デフォルト"),
  envTag: r("环境变量（只读）", "Env variable (read-only)", "環境変数（読み取り専用）"),
  localTag: r("本机", "Local", "ローカル"),
  setDefault: r("设为默认", "Set default", "デフォルトに設定"),
  test: r("测试", "Test", "テスト"),
  testing: r("测试中…", "Testing…", "テスト中…"),
  edit: r("编辑", "Edit", "編集"),
  delete: r("删除", "Delete", "削除"),
  confirmDelete: r("确认删除？", "Confirm delete?", "削除を確認？"),
  notTested: r("未测试", "Not tested", "未テスト"),
  secAgo: r("{{n}} 秒前", "{{n}}s ago", "{{n}}秒前"),
  minAgo: r("{{n}} 分钟前", "{{n}}m ago", "{{n}}分前"),
  hourAgo: r("{{n}} 小时前", "{{n}}h ago", "{{n}}時間前"),

  // ── 表单 ──
  newTitle: r("新增连接", "New connection", "接続を追加"),
  editTitle: r("编辑连接", "Edit connection", "接続を編集"),
  presetLabel: r("预设", "Preset", "プリセット"),
  presetCustom: r("自定义", "Custom", "カスタム"),
  fieldName: r("名称", "Name", "名前"),
  fieldProtocol: r("协议", "Protocol", "プロトコル"),
  fieldBaseUrl: r("Base URL", "Base URL", "Base URL"),
  baseUrlOfficialHint: r("留空使用官方地址", "Leave empty for the official address", "空欄で公式アドレスを使用"),
  fieldApiKey: r("API Key", "API Key", "API キー"),
  apiKeySaved: r("已保存 ••••{{tail}}，留空表示不修改", "Saved ••••{{tail}}; leave empty to keep it", "保存済み ••••{{tail}}、空欄で変更なし"),
  apiKeyOptional: r("可留空", "Optional", "空欄可"),
  fieldModel: r("模型", "Model", "モデル"),
  showKey: r("显示密钥", "Show key", "キーを表示"),
  hideKey: r("隐藏密钥", "Hide key", "キーを隠す"),
  fetchModels: r("获取模型列表", "Fetch model list", "モデル一覧を取得"),
  saveAndFetchModels: r("保存并获取模型列表", "Save and fetch model list", "保存してモデル一覧を取得"),
  fetchModelsNeedsSave: r("保存后可获取模型列表", "Save first to fetch the model list", "保存後にモデル一覧を取得できます"),
  fetching: r("获取中…", "Fetching…", "取得中…"),
  saving: r("保存中…", "Saving…", "保存中…"),
  save: r("保存", "Save", "保存"),
  cancel: r("取消", "Cancel", "キャンセル"),
  searchModels: r("搜索模型…", "Search models…", "モデルを検索…"),
  recommendedTag: r("推荐", "Recommended", "おすすめ"),
  otherModels: r("其他模型", "Other models", "その他のモデル"),
  modelNotInList: r(
    "该模型不在在线列表中（可能已下架或改名），仍可保留",
    "This model is not in the online list (it may be delisted or renamed); you can still keep it",
    "このモデルはオンライン一覧にありません（配信終了や改名の可能性）。そのまま保持できます",
  ),
  refreshModels: r("刷新", "Refresh", "更新"),
  testConnection: r("测试连接", "Test connection", "接続をテスト"),
  privacyNote: r(
    "对话内容和工具返回的数据会发送给所选服务商；本机模型（Ollama / LM Studio）不离开本机；密钥只保存在本机。",
    "Chat content and tool results are sent to the selected provider; local models (Ollama / LM Studio) never leave this machine; keys are stored only locally.",
    "チャット内容とツールの結果は選択したプロバイダーに送信されます。ローカルモデル（Ollama / LM Studio）はこのマシンから出ません。キーはローカルにのみ保存されます。",
  ),

  // ── 校验错误 ──
  errNameRequired: r("请填写名称", "Name is required", "名前を入力してください"),
  errNameTooLong: r("名称不超过 40 字", "Name must be at most 40 characters", "名前は 40 文字以内"),
  errBaseUrlHttp: r("Base URL 必须以 http:// 或 https:// 开头", "Base URL must start with http:// or https://", "Base URL は http:// または https:// で始めてください"),
  errBaseUrlRequired: r("OpenAI 兼容协议的 Base URL 必填", "Base URL is required for OpenAI compatible protocol", "OpenAI 互換プロトコルでは Base URL が必須です"),
  errModelRequired: r("请填写模型", "Model is required", "モデルを入力してください"),
  saveFailed: r("保存失败", "Failed to save", "保存に失敗しました"),

  // ── 测试结果（稳定 code → 三语文案）──
  testOk: r("连接正常", "Connection OK", "接続OK"),
  code_auth_failed: r("鉴权失败：密钥无效或已过期", "Authentication failed: the key is invalid or expired", "認証失敗：キーが無効または期限切れです"),
  code_not_found: r("未找到：地址或模型不存在", "Not found: the address or model does not exist", "未検出：アドレスまたはモデルが存在しません"),
  code_rate_limited: r("限流：请求过于频繁或额度用尽", "Rate limited: too many requests or quota exhausted", "レート制限：リクエスト過多または枠を使い切りました"),
  code_network: r("网络错误：无法连接到服务商", "Network error: cannot reach the provider", "ネットワークエラー：プロバイダーに接続できません"),
  code_timeout: r("超时：服务商长时间未响应", "Timed out: the provider did not respond in time", "タイムアウト：プロバイダーが時間内に応答しません"),
  code_no_tools: r("模型不支持工具调用", "The model does not support tool calls", "モデルがツール呼び出しに対応していません"),
  code_bad_response: r("响应格式异常", "Malformed response", "応答形式が不正です"),
  code_upstream_error: r("服务商内部错误", "Provider-side error", "プロバイダー側のエラー"),
  code_ok: r("连接正常", "Connection OK", "接続OK"),
  noToolsHint: r("该模型不支持工具调用，请换一个模型", "This model does not support tool calls; please switch models", "このモデルはツール呼び出しに対応していません。別のモデルにしてください"),

  // ── 获取模型列表错误码 ──
  modelsErrorPrefix: r("获取失败：{{reason}}", "Fetch failed: {{reason}}", "取得失敗：{{reason}}"),
  err_auth_failed: r("鉴权失败", "authentication failed", "認証失敗"),
  err_not_found: r("地址不存在", "address not found", "アドレスが存在しません"),
  err_rate_limited: r("被限流", "rate limited", "レート制限"),
  err_network: r("网络错误", "network error", "ネットワークエラー"),
  err_timeout: r("超时", "timed out", "タイムアウト"),
  err_bad_response: r("响应格式异常", "malformed response", "応答形式が不正"),
  err_upstream_error: r("服务商错误", "provider error", "プロバイダーエラー"),

  // ── 后端 400 detail 映射（稳定英文 id）──
  detail_name_too_long: r("名称过长", "Name is too long", "名前が長すぎます"),
  detail_base_url_invalid: r("Base URL 非法", "Invalid Base URL", "Base URL が不正です"),
  detail_model_too_long: r("模型名过长", "Model name is too long", "モデル名が長すぎます"),
  detail_api_key_too_long: r("密钥过长", "Key is too long", "キーが長すぎます"),
  detail_limit_reached: r("最多 20 条连接", "At most 20 connections", "接続は最大 20 件です"),
};
