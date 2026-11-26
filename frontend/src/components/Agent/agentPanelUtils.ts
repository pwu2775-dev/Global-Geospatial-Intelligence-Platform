import { formatDateTime, formatNumber, type Language } from "../../i18n";
import { fill, textOf } from "../../i18n/catalog";
import { AGENT_TEXT } from "../../i18n/catalogs/agent";

function label(language: Language, id: keyof typeof AGENT_TEXT): string {
  return textOf(language, AGENT_TEXT[id], "agent", id);
}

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
export function buildClaudeConfig(token: string | null, cwd = label("zh-CN", "repoPath"), placeholder = label("zh-CN", "tokenPlaceholder")): string {
  return JSON.stringify({
    mcpServers: {
      ggip: {
        command: "python",
        args: ["-m", "mcp_server.server"],
        cwd,
        env: { GGIP_MCP_TOKEN: token || placeholder },
      },
    },
  }, null, 2);
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function formatCallTime(timestamp: string | null | undefined, language: Language = "zh-CN"): string {
  if (!timestamp) return label(language, "unknownTime");
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return label(language, "unknownTime");
  if (language !== "zh-CN") return formatDateTime(date, language, {
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
    hourCycle: "h23", timeZone: "UTC", timeZoneName: "short",
  });
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} UTC`;
}

/**
 * 令牌的 created_at / last_used_at 来自后端的 `time.time()`，是 **Unix 秒**。
 *
 * `new Date(n)` 把数字当毫秒解释，直接传进去会把 2026 年显示成 1970 年 1 月
 * ——浏览器实测时正是这么暴露出来的。这里显式乘 1000；同时兼容 ISO 字符串，
 * 免得后端哪天改成返回字符串又静默错一次。
 */
export function formatTokenTime(value: number | string | null | undefined, emptyLabel?: string, language: Language = "zh-CN"): string {
  if (value == null || value === "") return emptyLabel ?? label(language, "neverUsed");
  const date = typeof value === "number" ? new Date(value * 1000) : new Date(value);
  if (Number.isNaN(date.getTime())) return label(language, "unknownTime");
  return formatDateTime(date, language, {
    hour12: false, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  });
}

export function formatCallDuration(durationMs: number | null | undefined, language: Language = "zh-CN"): string {
  if (durationMs == null || !Number.isFinite(durationMs)) return "—";
  const milliseconds = durationMs < 1000;
  const digits = milliseconds ? 0 : 2;
  const n = new Intl.NumberFormat(language, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(milliseconds ? durationMs : durationMs / 1000);
  return fill(label(language, milliseconds ? "durationMs" : "durationSeconds"), { n });
}

export function formatBboxSummary(bbox: number[] | null | undefined, language: Language = "zh-CN"): string {
  if (!bbox || bbox.length !== 4 || bbox.some((value) => !Number.isFinite(value))) return "—";
  const number = new Intl.NumberFormat(language, { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });
  const [west, south, east, north] = bbox.map((value) => number.format(value));
  return `${west}, ${south} → ${east}, ${north}`;
}

export function formatCallLog(call: CallLogEntry, language: Language = "zh-CN"): FormattedCallLog {
  return {
    time: formatCallTime(call.timestamp, language),
    tokenName: call.token_name || label(language, "unknownToken"),
    toolName: call.tool_name || label(language, "unknownTool"),
    layerId: call.layer_id || "—",
    bbox: formatBboxSummary(call.bbox, language),
    duration: formatCallDuration(call.duration_ms, language),
    count: call.count == null ? "—" : formatNumber(call.count, language),
    truncated: Boolean(call.truncated),
    error: Boolean(call.error),
    errorType: call.error_type || "",
  };
}

/** 日志后端明确不可用时，绝不能把它误表现为空调用列表。 */
export function logsUnavailableMessage(logsAvailable: boolean, message?: string | null): string | null {
  if (logsAvailable) return null;
  return message || label("zh-CN", "auditOffline");
}
