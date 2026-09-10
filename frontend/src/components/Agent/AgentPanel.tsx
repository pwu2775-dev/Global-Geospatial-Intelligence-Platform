/**
 * 「智能体」面板：管理 MCP stdio 接入令牌，并如实展示 Agent 审计调用。
 * 令牌明文仅保留在本组件内存中；卸载或刷新令牌列表后立即消失。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, CheckCircle2, CircleOff, Copy, Eye, KeyRound,
  Bot, LocateFixed, MapPinned, Plus, RefreshCw, ShieldAlert, Trash2, XCircle,
} from "lucide-react";
import apiClient from "../../api/client";
import { useAgentFocusStore } from "../../store/agentFocusStore";
import { focusUnavailableMessage, splitAgentAnnotations } from "../MapView/agentFocusUtils";
import {
  buildClaudeConfig, formatCallLog, formatTokenTime, logsUnavailableMessage,
  type CallLogEntry,
} from "./agentPanelUtils";

type ToolGroup = { id: string; name_zh: string; description: string };
type AgentToken = {
  id: string;
  name: string;
  groups: string[];
  created_at: number;
  last_used_at: number | null;
  revoked: boolean;
  preview: string;
};
type TokensResponse = { tokens: AgentToken[]; tool_groups: ToolGroup[]; default_groups: string[] };
type CallsResponse = { calls: CallLogEntry[]; logs_available: boolean; message?: string };
type MintedToken = AgentToken & { token: string; plain_text_notice: string };

const WS_BASE = `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}/ws`;
const REPOSITORY_PATH_PLACEHOLDER = "<仓库路径>";

const actionButton = {
  display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 4,
  cursor: "pointer", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)",
} as const;

function isCallLogEntry(value: unknown): value is CallLogEntry {
  return typeof value === "object" && value !== null && "tool_name" in value && "token_name" in value;
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <div className="section-label" style={{ marginBottom: 6 }}>{children}</div>;
}

function formatFocusTime(timestamp: number | undefined): string {
  if (!timestamp) return "时间未知";
  const time = new Date(timestamp);
  return Number.isNaN(time.getTime()) ? "时间未知" : time.toLocaleString("zh-CN", { hour12: false });
}

function focusRequestError(error: unknown): string {
  const detail = (error as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  return typeof detail === "string" ? detail : "聚焦通道不可用：无法清空标注";
}

function CallRow({ call }: { call: CallLogEntry }) {
  const formatted = formatCallLog(call);
  const errorColor = formatted.error ? "var(--red)" : "var(--text-2)";

  return (
    <div style={{
      borderBottom: "1px solid var(--border-2)", borderLeft: `2px solid ${formatted.error ? "var(--red)" : "transparent"}`,
      padding: "6px 6px", fontSize: 9.5, color: errorColor, lineHeight: 1.5,
    }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 5, minWidth: 0 }}>
        <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-3)", flexShrink: 0 }}>{formatted.time}</span>
        <span style={{ color: errorColor, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{formatted.tokenName}</span>
        <span style={{ fontFamily: "var(--font-mono)", color: errorColor, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 700 }}>{formatted.toolName}</span>
      </div>
      <div style={{ display: "flex", gap: 8, color: formatted.error ? "var(--red)" : "var(--text-3)", overflow: "hidden" }}>
        <span style={{ fontFamily: "var(--font-mono)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>层 {formatted.layerId}</span>
        <span style={{ fontFamily: "var(--font-mono)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>框 {formatted.bbox}</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 7, color: formatted.error ? "var(--red)" : "var(--text-3)" }}>
        <span>耗时 {formatted.duration}</span>
        <span>条数 {formatted.count}</span>
        {formatted.truncated && <span style={{ display: "inline-flex", alignItems: "center", gap: 2, color: "var(--accent-hi)" }}><AlertTriangle size={10} />已截断</span>}
        {formatted.error && <span style={{ display: "inline-flex", alignItems: "center", gap: 2, color: "var(--red)" }}><XCircle size={10} />{formatted.errorType || "调用失败"}</span>}
      </div>
    </div>
  );
}

export default function AgentPanel() {
  const [tokenData, setTokenData] = useState<TokensResponse | null>(null);
  const [calls, setCalls] = useState<CallLogEntry[]>([]);
  const [logsAvailable, setLogsAvailable] = useState<boolean | null>(null);
  const [logsMessage, setLogsMessage] = useState<string | undefined>();
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [tokenName, setTokenName] = useState("");
  const [selectedGroups, setSelectedGroups] = useState<string[]>([]);
  const [selectionInitialized, setSelectionInitialized] = useState(false);
  const [minting, setMinting] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [plainTextToken, setPlainTextToken] = useState<{ name: string; token: string } | null>(null);
  const [copyMessage, setCopyMessage] = useState<string | null>(null);
  const [clearingFocus, setClearingFocus] = useState(false);
  const [pendingRevoke, setPendingRevoke] = useState<string | null>(null);
  const [pendingReconGrant, setPendingReconGrant] = useState<string | null>(null);
  const configRef = useRef<HTMLTextAreaElement | null>(null);
  const focus = useAgentFocusStore((state) => state.focus);
  const layerEnabled = useAgentFocusStore((state) => state.layerEnabled);
  const autoFollow = useAgentFocusStore((state) => state.autoFollow);
  const focusAvailable = useAgentFocusStore((state) => state.channelAvailable);
  const focusMessage = useAgentFocusStore((state) => state.channelMessage);
  const setLayerEnabled = useAgentFocusStore((state) => state.setLayerEnabled);
  const setAutoFollow = useAgentFocusStore((state) => state.setAutoFollow);
  const clearStoredFocus = useAgentFocusStore((state) => state.clearFocus);
  const requestLocate = useAgentFocusStore((state) => state.requestLocate);
  const setFocusChannelStatus = useAgentFocusStore((state) => state.setChannelStatus);

  const configText = useMemo(
    () => buildClaudeConfig(plainTextToken?.token ?? null, REPOSITORY_PATH_PLACEHOLDER),
    [plainTextToken],
  );

  const loadTokens = async () => {
    setRefreshing(true);
    setLoadError(null);
    // 服务端只会在签发响应中给出明文；主动刷新代表用户已离开该瞬间。
    setPlainTextToken(null);
    try {
      const { data } = await apiClient.get<TokensResponse>("/mcp/tokens");
      setTokenData(data);
      if (!selectionInitialized) {
        setSelectedGroups(data.default_groups.filter((group) => group !== "recon"));
        setSelectionInitialized(true);
      }
    } catch {
      setLoadError("无法读取智能体令牌登记表。请确认 MCP 服务组件已部署且后端可访问。");
    } finally {
      setRefreshing(false);
    }
  };

  const loadCalls = async (): Promise<boolean> => {
    try {
      const { data } = await apiClient.get<CallsResponse>("/mcp/calls");
      setCalls(Array.isArray(data.calls) ? data.calls : []);
      setLogsAvailable(data.logs_available);
      setLogsMessage(data.message);
      return data.logs_available;
    } catch {
      setCalls([]);
      setLogsAvailable(false);
      setLogsMessage("日志不可用：无法读取审计服务");
      return false;
    }
  };

  useEffect(() => { void loadTokens(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let disposed = false;
    let socket: WebSocket | null = null;

    const appendCall = (call: CallLogEntry) => {
      setCalls((current) => {
        const signature = JSON.stringify(call);
        if (current.some((entry) => JSON.stringify(entry) === signature)) return current;
        return [call, ...current].slice(0, 200);
      });
    };

    const connect = async () => {
      const historyAvailable = await loadCalls();
      if (disposed) return;
      try {
        socket = new WebSocket(`${WS_BASE}/mcp/calls`);
        socket.onmessage = (event) => {
          try {
            const message: unknown = JSON.parse(event.data);
            if (isCallLogEntry(message)) {
              appendCall(message);
              setLogsAvailable(true);
              setLogsMessage(undefined);
            }
          } catch {
            // 非 JSON 或连接确认都不属于审计行，忽略即可。
          }
        };
        socket.onerror = () => {};
      } catch {
        if (!disposed && historyAvailable) {
          setLogsAvailable(false);
          setLogsMessage("日志不可用：实时审计连接未建立");
        }
      }
    };

    void connect();
    return () => {
      disposed = true;
      if (socket) {
        socket.onclose = null;
        socket.close();
      }
    };
    // 面板每次打开建立一条连接，卸载时显式关闭；不依赖外部全局连接。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 二次确认一律走面板内联状态，不用原生 window.confirm：后者是浏览器样式的
  // 模态框，与本项目克制的军工界面完全不搭，且会阻塞整个页面。
  const toggleGroup = (group: ToolGroup) => {
    const selected = selectedGroups.includes(group.id);
    if (!selected && group.id === "recon" && pendingReconGrant !== group.id) {
      setPendingReconGrant(group.id);
      return;
    }
    setPendingReconGrant(null);
    setSelectedGroups((current) => selected ? current.filter((id) => id !== group.id) : [...current, group.id]);
  };

  const mintToken = async () => {
    if (!tokenName.trim() || selectedGroups.length === 0) return;
    setMinting(true);
    try {
      const { data } = await apiClient.post<MintedToken>("/mcp/tokens", {
        name: tokenName.trim(), groups: selectedGroups,
      });
      setPlainTextToken({ name: data.name, token: data.token });
      setTokenData((current) => current ? { ...current, tokens: [data, ...current.tokens] } : current);
      setTokenName("");
      setCopyMessage(null);
    } catch {
      setLoadError("令牌签发失败。请检查名称、工具组和 MCP 服务状态。");
    } finally {
      setMinting(false);
    }
  };

  const revokeToken = async (token: AgentToken) => {
    if (pendingRevoke !== token.id) {
      setPendingRevoke(token.id);
      return;
    }
    setPendingRevoke(null);
    setRevoking(token.id);
    try {
      await apiClient.delete(`/mcp/tokens/${token.id}`);
      setTokenData((current) => current ? {
        ...current,
        tokens: current.tokens.map((item) => item.id === token.id ? { ...item, revoked: true } : item),
      } : current);
    } catch {
      setLoadError(`吊销令牌「${token.name}」失败。`);
    } finally {
      setRevoking(null);
    }
  };

  const copyConfig = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(configText);
      setCopyMessage("配置已复制到剪贴板。");
    } catch {
      configRef.current?.focus();
      configRef.current?.select();
      setCopyMessage("剪贴板权限被拒或不可用；已选中配置，请按 Ctrl/Cmd+C 手动复制。");
    }
  };

  const clearFocus = async () => {
    setClearingFocus(true);
    try {
      await apiClient.delete("/mcp/focus");
      clearStoredFocus();
      setFocusChannelStatus(true);
    } catch (error) {
      setFocusChannelStatus(false, focusRequestError(error));
    } finally {
      setClearingFocus(false);
    }
  };

  const unavailableMessage = logsAvailable == null ? null : logsUnavailableMessage(logsAvailable, logsMessage);
  const focusUnavailable = focusUnavailableMessage(focusAvailable, focusMessage);
  const annotationLayers = useMemo(() => splitAgentAnnotations(focus?.annotations), [focus?.annotations]);
  const annotationCount = annotationLayers.points.features.length + annotationLayers.lines.features.length + annotationLayers.polygons.features.length;
  const canLocateFocus = !!focus && (Array.isArray(focus.bbox) || Array.isArray(focus.center));
  const tokens = tokenData?.tokens ?? [];
  const groups = tokenData?.tool_groups ?? [];

  return (
    <div>
      <SectionTitle>连接</SectionTitle>
      <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "8px 9px", marginBottom: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 10.5, color: "var(--text-1)", fontWeight: 700 }}>
          <CheckCircle2 size={12} color="var(--live)" />本机 stdio 接入
        </div>
        <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.6, marginTop: 4 }}>
          MCP 服务由 Claude 在本机作为子进程启动；管理接口未提供运行状态探测，以下配置描述接入方式而非在线状态。
        </div>
        <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 5 }}>Claude Desktop / Claude Code 配置</div>
        <textarea ref={configRef} readOnly value={configText} aria-label="Claude MCP 配置" style={{
          width: "100%", boxSizing: "border-box", resize: "vertical", minHeight: 142, marginTop: 7, padding: "7px 8px",
          fontFamily: "var(--font-mono)", fontSize: 9, lineHeight: 1.5, color: "var(--text-2)", background: "var(--bg-1)", border: "1px solid var(--border-2)", outline: "none",
        }} />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 6 }}>
          <span style={{ fontSize: 9, color: plainTextToken ? "var(--accent-hi)" : "var(--text-3)", lineHeight: 1.4 }}>
            {plainTextToken ? "配置已填入刚签发的令牌；离开或刷新后将恢复占位符。" : "请先签发令牌，再复制含令牌的配置。"}
          </span>
          <button onClick={copyConfig} style={{ ...actionButton, flexShrink: 0, fontSize: 9.5, padding: "4px 7px" }}><Copy size={11} />复制</button>
        </div>
        {copyMessage && <div style={{ fontSize: 9.5, color: "var(--accent-hi)", marginTop: 5, lineHeight: 1.5 }}>{copyMessage}</div>}
      </div>

      <SectionTitle>令牌</SectionTitle>
      <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "8px 9px", marginBottom: 10 }}>
        <input value={tokenName} onChange={(event) => setTokenName(event.target.value)} placeholder="令牌名称，例如：研判席 Claude"
          style={{ width: "100%", boxSizing: "border-box", padding: "6px 8px", fontSize: 10.5, background: "var(--bg-1)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none" }} />
        <div style={{ marginTop: 8 }}>
          {groups.map((group) => {
            const active = selectedGroups.includes(group.id);
            return <label key={group.id} style={{ display: "flex", alignItems: "flex-start", gap: 6, padding: "4px 0", cursor: "pointer", borderBottom: "1px solid var(--border-2)" }}>
              <input type="checkbox" checked={active} onChange={() => toggleGroup(group)} style={{ margin: "2px 0 0" }} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 10, color: group.id === "recon" ? "var(--red)" : "var(--text-2)" }}>{group.name_zh}</span>
                <span style={{ display: "block", fontSize: 9, color: "var(--text-3)", lineHeight: 1.4 }}>{group.description}</span>
              </span>
              {group.id === "recon" && <ShieldAlert size={12} color="var(--red)" />}
              {pendingReconGrant === group.id && (
                <span onClick={(event) => event.preventDefault()} style={{
                  display: "block", width: "100%", marginTop: 5, padding: "5px 6px", fontSize: 9, lineHeight: 1.5,
                  border: "1px solid var(--red)", color: "var(--red)",
                }}>
                  主动探测会对外发起 DNS / WHOIS / SSL / CVE / IP 情报查询，不等同于读取平台已有数据。
                  <span style={{ display: "flex", gap: 6, marginTop: 5 }}>
                    <button type="button" onClick={() => toggleGroup(group)} style={{ ...actionButton, padding: "2px 7px", fontSize: 9, color: "var(--red)", borderColor: "var(--red)" }}>确认授予</button>
                    <button type="button" onClick={() => setPendingReconGrant(null)} style={{ ...actionButton, padding: "2px 7px", fontSize: 9 }}>取消</button>
                  </span>
                </span>
              )}
            </label>;
          })}
        </div>
        <button onClick={mintToken} disabled={minting || !tokenName.trim() || selectedGroups.length === 0} style={{
          ...actionButton, width: "100%", marginTop: 8, padding: "6px 0", fontSize: 10.5,
          border: "1px solid var(--accent)", background: "var(--accent-dim)", color: "var(--accent-hi)", fontWeight: 700,
        }}><Plus size={12} />{minting ? "签发中…" : "签发新令牌"}</button>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 4, fontSize: 9, color: "var(--red)", lineHeight: 1.5, marginTop: 7 }}>
          <AlertTriangle size={11} style={{ flexShrink: 0, marginTop: 1 }} />主动探测组不会默认勾选；启用时会再次确认，因为它会对外发起探测而非读取平台已有数据。
        </div>
      </div>

      {plainTextToken && <div style={{ border: "1px solid var(--accent)", background: "var(--accent-dim)", padding: "8px 9px", marginBottom: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 5, color: "var(--accent-hi)", fontSize: 10.5, fontWeight: 700 }}><KeyRound size={12} />{plainTextToken.name} 的新令牌</div>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: 10.5, color: "var(--text-1)", wordBreak: "break-all", marginTop: 6 }}>{plainTextToken.token}</div>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 4, color: "var(--accent-hi)", fontSize: 9.5, lineHeight: 1.5, marginTop: 6 }}><AlertTriangle size={11} style={{ flexShrink: 0, marginTop: 1 }} />此明文不会再次显示，请立即保存。</div>
      </div>}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 5, fontSize: 9.5, color: "var(--text-3)" }}>
        <span>{tokens.length} 个令牌登记</span>
        <button onClick={loadTokens} disabled={refreshing} title="刷新令牌列表（会隐藏刚签发的明文）" style={{ ...actionButton, border: "none", padding: 0, color: "var(--text-3)" }}><RefreshCw size={12} /></button>
      </div>
      {loadError && <div style={{ fontSize: 9.5, color: "var(--red)", lineHeight: 1.5, marginBottom: 8 }}>{loadError}</div>}
      {!tokenData && !loadError && <div style={{ fontSize: 10.5, color: "var(--text-3)", padding: "7px 0" }}>加载令牌登记表…</div>}
      {tokens.map((token) => <div key={token.id} style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "7px 8px", marginBottom: 5 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {token.revoked ? <CircleOff size={12} color="var(--red)" /> : <CheckCircle2 size={12} color="var(--live)" />}
          <span style={{ fontSize: 10.5, color: "var(--text-1)", fontWeight: 700, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{token.name}</span>
          {!token.revoked && (pendingRevoke === token.id ? (
            <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
              <button onClick={() => revokeToken(token)} disabled={revoking === token.id} title="吊销后 Agent 立即失去所有工具可见性，且不可恢复" style={{ ...actionButton, padding: "3px 5px", fontSize: 9, color: "var(--red)", borderColor: "var(--red)" }}><Trash2 size={11} />{revoking === token.id ? "吊销中…" : "确认吊销"}</button>
              <button onClick={() => setPendingRevoke(null)} style={{ ...actionButton, padding: "3px 5px", fontSize: 9 }}>取消</button>
            </span>
          ) : (
            <button onClick={() => revokeToken(token)} title="吊销令牌" style={{ ...actionButton, padding: "3px 5px", fontSize: 9, color: "var(--text-3)" }}><Trash2 size={11} />吊销</button>
          ))}
        </div>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: 9.5, color: "var(--text-2)", marginTop: 4 }}>{token.preview}</div>
        <div style={{ fontSize: 9, color: token.revoked ? "var(--red)" : "var(--text-3)", lineHeight: 1.55, marginTop: 4 }}>
          {token.revoked ? "已吊销" : `作用域：${token.groups.join("、") || "无"}`}<br />创建 {formatTokenTime(token.created_at, "时间未知")} · 最后使用 {formatTokenTime(token.last_used_at)}
        </div>
      </div>)}

      <div style={{ marginTop: 14, paddingTop: 10, borderTop: "1px solid var(--border-2)" }}>
        <SectionTitle>工具授权</SectionTitle>
        <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.55, marginBottom: 7 }}>
          未授权的工具组不会出现在 Agent 的 tools/list 里，不是调用时才拒绝；这样既守住权限边界，也不浪费 Agent 上下文。
        </div>
        {tokens.length === 0 ? <div style={{ fontSize: 10, color: "var(--text-3)", padding: "5px 0" }}>签发令牌后显示授权矩阵。</div> : <div style={{ overflowX: "auto", border: "1px solid var(--border-2)" }}>
          <table style={{ width: "100%", minWidth: 430, borderCollapse: "collapse", fontSize: 9 }}>
            <thead><tr>{["令牌", ...groups.map((group) => group.name_zh)].map((label) => <th key={label} style={{ padding: "5px", color: "var(--text-3)", fontWeight: 400, textAlign: "center", borderBottom: "1px solid var(--border-2)", whiteSpace: "nowrap" }}>{label}</th>)}</tr></thead>
            <tbody>{tokens.map((token) => <tr key={token.id}>
              <td style={{ padding: "5px", color: token.revoked ? "var(--red)" : "var(--text-2)", borderBottom: "1px solid var(--border-2)", whiteSpace: "nowrap" }}>{token.name}</td>
              {groups.map((group) => <td key={group.id} style={{ padding: "5px", textAlign: "center", borderBottom: "1px solid var(--border-2)" }} title={token.groups.includes(group.id) ? "已授权" : "未授权"}>
                {token.groups.includes(group.id) ? <Eye size={12} color={token.revoked ? "var(--red)" : "var(--live)"} /> : <span style={{ color: "var(--text-3)" }}>—</span>}
              </td>)}
            </tr>)}</tbody>
          </table>
        </div>}
      </div>

      <div style={{ marginTop: 14, paddingTop: 10, borderTop: "1px solid var(--border-2)" }}>
        <SectionTitle>实时调用日志</SectionTitle>
        {unavailableMessage ? <div style={{ display: "flex", alignItems: "flex-start", gap: 5, border: "1px solid var(--red)", padding: "7px 8px", color: "var(--red)", fontSize: 10, lineHeight: 1.5 }}><XCircle size={12} style={{ flexShrink: 0, marginTop: 1 }} />{unavailableMessage}</div> : calls.length === 0 ? <div style={{ fontSize: 10, color: "var(--text-3)", padding: "7px 0" }}>{logsAvailable == null ? "读取近期审计日志…" : "近期没有 Agent 工具调用。"}</div> : <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)" }}>{calls.map((call, index) => <CallRow key={`${call.timestamp ?? "unknown"}-${call.tool_name ?? "tool"}-${index}`} call={call} />)}</div>}
      </div>

      <div style={{ marginTop: 14, paddingTop: 10, borderTop: "1px solid var(--border-2)" }}>
        <SectionTitle>地图聚焦</SectionTitle>
        {focusUnavailable ? <div style={{ display: "flex", alignItems: "flex-start", gap: 5, border: "1px solid var(--red)", padding: "7px 8px", color: "var(--red)", fontSize: 10, lineHeight: 1.5 }}><XCircle size={12} style={{ flexShrink: 0, marginTop: 1 }} />{focusUnavailable}</div> : focusAvailable == null ? <div style={{ fontSize: 10, color: "var(--text-3)", padding: "7px 0" }}>读取 Agent 地图聚焦…</div> : !focus ? <div style={{ fontSize: 10, color: "var(--text-3)", padding: "7px 0" }}>当前没有 Agent 地图聚焦。</div> : <div style={{ border: "1px solid var(--accent)", background: "var(--accent-dim)", padding: "8px 9px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 5, color: "var(--accent-hi)", fontSize: 10.5, fontWeight: 700 }}><Bot size={12} />Agent 生成标注 · 非平台实测</div>
          <div style={{ fontSize: 10, color: "var(--text-2)", lineHeight: 1.55, marginTop: 5 }}>推送者：{focus.token_name || "未命名 Agent"}</div>
          <div style={{ fontSize: 10, color: "var(--text-2)", lineHeight: 1.55 }}>接收时间：{formatFocusTime(focus.receivedAt)}</div>
          <div style={{ fontSize: 10, color: "var(--text-2)", lineHeight: 1.55 }}>标注要素：{annotationCount} 个</div>
          {focus.note && <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.55, marginTop: 5, wordBreak: "break-word" }}>研判说明：{focus.note}</div>}
        </div>}
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10, color: "var(--text-2)", marginTop: 8, cursor: "pointer" }}>
          <input type="checkbox" checked={layerEnabled} onChange={(event) => setLayerEnabled(event.target.checked)} />显示 Agent 标注图层
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10, color: "var(--text-2)", marginTop: 6, cursor: "pointer" }}>
          <input type="checkbox" checked={autoFollow} onChange={(event) => setAutoFollow(event.target.checked)} />收到新聚焦时自动跟随地图
        </label>
        <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
          <button onClick={requestLocate} disabled={!canLocateFocus} style={{ ...actionButton, flex: 1, padding: "5px 6px", fontSize: 10, opacity: canLocateFocus ? 1 : 0.5 }}><LocateFixed size={12} />定位到该区域</button>
          <button onClick={clearFocus} disabled={!focus || clearingFocus} style={{ ...actionButton, flex: 1, padding: "5px 6px", fontSize: 10, color: "var(--red)", opacity: focus && !clearingFocus ? 1 : 0.5 }}><Trash2 size={12} />{clearingFocus ? "清空中…" : "清空标注"}</button>
        </div>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 4, color: "var(--text-3)", fontSize: 9.5, lineHeight: 1.5, marginTop: 7 }}><MapPinned size={11} style={{ flexShrink: 0, marginTop: 1 }} />地图上的虚线与环形符号表示 Agent 研判标注；它们不是平台实测图层。</div>
      </div>

      <div style={{ marginTop: 14, paddingTop: 10, borderTop: "1px solid var(--border-2)", fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.65 }}>
        <SectionTitle>说明</SectionTitle>
        平台没有把约 150 个端点逐一变成工具，而是收敛为少量按参数取数的工具。Agent 应先调用 <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-2)" }}>ggip_capabilities</span>，再按 <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-2)" }}>layer_id</span> 取数；外部信源文本会标记为不可信数据，必须与平台确认信息区分研判。
      </div>
    </div>
  );
}
