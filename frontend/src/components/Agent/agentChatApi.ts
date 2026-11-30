import apiClient from "../../api/client";

export type Effort = "low" | "medium" | "high";

export interface SessionMeta {
  id: string;
  title: string;
  connection_id: string;
  connection_name: string;
  model: string;
  protocol: "anthropic" | "openai_compatible";
  created_at: number;
  updated_at: number;
  message_count: number;
}

export type Part =
  | { type: "text"; text: string }
  | {
      type: "tool";
      id: string;
      name: string;
      input_summary: string;
      status: "running" | "ok" | "error";
      duration_ms?: number;
      error_code?: string;
    }
  | { type: "notice"; code: string };

export interface DisplayMessage {
  role: "user" | "assistant";
  parts: Part[];
  created_at: number;
}

export interface ChatSettings {
  connection_id: string | null;
  model: string;
  effort: Effort;
  groups: string[];
  available_groups: { id: string; name_zh: string; description: string }[];
  default_groups: string[];
}

export interface ChatUsage {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens: number;
}

export type ChatEvent =
  | { type: "text"; delta: string }
  | { type: "thinking"; delta: string }
  | { type: "tool_start"; id: string; name: string; input_summary: string }
  | { type: "tool_end"; id: string; status: "ok" | "error"; duration_ms: number; error_code?: string }
  | { type: "notice"; code: string }
  | { type: "done"; stop_reason: string; usage: ChatUsage }
  | { type: "error"; code: string; retryable: boolean };

/** 用户电脑的时区：后端据此在发给模型的消息前附上真实的当前时间（模型自己无从得知「现在几点」）。 */
export function clientTimeContext(): { tz?: string; tz_offset_min: number } {
  let tz: string | undefined;
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || undefined; } catch { tz = undefined; }
  return { ...(tz ? { tz } : {}), tz_offset_min: -new Date().getTimezoneOffset() };
}

export async function getSettings(): Promise<ChatSettings> {
  const { data } = await apiClient.get<ChatSettings>("/agent/chat/settings");
  return data;
}

export async function putSettings(
  patch: Partial<Pick<ChatSettings, "connection_id" | "model" | "effort" | "groups">>,
): Promise<ChatSettings> {
  const { data } = await apiClient.put<ChatSettings>("/agent/chat/settings", patch);
  return data;
}

export async function listSessions(): Promise<SessionMeta[]> {
  const { data } = await apiClient.get<{ sessions: SessionMeta[] }>("/agent/chat/sessions");
  return Array.isArray(data?.sessions) ? data.sessions : [];
}

export async function createSession(body?: { connection_id?: string | null; model?: string }): Promise<SessionMeta> {
  const { data } = await apiClient.post<SessionMeta>("/agent/chat/sessions", body ?? {});
  return data;
}

export async function getSession(id: string): Promise<SessionMeta & { messages: DisplayMessage[] }> {
  // 契约（docs/agent-chat-design.md §3）：后端返回 { session: SessionMeta & { messages } }
  const { data } = await apiClient.get<{ session: SessionMeta & { messages: DisplayMessage[] } }>(`/agent/chat/sessions/${encodeURIComponent(id)}`);
  const session = data?.session;
  return { ...(session as SessionMeta), messages: Array.isArray(session?.messages) ? session.messages : [] };
}

export async function deleteSession(id: string): Promise<void> {
  await apiClient.delete(`/agent/chat/sessions/${encodeURIComponent(id)}`);
}

export async function stopSession(id: string): Promise<void> {
  await apiClient.post(`/agent/chat/sessions/${encodeURIComponent(id)}/stop`);
}

function str(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function usageOf(value: unknown): ChatUsage | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const input = num(row.input_tokens);
  const output = num(row.output_tokens);
  const cache = num(row.cache_read_input_tokens);
  if (input === null || output === null || cache === null) return null;
  return { input_tokens: input, output_tokens: output, cache_read_input_tokens: cache };
}

function toEvent(name: string, payload: unknown): ChatEvent | null {
  if (!payload || typeof payload !== "object") return null;
  const row = payload as Record<string, unknown>;
  switch (name) {
    case "text": {
      const delta = str(row.delta);
      return delta === null ? null : { type: "text", delta };
    }
    case "thinking": {
      const delta = str(row.delta);
      return delta === null ? null : { type: "thinking", delta };
    }
    case "tool_start": {
      const id = str(row.id);
      const tool = str(row.name);
      const input_summary = str(row.input_summary);
      if (id === null || tool === null || input_summary === null) return null;
      return { type: "tool_start", id, name: tool, input_summary };
    }
    case "tool_end": {
      const id = str(row.id);
      const status = row.status;
      const duration = num(row.duration_ms);
      if (id === null || (status !== "ok" && status !== "error") || duration === null) return null;
      const error_code = str(row.error_code);
      return error_code === null
        ? { type: "tool_end", id, status, duration_ms: duration }
        : { type: "tool_end", id, status, duration_ms: duration, error_code };
    }
    case "notice": {
      const code = str(row.code);
      return code === null ? null : { type: "notice", code };
    }
    case "done": {
      const stop_reason = str(row.stop_reason);
      const usage = usageOf(row.usage);
      if (stop_reason === null || usage === null) return null;
      return { type: "done", stop_reason, usage };
    }
    case "error": {
      const code = str(row.code);
      if (code === null || typeof row.retryable !== "boolean") return null;
      return { type: "error", code, retryable: row.retryable };
    }
    default:
      return null;
  }
}

function parseBlock(block: string): ChatEvent | null {
  let name = "";
  const dataLines: string[] = [];
  for (const line of block.split("\n")) {
    if (!line || line.startsWith(":")) continue;
    const colon = line.indexOf(":");
    const field = colon < 0 ? line : line.slice(0, colon);
    let value = colon < 0 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "event") name = value;
    else if (field === "data") dataLines.push(value);
  }
  if (!name || dataLines.length === 0) return null;
  try {
    return toEvent(name, JSON.parse(dataLines.join("\n")));
  } catch {
    return null;
  }
}

export function parseSse(chunk: string, buffer: string): { events: ChatEvent[]; rest: string } {
  const text = `${buffer}${chunk}`.replace(/\r\n/g, "\n");
  const blocks = text.split("\n\n");
  const rest = blocks.pop() ?? "";
  const events: ChatEvent[] = [];
  for (const block of blocks) {
    const event = parseBlock(block);
    if (event) events.push(event);
  }
  return { events, rest };
}

export async function sendMessage(
  sessionId: string,
  text: string,
  lang: string,
  onEvent: (event: ChatEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const base = (import.meta.env.VITE_API_BASE_URL || "/api/v1").replace(/\/+$/, "");
  let response: Response;
  try {
    response = await fetch(`${base}/agent/chat/sessions/${encodeURIComponent(sessionId)}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, lang, ...clientTimeContext() }),
      signal,
    });
  } catch {
    if (!signal?.aborted) onEvent({ type: "error", code: "network", retryable: true });
    return;
  }

  if (!response.ok) {
    onEvent({ type: "error", code: `http_${response.status}`, retryable: response.status >= 500 });
    return;
  }
  if (!response.body) {
    onEvent({ type: "error", code: "network", retryable: true });
    return;
  }

  try {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const parsed = parseSse(decoder.decode(value, { stream: true }), buffer);
      buffer = parsed.rest;
      for (const event of parsed.events) onEvent(event);
    }
    const tail = decoder.decode();
    if (tail) {
      const parsed = parseSse(tail, buffer);
      buffer = parsed.rest;
      for (const event of parsed.events) onEvent(event);
    }
  } catch {
    if (!signal?.aborted) onEvent({ type: "error", code: "network", retryable: true });
  }
}
