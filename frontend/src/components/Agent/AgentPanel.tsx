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
import { formatDateTime, formatNumber, useI18n } from "../../i18n";
import { textOf, useCatalog } from "../../i18n/catalog";
import { AGENT_GROUPS, AGENT_TEXT } from "../../i18n/catalogs/agent";
import { AGENT_CHAT_TEXT } from "../../i18n/catalogs/agentChat";
import { useAgentFocusStore } from "../../store/agentFocusStore";
import { splitAgentAnnotations } from "../MapView/agentFocusUtils";
import AgentChat from "./AgentChat";
import { AiIcon } from "../common/AiIndicators";
import {
  buildClaudeConfig, formatCallLog, formatTokenTime,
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
type CallsResponse = { calls: CallLogEntry[]; logs_available: boolean; message?: string; message_code?: string };
type MintedToken = AgentToken & { token: string; plain_text_notice: string };

const WS_BASE = `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}/ws`;
type Notice = { id: keyof typeof AGENT_TEXT; values?: Record<string, string | number> };
type AuditNotice = "auditReadFailed" | "auditDisconnected" | "auditOffline" | "auditRedis";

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

function CallRow({ call }: { call: CallLogEntry }) {
  const { language } = useI18n();
  const tx = useCatalog(AGENT_TEXT, "agent");
  const formatted = formatCallLog(call, language);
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
        <span style={{ fontFamily: "var(--font-mono)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{tx("layer", { layer: formatted.layerId })}</span>
        <span style={{ fontFamily: "var(--font-mono)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{tx("bbox", { bbox: formatted.bbox })}</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 7, color: formatted.error ? "var(--red)" : "var(--text-3)" }}>
        <span>{tx("duration", { duration: formatted.duration })}</span>
        <span>{tx("count", { count: formatted.count })}</span>
        {formatted.truncated && <span style={{ display: "inline-flex", alignItems: "center", gap: 2, color: "var(--accent-hi)" }}><AlertTriangle size={10} />{tx("truncated")}</span>}
        {formatted.error && <span style={{ display: "inline-flex", alignItems: "center", gap: 2, color: "var(--red)" }}><XCircle size={10} />{formatted.errorType || tx("callFailed")}</span>}
      </div>
    </div>
  );
}

export default function AgentPanel() {
  const { language } = useI18n();
  const tx = useCatalog(AGENT_TEXT, "agent");
  const txChat = useCatalog(AGENT_CHAT_TEXT, "agentChat");
  const [tab, setTab] = useState<"chat" | "external">("chat");
  const groupName = (group: ToolGroup) => textOf(language, AGENT_GROUPS[group.id], "agentGroup", group.id, group.name_zh);
  const groupDescription = (group: ToolGroup) => textOf(language, AGENT_GROUPS[`${group.id}.description`], "agentGroup", `${group.id}.description`, group.description);
  const [tokenData, setTokenData] = useState<TokensResponse | null>(null);
  const [calls, setCalls] = useState<CallLogEntry[]>([]);
  const [logsAvailable, setLogsAvailable] = useState<boolean | null>(null);
  const [logsMessage, setLogsMessage] = useState<AuditNotice | undefined>();
  const [loadError, setLoadError] = useState<Notice | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [tokenName, setTokenName] = useState("");
  const [selectedGroups, setSelectedGroups] = useState<string[]>([]);
  const [selectionInitialized, setSelectionInitialized] = useState(false);
  const [minting, setMinting] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [plainTextToken, setPlainTextToken] = useState<{ name: string; token: string } | null>(null);
  const [copyMessage, setCopyMessage] = useState<keyof typeof AGENT_TEXT | null>(null);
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
    () => buildClaudeConfig(plainTextToken?.token ?? null, tx("repoPath"), tx("tokenPlaceholder")),
    [plainTextToken, tx],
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
      setLoadError({ id: "loadFailed" });
    } finally {
      setRefreshing(false);
    }
  };

  const loadCalls = async (): Promise<boolean> => {
    try {
      const { data } = await apiClient.get<CallsResponse>("/mcp/calls", { params: { include_message_code: true } });
      setCalls(Array.isArray(data.calls) ? data.calls : []);
      setLogsAvailable(data.logs_available);
      setLogsMessage(data.message_code === "redis_disconnected" ? "auditRedis" : undefined);
      return data.logs_available;
    } catch {
      setCalls([]);
      setLogsAvailable(false);
      setLogsMessage("auditReadFailed");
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
          setLogsMessage("auditDisconnected");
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
      setLoadError({ id: "issueFailed" });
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
      setLoadError({ id: "revokeFailed", values: { name: token.name } });
    } finally {
      setRevoking(null);
    }
  };

  const copyConfig = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(configText);
      setCopyMessage("configCopied");
    } catch {
      configRef.current?.focus();
      configRef.current?.select();
      setCopyMessage("copyFailed");
    }
  };

  const clearFocus = async () => {
    setClearingFocus(true);
    try {
      await apiClient.delete("/mcp/focus");
      clearStoredFocus();
      setFocusChannelStatus(true);
    } catch {
      setFocusChannelStatus(false, undefined, "clear_failed");
    } finally {
      setClearingFocus(false);
    }
  };

  const unavailableMessage = logsAvailable === false ? tx(logsMessage ?? "auditOffline") : null;
  const focusCode = useAgentFocusStore((state) => state.channelCode);
  const focusUnavailable = focusAvailable === false
    ? focusCode === "clear_failed" ? tx("focusClearFailed") : (language === "zh-CN" && focusMessage) || tx("focusOffline")
    : null;
  const annotationLayers = useMemo(() => splitAgentAnnotations(focus?.annotations), [focus?.annotations]);
  const annotationCount = annotationLayers.points.features.length + annotationLayers.lines.features.length + annotationLayers.polygons.features.length;
  const canLocateFocus = !!focus && (Array.isArray(focus.bbox) || Array.isArray(focus.center));
  const tokens = tokenData?.tokens ?? [];
  const groups = tokenData?.tool_groups ?? [];
  const scopeNames = (ids: string[]) => ids.map((id) =>
    textOf(language, AGENT_GROUPS[id], "agentGroup", id, groups.find((group) => group.id === id)?.name_zh ?? id),
  ).join(language === "en" ? ", " : "、") || tx("none");

  return (
    <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
      <div role="tablist" style={{ display: "flex", gap: 0, borderBottom: "1px solid var(--border-2)", marginBottom: 10, flexShrink: 0 }}>
        {(["chat", "external"] as const).map((id) => (
          <button type="button" role="tab" aria-selected={tab === id} key={id} onClick={() => setTab(id)} style={{
            flex: 1, cursor: "pointer", padding: "5px 6px", fontSize: 10.5,
            border: "none", borderBottom: tab === id ? "2px solid var(--accent)" : "2px solid transparent",
            background: "transparent", color: tab === id ? "var(--accent-hi)" : "var(--text-3)",
            fontWeight: tab === id ? 700 : 400,
          }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              {id === "chat" && <AiIcon size={11} />}{txChat(id === "chat" ? "tabChat" : "tabExternal")}
            </span>
          </button>
        ))}
      </div>
      {tab === "chat" ? <AgentChat /> : (
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", scrollbarGutter: "stable" }}>
      <SectionTitle>{tx("connection")}</SectionTitle>
      <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "8px 9px", marginBottom: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 10.5, color: "var(--text-1)", fontWeight: 700 }}>
          <CheckCircle2 size={12} color="var(--live)" />{tx("localStdio")}
        </div>
        <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.6, marginTop: 4 }}>
          {tx("connectionHint")}
        </div>
        <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 5 }}>{tx("clientConfig")}</div>
        <textarea ref={configRef} readOnly value={configText} aria-label={tx("configAria")} style={{
          width: "100%", boxSizing: "border-box", resize: "vertical", minHeight: 142, marginTop: 7, padding: "7px 8px",
          fontFamily: "var(--font-mono)", fontSize: 9, lineHeight: 1.5, color: "var(--text-2)", background: "var(--bg-1)", border: "1px solid var(--border-2)", outline: "none",
        }} />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 6 }}>
          <span style={{ fontSize: 9, color: plainTextToken ? "var(--accent-hi)" : "var(--text-3)", lineHeight: 1.4 }}>
            {plainTextToken ? tx("configReady") : tx("configNeedsToken")}
          </span>
          <button onClick={copyConfig} style={{ ...actionButton, flexShrink: 0, fontSize: 9.5, padding: "4px 7px" }}><Copy size={11} />{tx("copy")}</button>
        </div>
        {copyMessage && <div style={{ fontSize: 9.5, color: "var(--accent-hi)", marginTop: 5, lineHeight: 1.5 }}>{tx(copyMessage)}</div>}
      </div>

      <SectionTitle>{tx("token")}</SectionTitle>
      <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "8px 9px", marginBottom: 10 }}>
        <input value={tokenName} onChange={(event) => setTokenName(event.target.value)} placeholder={tx("tokenName")}
          style={{ width: "100%", boxSizing: "border-box", padding: "6px 8px", fontSize: 10.5, background: "var(--bg-1)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none" }} />
        <div style={{ marginTop: 8 }}>
          {groups.map((group) => {
            const active = selectedGroups.includes(group.id);
            return <label key={group.id} style={{ display: "flex", alignItems: "flex-start", gap: 6, padding: "4px 0", cursor: "pointer", borderBottom: "1px solid var(--border-2)" }}>
              <input type="checkbox" checked={active} onChange={() => toggleGroup(group)} style={{ margin: "2px 0 0" }} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 10, color: group.id === "recon" ? "var(--red)" : "var(--text-2)" }}>{groupName(group)}</span>
                <span style={{ display: "block", fontSize: 9, color: "var(--text-3)", lineHeight: 1.4 }}>{groupDescription(group)}</span>
              </span>
              {group.id === "recon" && <ShieldAlert size={12} color="var(--red)" />}
              {pendingReconGrant === group.id && (
                <span onClick={(event) => event.preventDefault()} style={{
                  display: "block", width: "100%", marginTop: 5, padding: "5px 6px", fontSize: 9, lineHeight: 1.5,
                  border: "1px solid var(--red)", color: "var(--red)",
                }}>
                  {tx("grantWarning")}
                  <span style={{ display: "flex", gap: 6, marginTop: 5 }}>
                    <button type="button" onClick={() => toggleGroup(group)} style={{ ...actionButton, padding: "2px 7px", fontSize: 9, color: "var(--red)", borderColor: "var(--red)" }}>{tx("confirmGrant")}</button>
                    <button type="button" onClick={() => setPendingReconGrant(null)} style={{ ...actionButton, padding: "2px 7px", fontSize: 9 }}>{tx("cancel")}</button>
                  </span>
                </span>
              )}
            </label>;
          })}
        </div>
        <button onClick={mintToken} disabled={minting || !tokenName.trim() || selectedGroups.length === 0} style={{
          ...actionButton, width: "100%", marginTop: 8, padding: "6px 0", fontSize: 10.5,
          border: "1px solid var(--accent)", background: "var(--accent-dim)", color: "var(--accent-hi)", fontWeight: 700,
        }}><Plus size={12} />{minting ? tx("issuing") : tx("issue")}</button>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 4, fontSize: 9, color: "var(--red)", lineHeight: 1.5, marginTop: 7 }}>
          <AlertTriangle size={11} style={{ flexShrink: 0, marginTop: 1 }} />{tx("grantHint")}
        </div>
      </div>

      {plainTextToken && <div style={{ border: "1px solid var(--accent)", background: "var(--accent-dim)", padding: "8px 9px", marginBottom: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 5, color: "var(--accent-hi)", fontSize: 10.5, fontWeight: 700 }}><KeyRound size={12} />{tx("newToken", { name: plainTextToken.name })}</div>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: 10.5, color: "var(--text-1)", wordBreak: "break-all", marginTop: 6 }}>{plainTextToken.token}</div>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 4, color: "var(--accent-hi)", fontSize: 9.5, lineHeight: 1.5, marginTop: 6 }}><AlertTriangle size={11} style={{ flexShrink: 0, marginTop: 1 }} />{tx("saveToken")}</div>
      </div>}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 5, fontSize: 9.5, color: "var(--text-3)" }}>
        <span>{tx("tokenCount", { count: formatNumber(tokens.length, language) })}</span>
        <button onClick={loadTokens} disabled={refreshing} title={tx("refreshTokens")} style={{ ...actionButton, border: "none", padding: 0, color: "var(--text-3)" }}><RefreshCw size={12} /></button>
      </div>
      {loadError && <div style={{ fontSize: 9.5, color: "var(--red)", lineHeight: 1.5, marginBottom: 8 }}>{tx(loadError.id, loadError.values)}</div>}
      {!tokenData && !loadError && <div style={{ fontSize: 10.5, color: "var(--text-3)", padding: "7px 0" }}>{tx("loadingTokens")}</div>}
      {tokens.map((token) => <div key={token.id} style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "7px 8px", marginBottom: 5 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {token.revoked ? <CircleOff size={12} color="var(--red)" /> : <CheckCircle2 size={12} color="var(--live)" />}
          <span style={{ fontSize: 10.5, color: "var(--text-1)", fontWeight: 700, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{token.name}</span>
          {!token.revoked && (pendingRevoke === token.id ? (
            <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
              <button onClick={() => revokeToken(token)} disabled={revoking === token.id} title={tx("revokeHint")} style={{ ...actionButton, padding: "3px 5px", fontSize: 9, color: "var(--red)", borderColor: "var(--red)" }}><Trash2 size={11} />{revoking === token.id ? tx("revoking") : tx("confirmRevoke")}</button>
              <button onClick={() => setPendingRevoke(null)} style={{ ...actionButton, padding: "3px 5px", fontSize: 9 }}>{tx("cancel")}</button>
            </span>
          ) : (
            <button onClick={() => revokeToken(token)} title={tx("revokeTitle")} style={{ ...actionButton, padding: "3px 5px", fontSize: 9, color: "var(--text-3)" }}><Trash2 size={11} />{tx("revoke")}</button>
          ))}
        </div>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: 9.5, color: "var(--text-2)", marginTop: 4 }}>{token.preview}</div>
        <div style={{ fontSize: 9, color: token.revoked ? "var(--red)" : "var(--text-3)", lineHeight: 1.55, marginTop: 4 }}>
          {token.revoked ? tx("revoked") : tx("scope", { groups: scopeNames(token.groups) })}<br />{tx("dates", { created: formatTokenTime(token.created_at, tx("unknownTime"), language), used: formatTokenTime(token.last_used_at, undefined, language) })}
        </div>
      </div>)}

      <div style={{ marginTop: 14, paddingTop: 10, borderTop: "1px solid var(--border-2)" }}>
        <SectionTitle>{tx("permissions")}</SectionTitle>
        <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.55, marginBottom: 7 }}>
          {tx("permissionsHint")}
        </div>
        {tokens.length === 0 ? <div style={{ fontSize: 10, color: "var(--text-3)", padding: "5px 0" }}>{tx("noPermissions")}</div> : <div style={{ overflowX: "auto", border: "1px solid var(--border-2)" }}>
          <table style={{ width: "100%", minWidth: 430, borderCollapse: "collapse", fontSize: 9 }}>
            <thead><tr>{[tx("token"), ...groups.map(groupName)].map((label) => <th key={label} style={{ padding: "5px", color: "var(--text-3)", fontWeight: 400, textAlign: "center", borderBottom: "1px solid var(--border-2)", whiteSpace: "nowrap" }}>{label}</th>)}</tr></thead>
            <tbody>{tokens.map((token) => <tr key={token.id}>
              <td style={{ padding: "5px", color: token.revoked ? "var(--red)" : "var(--text-2)", borderBottom: "1px solid var(--border-2)", whiteSpace: "nowrap" }}>{token.name}</td>
              {groups.map((group) => <td key={group.id} style={{ padding: "5px", textAlign: "center", borderBottom: "1px solid var(--border-2)" }} title={token.groups.includes(group.id) ? tx("granted") : tx("notGranted")}>
                {token.groups.includes(group.id) ? <Eye size={12} color={token.revoked ? "var(--red)" : "var(--live)"} /> : <span style={{ color: "var(--text-3)" }}>—</span>}
              </td>)}
            </tr>)}</tbody>
          </table>
        </div>}
      </div>

      <div style={{ marginTop: 14, paddingTop: 10, borderTop: "1px solid var(--border-2)" }}>
        <SectionTitle>{tx("liveLog")}</SectionTitle>
        {unavailableMessage ? <div style={{ display: "flex", alignItems: "flex-start", gap: 5, border: "1px solid var(--red)", padding: "7px 8px", color: "var(--red)", fontSize: 10, lineHeight: 1.5 }}><XCircle size={12} style={{ flexShrink: 0, marginTop: 1 }} />{unavailableMessage}</div> : calls.length === 0 ? <div style={{ fontSize: 10, color: "var(--text-3)", padding: "7px 0" }}>{logsAvailable == null ? tx("loadingLogs") : tx("emptyLogs")}</div> : <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)" }}>{calls.map((call, index) => <CallRow key={`${call.timestamp ?? "unknown"}-${call.tool_name ?? "tool"}-${index}`} call={call} />)}</div>}
      </div>

      <div style={{ marginTop: 14, paddingTop: 10, borderTop: "1px solid var(--border-2)" }}>
        <SectionTitle>{tx("mapFocus")}</SectionTitle>
        {focusUnavailable ? <div style={{ display: "flex", alignItems: "flex-start", gap: 5, border: "1px solid var(--red)", padding: "7px 8px", color: "var(--red)", fontSize: 10, lineHeight: 1.5 }}><XCircle size={12} style={{ flexShrink: 0, marginTop: 1 }} />{focusUnavailable}</div> : focusAvailable == null ? <div style={{ fontSize: 10, color: "var(--text-3)", padding: "7px 0" }}>{tx("loadingFocus")}</div> : !focus ? <div style={{ fontSize: 10, color: "var(--text-3)", padding: "7px 0" }}>{tx("emptyFocus")}</div> : <div style={{ border: "1px solid var(--accent)", background: "var(--accent-dim)", padding: "8px 9px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 5, color: "var(--accent-hi)", fontSize: 10.5, fontWeight: 700 }}><Bot size={12} />{tx("agentAnnotation")}</div>
          <div style={{ fontSize: 10, color: "var(--text-2)", lineHeight: 1.55, marginTop: 5 }}>{tx("sender", { name: focus.token_name || tx("anonymousAgent") })}</div>
          <div style={{ fontSize: 10, color: "var(--text-2)", lineHeight: 1.55 }}>{tx("received", { time: focus.receivedAt && Number.isFinite(focus.receivedAt) ? formatDateTime(focus.receivedAt, language) : tx("unknownTime") })}</div>
          <div style={{ fontSize: 10, color: "var(--text-2)", lineHeight: 1.55 }}>{tx("annotations", { count: formatNumber(annotationCount, language) })}</div>
          {focus.note && <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.55, marginTop: 5, wordBreak: "break-word" }}>{tx("note", { note: focus.note })}</div>}
        </div>}
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10, color: "var(--text-2)", marginTop: 8, cursor: "pointer" }}>
          <input type="checkbox" checked={layerEnabled} onChange={(event) => setLayerEnabled(event.target.checked)} />{tx("showLayer")}
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10, color: "var(--text-2)", marginTop: 6, cursor: "pointer" }}>
          <input type="checkbox" checked={autoFollow} onChange={(event) => setAutoFollow(event.target.checked)} />{tx("follow")}
        </label>
        <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
          <button onClick={requestLocate} disabled={!canLocateFocus} style={{ ...actionButton, flex: 1, padding: "5px 6px", fontSize: 10, opacity: canLocateFocus ? 1 : 0.5 }}><LocateFixed size={12} />{tx("locate")}</button>
          <button onClick={clearFocus} disabled={!focus || clearingFocus} style={{ ...actionButton, flex: 1, padding: "5px 6px", fontSize: 10, color: "var(--red)", opacity: focus && !clearingFocus ? 1 : 0.5 }}><Trash2 size={12} />{clearingFocus ? tx("clearing") : tx("clear")}</button>
        </div>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 4, color: "var(--text-3)", fontSize: 9.5, lineHeight: 1.5, marginTop: 7 }}><MapPinned size={11} style={{ flexShrink: 0, marginTop: 1 }} />{tx("symbolHint")}</div>
      </div>

      <div style={{ marginTop: 14, paddingTop: 10, borderTop: "1px solid var(--border-2)", fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.65 }}>
        <SectionTitle>{tx("about")}</SectionTitle>
        {tx("aboutStart")} <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-2)" }}>ggip_capabilities</span>{" "}{tx("aboutMiddle")} <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-2)" }}>layer_id</span> {tx("aboutEnd")}
      </div>
      </div>
      )}
    </div>
  );
}
