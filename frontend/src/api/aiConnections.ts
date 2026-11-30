/**
 * AI 模型连接的类型定义与 API 调用（docs/agent-chat-design.md 第 2 节）。
 * 后端端点：/agent/connections*。所有函数返回 res.data。
 */

import apiClient from "./client";

export type Protocol = "anthropic" | "openai_compatible";

export type TestCode =
  | "ok"
  | "auth_failed"
  | "not_found"
  | "rate_limited"
  | "network"
  | "timeout"
  | "no_tools"
  | "bad_response"
  | "upstream_error";

export interface Connection {
  id: string; // 用户连接为 uuid hex；环境变量连接固定为 "env-anthropic"
  name: string;
  protocol: Protocol;
  base_url: string | null; // anthropic 可为 null（官方地址）；openai_compatible 必填
  model: string;
  preset_id: string | null;
  has_key: boolean;
  key_preview: string | null; // 仅最后 4 位，如 "••••a1b2"
  source: "user" | "env"; // env 为只读
  is_default: boolean;
  last_test: { ok: boolean; code: TestCode; tools_supported: boolean | null; checked_at: number } | null;
}

export interface Preset {
  id: string;
  name: string;
  protocol: Protocol;
  base_url: string | null;
  requires_key: boolean;
  local: boolean;
  key_url: string | null;
  note_id: string | null;
  models: { id: string; label: string; tags: string[]; tools: boolean; default?: boolean }[];
  supports_model_list: boolean;
  verified_source: string | null;
  verified_at: string | null;
}

export interface ModelInfo {
  id: string;
  display_name?: string;
  created?: number;
  context_length?: number;
  kind: "chat" | "other";
}

export interface ConnectionsResponse {
  connections: Connection[];
  default_id: string | null;
  presets: Preset[];
}

export interface ConnectionBody {
  name: string;
  protocol: Protocol;
  base_url?: string;
  api_key?: string;
  model: string;
  preset_id?: string;
}

export interface TestResult {
  ok: boolean;
  code: TestCode;
  tools_supported: boolean | null;
  latency_ms: number;
  checked_at: number;
}

export interface ModelsResponse {
  models: ModelInfo[];
  recommended: string[];
  cached: boolean;
  error_code: TestCode | null;
}

const LONG_TIMEOUT = 30000;

export async function listConnections(): Promise<ConnectionsResponse> {
  const res = await apiClient.get<ConnectionsResponse>("/agent/connections");
  return res.data;
}

export async function createConnection(body: ConnectionBody): Promise<Connection> {
  const res = await apiClient.post<Connection>("/agent/connections", body);
  return res.data;
}

export async function updateConnection(id: string, body: ConnectionBody): Promise<Connection> {
  const res = await apiClient.put<Connection>(`/agent/connections/${id}`, body);
  return res.data;
}

export async function deleteConnection(id: string): Promise<{ ok: true }> {
  const res = await apiClient.delete<{ ok: true }>(`/agent/connections/${id}`);
  return res.data;
}

export async function setDefaultConnection(id: string): Promise<{ ok: true }> {
  const res = await apiClient.post<{ ok: true }>(`/agent/connections/${id}/default`);
  return res.data;
}

export async function testConnection(id: string, model?: string): Promise<TestResult> {
  const res = await apiClient.post<TestResult>(`/agent/connections/${id}/test`, model ? { model } : {}, {
    timeout: LONG_TIMEOUT,
  });
  return res.data;
}

export async function listModels(id: string, refresh?: boolean): Promise<ModelsResponse> {
  const res = await apiClient.get<ModelsResponse>(`/agent/connections/${id}/models`, {
    params: { refresh: refresh ? "true" : "false" },
    timeout: LONG_TIMEOUT,
  });
  return res.data;
}
