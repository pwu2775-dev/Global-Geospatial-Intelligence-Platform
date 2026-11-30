# 应用内智能体对话 · 设计与接口契约

> 让用户在侧栏「智能体」面板里填好模型连接后，直接在面板内与大模型对话；大模型通过项目现有的 MCP 工具（`mcp_server/`）调用平台能力。外部 MCP（stdio）用法保持不变。

## 1. 总体结构

```
前端 AgentChat（侧栏「智能体」→「对话」页签）
   │  fetch + SSE（POST /api/v1/agent/chat/sessions/{id}/messages）
后端 app/api/v1/agent_chat.py
   └─ app/services/agent_chat/
        ├─ loop.py            对话循环（与厂商无关，只依赖 provider 接口）
        ├─ providers/anthropic_provider.py    官方 anthropic SDK（Claude）
        ├─ providers/openai_compat.py         OpenAI 兼容协议（httpx 直连，见 §6）
        ├─ tools_bridge.py    进程内建 FastMCP 实例，list_tools / call_tool
        └─ sessions.py        会话存储（数据目录，有上限）
   连接配置：app/services/ai_connections.py + app/api/v1/ai_connections.py + app/data/ai_presets.json
```

- 工具一律经过 `mcp_server.guard.guarded_tool`：分组授权、配额、响应信封与外部 MCP 完全一致。
- 应用内对话用一个专用令牌记录（`TokenStore` 里名为 `in-app-agent` 的条目），工具分组由用户在面板勾选；默认只开 `discovery / fetch / timeseries / terrain / presentation`。
- 密钥只在后端：存 `DATA_DIR/ai_connections.json`，任何接口只返回打码预览。

## 2. 模型连接接口（`/api/v1/agent`）

### 数据结构

```ts
type Protocol = "anthropic" | "openai_compatible";
type TestCode = "ok" | "auth_failed" | "not_found" | "rate_limited" | "network" | "timeout"
              | "no_tools" | "bad_response" | "upstream_error";
interface Connection {
  id: string;                 // 用户连接为 uuid hex；环境变量连接固定为 "env-anthropic"
  name: string;
  protocol: Protocol;
  base_url: string | null;    // anthropic 可为 null（官方地址）；openai_compatible 必填
  model: string;
  preset_id: string | null;
  has_key: boolean;
  key_preview: string | null; // 仅最后 4 位，如 "••••a1b2"
  source: "user" | "env";     // env 为只读
  is_default: boolean;
  last_test: { ok: boolean; code: TestCode; tools_supported: boolean | null; checked_at: number } | null;
}
interface Preset {
  id: string; name: string; protocol: Protocol; base_url: string | null;
  requires_key: boolean; local: boolean; key_url: string | null; note_id: string | null;
  models: { id: string; label: string; tags: string[]; tools: boolean; default?: boolean }[];
  supports_model_list: boolean; verified_source: string | null; verified_at: string | null;
}
interface ModelInfo { id: string; display_name?: string; created?: number; context_length?: number; kind: "chat" | "other" }
```

### 端点

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/agent/connections` | `{connections: Connection[], default_id: string \| null, presets: Preset[]}` |
| POST | `/agent/connections` | body `{name, protocol, base_url?, api_key?, model, preset_id?}` → `Connection` |
| PUT | `/agent/connections/{id}` | 同上；`api_key` 缺省或为空串 = 保留原密钥；env 连接 403 |
| DELETE | `/agent/connections/{id}` | `{ok: true}`；env 连接 403 |
| POST | `/agent/connections/{id}/default` | `{ok: true}` |
| POST | `/agent/connections/{id}/test` | body `{model?}` → `{ok, code: TestCode, tools_supported, latency_ms, checked_at}` |
| GET | `/agent/connections/{id}/models?refresh=false` | `{models: ModelInfo[], recommended: string[], cached: boolean, error_code: TestCode \| null}` |
| GET | `/agent/presets` | `{presets: Preset[]}` |

校验：最多 20 条连接；name ≤ 40；base_url ≤ 300 且只允许 http/https；model ≤ 120；api_key ≤ 500；非法 400，不存在 404。返回、日志、报错里永不出现明文密钥；base_url 里的 `user:pass@` 脱敏。

后端内部供对话使用：`ai_connections.resolve(conn_id) -> ResolvedConnection(id, protocol, base_url, api_key, model)`，`ai_connections.default_id() -> str | None`。

## 3. 对话接口（`/api/v1/agent/chat`）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/agent/chat/settings` | `{connection_id, model, effort, groups, available_groups: [{id, name_zh, description}], default_groups}` |
| PUT | `/agent/chat/settings` | body `{connection_id?, model?, effort?, groups?}` → 同 GET |
| GET | `/agent/chat/sessions` | `{sessions: SessionMeta[]}`（按 updated_at 倒序） |
| POST | `/agent/chat/sessions` | body `{connection_id?, model?}` → `SessionMeta` |
| GET | `/agent/chat/sessions/{id}` | `{session: SessionMeta & {messages: DisplayMessage[]}}` |
| DELETE | `/agent/chat/sessions/{id}` | `{ok: true}` |
| POST | `/agent/chat/sessions/{id}/messages` | body `{text, lang}` → `text/event-stream` |
| POST | `/agent/chat/sessions/{id}/stop` | `{stopped: boolean}` |

```ts
type Effort = "low" | "medium" | "high";
interface SessionMeta { id: string; title: string; connection_id: string; connection_name: string; model: string;
                        protocol: Protocol; created_at: number; updated_at: number; message_count: number }
type Part = { type: "text"; text: string }
          | { type: "tool"; id: string; name: string; input_summary: string; status: "running" | "ok" | "error"; duration_ms?: number; error_code?: string }
          | { type: "notice"; code: string };
interface DisplayMessage { role: "user" | "assistant"; parts: Part[]; created_at: number }
```

### SSE 事件（每条 `event: <名>\ndata: <JSON>\n\n`）

| event | data |
| --- | --- |
| `text` | `{delta}` |
| `thinking` | `{delta}`（可选，界面折叠显示） |
| `tool_start` | `{id, name, input_summary}` |
| `tool_end` | `{id, status: "ok" \| "error", duration_ms, error_code?}` |
| `notice` | `{code}`：`max_tokens` / `refusal` / `fallback_used` / `tool_round_limit` / `stopped` |
| `done` | `{stop_reason, usage: {input_tokens, output_tokens, cache_read_input_tokens}}` |
| `error` | `{code, retryable}`：`no_connection` / `auth_failed` / `rate_limited` / `upstream_error` / `network` / `timeout` / `bad_request` / `model_not_found` / `no_tools` / `busy` / `internal` |

规则：一个会话同一时间只跑一轮（第二个请求返回 `error: busy`）；单轮最多 20 次工具往返；会话最多 200 条，单会话文件 ≤ 4 MB，会话总数 ≤ 100（超出删最旧）。

## 4. 前端约定

- 「密钥」面板顶部新增「AI 模型连接」分组（`components/Keys/AiConnectionsSection.tsx`），表单组件 `components/Agent/AiConnectionForm.tsx` 在密钥面板与智能体面板共用。
- 从智能体面板跳到密钥面板：`useUIStore.setState({ sidebarTab: "keys", keysAnchor: "ai-connections" })`，密钥面板挂载后滚动到锚点并清空 `keysAnchor`。
- 文案全部写进 `i18n/catalogs/aiConnections.ts`、`i18n/catalogs/agentChat.ts`（Trio 三语）。
- SSE 用 `fetch` + `ReadableStream` 解析（POST 不能用 `EventSource`），基址 `import.meta.env.VITE_API_BASE_URL || "/api/v1"`。

## 5. 模型调用要点

- Anthropic：官方 `anthropic` SDK（AsyncAnthropic），`messages.stream`；`thinking: {type: "adaptive"}`，`output_config: {effort}`；`max_tokens` 64000；`tool_choice` 只用 auto；工具定义按名称排序并在最后一个工具上打 `cache_control`；`response.content` 原样回填历史；处理 `refusal` / `max_tokens` / `pause_turn`。官方地址时启用服务端拒答回退（beta `server-side-fallback-2026-07-01`，`fallbacks: "default"`），自定义 base_url 时不启用。
- OpenAI 兼容：`POST {base_url}/chat/completions`，`stream: true`，`tools` 为 function 格式；`tool_calls` 按 index 累积，结束后解析并校验参数；工具结果以 `role: "tool"` 写回；推理内容（`reasoning_content`）不回传。

## 6. 为什么 OpenAI 兼容不用 openai SDK

openai SDK 3.x 导入时会加载 aiohttp → `email.policy`；开发机的 Python 3.13.6 标准库 `email/_header_value_parser.py` 损坏（0 字节），导入即失败。改用后端已有的 httpx 直连并自行解析 SSE，同时避免桌面安装包多带一个 SDK。
