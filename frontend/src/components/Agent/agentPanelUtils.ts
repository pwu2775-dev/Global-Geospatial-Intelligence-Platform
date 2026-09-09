export type CallLogEntry = {
  timestamp?: string | null;
  token_name?: string | null;
  tool_name?: string | null;
  layer_id?: string | null;
  bbox?: number[] | null;
  duration_ms?: number | null;
  count?: number | null;
  truncated?: boolean;
  error?: boolean;
  error_type?: string | null;
};

export type FormattedCallLog = {
  time: string;
  tokenName: string;
  toolName: string;
  layerId: string;
  bbox: string;
  duration: string;
  count: string;
  truncated: boolean;
  error: boolean;
  errorType: string;
};

/** 构造可直接粘贴到 Claude Desktop / Claude Code 的 stdio 配置。 */
export function buildClaudeConfig(token: string | null, cwd = "<仓库路径>"): string {
  return JSON.stringify({
    mcpServers: {
      ggip: {
        command: "python",
        args: ["-m", "mcp_server.server"],
        cwd,
        env: { GGIP_MCP_TOKEN: token || "<令牌>" },
      },
    },
  }, null, 2);
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function formatCallTime(timestamp: string | null | undefined): string {
  if (!timestamp) return "时间未知";
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "时间未知";
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} UTC`;
}

/**
 * 令牌的 created_at / last_used_at 来自后端的 `time.time()`，是 **Unix 秒**。
 *
 * `new Date(n)` 把数字当毫秒解释，直接传进去会把 2026 年显示成 1970 年 1 月
 * ——浏览器实测时正是这么暴露出来的。这里显式乘 1000；同时兼容 ISO 字符串，
 * 免得后端哪天改成返回字符串又静默错一次。
 */
export function formatTokenTime(value: number | string | null | undefined, emptyLabel = "从未使用"): string {
  if (value == null || value === "") return emptyLabel;
  const date = typeof value === "number" ? new Date(value * 1000) : new Date(value);
  if (Number.isNaN(date.getTime())) return "时间未知";
  return date.toLocaleString("zh-CN", {
    hour12: false, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  });
}

export function formatCallDuration(durationMs: number | null | undefined): string {
  if (durationMs == null || !Number.isFinite(durationMs)) return "—";
  if (durationMs < 1000) return `${Math.round(durationMs)} 毫秒`;
  return `${(durationMs / 1000).toFixed(2)} 秒`;
}

export function formatBboxSummary(bbox: number[] | null | undefined): string {
  if (!bbox || bbox.length !== 4 || bbox.some((value) => !Number.isFinite(value))) return "—";
  const [west, south, east, north] = bbox;
  return `${west.toFixed(2)}, ${south.toFixed(2)} → ${east.toFixed(2)}, ${north.toFixed(2)}`;
}

export function formatCallLog(call: CallLogEntry): FormattedCallLog {
  return {
    time: formatCallTime(call.timestamp),
    tokenName: call.token_name || "未知令牌",
    toolName: call.tool_name || "未知工具",
    layerId: call.layer_id || "—",
    bbox: formatBboxSummary(call.bbox),
    duration: formatCallDuration(call.duration_ms),
    count: call.count == null ? "—" : String(call.count),
    truncated: Boolean(call.truncated),
    error: Boolean(call.error),
    errorType: call.error_type || "",
  };
}

/** 日志后端明确不可用时，绝不能把它误表现为空调用列表。 */
export function logsUnavailableMessage(logsAvailable: boolean, message?: string | null): string | null {
  if (logsAvailable) return null;
  return message || "日志不可用：审计服务未返回可用原因";
}
