import { useEffect, useRef, useState } from "react";
import { ChevronDown, Plus, Send, Trash2 } from "lucide-react";
import { listConnections, type Connection, type Preset } from "../../api/aiConnections";
import { formatDateTime } from "../../i18n";
import { useCatalog } from "../../i18n/catalog";
import { AGENT_CHAT_TEXT } from "../../i18n/catalogs/agentChat";
import { useLanguageStore } from "../../i18n/store";
import { useUIStore } from "../../store/uiStore";
import AiConnectionForm from "./AiConnectionForm";
import ChatMarkdown from "./ChatMarkdown";
import { AiIcon, AiThinking } from "../common/AiIndicators";
import {
  createSession, deleteSession, getSession, getSettings, listSessions,
  putSettings, sendMessage, stopSession,
  type ChatEvent, type ChatSettings, type DisplayMessage, type Effort, type Part, type SessionMeta,
} from "./agentChatApi";

type ChatMessage = DisplayMessage & { key: string; thinking?: string; error?: string };

let keySerial = 0;
function nextKey(prefix: string): string {
  keySerial += 1;
  return `${prefix}-${Date.now()}-${keySerial}`;
}

function toChatMessages(messages: DisplayMessage[], sessionId: string): ChatMessage[] {
  return messages.map((message, index) => ({ ...message, key: `${sessionId}-${index}` }));
}

function applyEvent(message: ChatMessage, event: ChatEvent): ChatMessage {
  switch (event.type) {
    case "text": {
      const parts = [...message.parts];
      const last = parts[parts.length - 1];
      if (last?.type === "text") parts[parts.length - 1] = { type: "text", text: last.text + event.delta };
      else parts.push({ type: "text", text: event.delta });
      return { ...message, parts };
    }
    case "thinking":
      return { ...message, thinking: (message.thinking ?? "") + event.delta };
    case "tool_start": {
      const part: Part = {
        type: "tool", id: event.id, name: event.name, input_summary: event.input_summary, status: "running",
      };
      return { ...message, parts: [...message.parts, part] };
    }
    case "tool_end":
      return {
        ...message,
        parts: message.parts.map((part) => part.type === "tool" && part.id === event.id
          ? { ...part, status: event.status, duration_ms: event.duration_ms, error_code: event.error_code }
          : part),
      };
    case "notice":
      return { ...message, parts: [...message.parts, { type: "notice", code: event.code }] };
    case "done":
      return message;
    case "error":
      return { ...message, error: event.code };
  }
}

const button = {
  display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 4,
  cursor: "pointer", border: "1px solid var(--border-2)", background: "transparent",
  color: "var(--text-2)", fontSize: 10, padding: "4px 7px",
} as const;

export default function AgentChat() {
  const language = useLanguageStore((state) => state.language);
  const tx = useCatalog(AGENT_CHAT_TEXT, "agentChat");
  const [connections, setConnections] = useState<Connection[]>([]);
  const [presets, setPresets] = useState<Preset[]>([]);
  const [settings, setSettings] = useState<ChatSettings | null>(null);
  const [sessions, setSessions] = useState<SessionMeta[]>([]);
  const [session, setSession] = useState<SessionMeta | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [sendStartedAt, setSendStartedAt] = useState<number | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [emptyForm, setEmptyForm] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [sessionsOpen, setSessionsOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [editingModel, setEditingModel] = useState(false);
  const [modelDraft, setModelDraft] = useState("");
  const [switchHint, setSwitchHint] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stickRef = useRef(true);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  // 「问 AI」：其他面板（新闻、警铃、AI 简报）请求预填的问题。只预填不自动发送——
  // 发送会消耗用户自己的模型额度，由用户确认后再按发送。
  const pendingPrompt = useUIStore((state) => state.agentPrompt);
  useEffect(() => {
    if (!pendingPrompt) return;
    setInput(pendingPrompt);
    useUIStore.setState({ agentPrompt: null });
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }, [pendingPrompt]);

  const connectionId = settings?.connection_id
    ?? connections.find((connection) => connection.is_default)?.id
    ?? connections[0]?.id
    ?? null;
  const currentConnection = connections.find((connection) => connection.id === connectionId) ?? null;
  const model = settings?.model || currentConnection?.model || "";
  const isAnthropic = currentConnection?.protocol === "anthropic";

  const refreshSessions = async () => {
    try {
      setSessions(await listSessions());
    } catch {
      setSessions((current) => current);
    }
  };

  useEffect(() => {
    let disposed = false;
    const init = async () => {
      const [connectionResult, settingsResult, sessionsResult] = await Promise.allSettled([
        listConnections(), getSettings(), listSessions(),
      ]);
      if (disposed) return;
      const connectionData = connectionResult.status === "fulfilled" ? connectionResult.value : null;
      const settingsData = settingsResult.status === "fulfilled" ? settingsResult.value : null;
      const sessionData = sessionsResult.status === "fulfilled" ? sessionsResult.value : [];
      const found = connectionData?.connections ?? [];
      setConnections(found);
      setPresets(connectionData?.presets ?? []);
      if (settingsData) {
        setSettings(settingsData);
        setModelDraft(settingsData.model ?? "");
      }
      setSessions(sessionData);
      if (found.length > 0 && sessionData.length > 0) {
        const first = sessionData[0];
        setSession(first);
        try {
          const detail = await getSession(first.id);
          if (!disposed) setMessages(toChatMessages(detail.messages ?? [], first.id));
        } catch {
          if (!disposed) setLoadError("sessionFailed");
        }
      } else if (found.length > 0) {
        const chosenId = settingsData?.connection_id && found.some((item) => item.id === settingsData.connection_id)
          ? settingsData.connection_id
          : connectionData?.default_id && found.some((item) => item.id === connectionData.default_id)
            ? connectionData.default_id
            : found[0].id;
        const chosenModel = settingsData?.model || found.find((item) => item.id === chosenId)?.model || "";
        try {
          const created = await createSession({ connection_id: chosenId, model: chosenModel });
          if (!disposed) {
            setSession(created);
            setMessages([]);
            setSessions((current) => [created, ...current.filter((item) => item.id !== created.id)]);
          }
        } catch {
          if (!disposed) setLoadError("sessionFailed");
        }
      }
      setLoading(false);
    };
    void init();
    return () => {
      disposed = true;
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const element = scrollRef.current;
    if (element && stickRef.current) element.scrollTop = element.scrollHeight;
  }, [messages]);

  const noticeText = (code: string): string => {
    switch (code) {
      case "max_tokens": return tx("noticeMaxTokens");
      case "refusal": return tx("noticeRefusal");
      case "fallback_used": return tx("noticeFallbackUsed");
      case "tool_round_limit": return tx("noticeToolRoundLimit");
      case "stopped": return tx("noticeStopped");
      default: return tx("noticeUnknown", { code });
    }
  };

  const errorText = (code: string): string => {
    if (code.startsWith("http_")) return tx("errorHttp", { status: code.slice(5) });
    switch (code) {
      case "no_connection": return tx("errorNoConnection");
      case "auth_failed": return tx("errorAuthFailed");
      case "rate_limited": return tx("errorRateLimited");
      case "upstream_error": return tx("errorUpstream");
      case "network": return tx("errorNetwork");
      case "timeout": return tx("errorTimeout");
      case "bad_request": return tx("errorBadRequest");
      case "model_not_found": return tx("errorModelNotFound");
      case "no_tools": return tx("errorNoTools");
      case "busy": return tx("errorBusy");
      case "internal": return tx("errorInternal");
      default: return tx("errorUnknown", { code });
    }
  };

  const loadErrorText = (code: string | null): string | null => {
    if (code === "loadFailed") return tx("loadFailed");
    if (code === "sessionFailed") return tx("sessionFailed");
    if (code === "stopFailed") return tx("stopFailed");
    return null;
  };

  const manageKeys = () => {
    useUIStore.setState({ sidebarTab: "keys", keysAnchor: "ai-connections" });
  };

  // announce：只有切换连接/模型触发的新建才提示「已新建会话」；首次进入与手动新建不提示
  const beginSession = async (id: string | null, modelName: string, announce = false) => {
    setSwitchHint(announce);
    setMessages([]);
    setLoadError(null);
    try {
      const created = await createSession({ connection_id: id, model: modelName });
      setSession(created);
      setSessions((current) => [created, ...current.filter((item) => item.id !== created.id)]);
    } catch {
      setLoadError("sessionFailed");
    }
  };

  const chooseConnection = async (id: string) => {
    const connection = connections.find((item) => item.id === id);
    if (!connection) return;
    setEditingModel(false);
    const next = await putSettings({ connection_id: id, model: connection.model }).catch(() => null);
    setSettings(next ?? (settings ? { ...settings, connection_id: id, model: connection.model } : settings));
    setModelDraft(connection.model);
    await beginSession(id, connection.model, true);
  };

  const saveModel = async () => {
    const value = modelDraft.trim();
    if (!value) return;
    const next = await putSettings({ model: value }).catch(() => null);
    setSettings(next ?? (settings ? { ...settings, model: value } : settings));
    setEditingModel(false);
    await beginSession(connectionId, value, true);
  };

  const changeEffort = async (effort: Effort) => {
    const next = await putSettings({ effort }).catch(() => null);
    setSettings(next ?? (settings ? { ...settings, effort } : settings));
  };

  const toggleGroup = async (id: string) => {
    if (!settings) return;
    const groups = settings.groups.includes(id)
      ? settings.groups.filter((item) => item !== id)
      : [...settings.groups, id];
    const next = await putSettings({ groups }).catch(() => null);
    setSettings(next ?? { ...settings, groups });
  };

  const openSession = async (item: SessionMeta) => {
    setSessionsOpen(false);
    setPendingDelete(null);
    setSession(item);
    setMessages([]);
    try {
      const detail = await getSession(item.id);
      setMessages(toChatMessages(detail.messages ?? [], item.id));
    } catch {
      setLoadError("sessionFailed");
    }
  };

  const removeSession = async (id: string) => {
    setPendingDelete(null);
    try {
      await deleteSession(id);
      setSessions((current) => current.filter((item) => item.id !== id));
      if (session?.id === id) {
        setSession(null);
        setMessages([]);
      }
    } catch {
      setLoadError("sessionFailed");
    }
  };

  const send = async () => {
    const text = input.trim();
    if (!text || sending || !session) return;
    const userMessage: ChatMessage = {
      key: nextKey("user"), role: "user", parts: [{ type: "text", text }], created_at: Date.now() / 1000,
    };
    const assistantKey = nextKey("assistant");
    const assistantMessage: ChatMessage = {
      key: assistantKey, role: "assistant", parts: [], created_at: Date.now() / 1000,
    };
    setMessages((current) => [...current, userMessage, assistantMessage]);
    setInput("");
    setSwitchHint(false);
    setSending(true);
    setSendStartedAt(Date.now());
    setLoadError(null);
    stickRef.current = true;
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      await sendMessage(session.id, text, language, (event) => {
        setMessages((current) => current.map((message) => message.key === assistantKey ? applyEvent(message, event) : message));
      }, controller.signal);
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setSending(false);
      void refreshSessions();
    }
  };

  const stop = async () => {
    abortRef.current?.abort();
    if (session) {
      try {
        await stopSession(session.id);
      } catch {
        setLoadError("stopFailed");
      }
    }
    setSending(false);
  };

  const onConnectionSaved = async () => {
    setEmptyForm(false);
    const data = await listConnections().catch(() => null);
    const found = data?.connections ?? [];
    setConnections(found);
    setPresets(data?.presets ?? []);
    if (found.length > 0) {
      const id = data?.default_id && found.some((item) => item.id === data.default_id)
        ? data.default_id
        : found[0].id;
      await beginSession(id, found.find((item) => item.id === id)?.model ?? "");
    }
  };

  const onScroll = () => {
    const element = scrollRef.current;
    if (!element) return;
    stickRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 24;
  };

  const statusText = (status: "running" | "ok" | "error") =>
    status === "running" ? tx("running") : status === "ok" ? tx("success") : tx("failed");

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 10.5, color: "var(--text-2)", minWidth: 0,
      flex: 1, minHeight: 0 }}>
      <div style={{ fontSize: 9, color: "var(--text-3)", lineHeight: 1.55 }}>{tx("privacyHint")}</div>
      {loadError && <div style={{ fontSize: 9.5, color: "var(--red)", lineHeight: 1.5 }}>{loadErrorText(loadError)}</div>}
      {loading ? <div style={{ fontSize: 10, color: "var(--text-3)" }}>{tx("loading")}</div> : null}
      {!loading && connections.length === 0 ? (
        <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "10px 10px" }}>
          <div style={{ fontSize: 11.5, color: "var(--text-1)", fontWeight: 700 }}>{tx("guideTitle")}</div>
          <div style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.65, marginTop: 6 }}>{tx("guideBody")}</div>
          <div style={{ display: "flex", gap: 6, marginTop: 9 }}>
            <button type="button" style={{ ...button, borderColor: "var(--accent)", color: "var(--accent-hi)" }} onClick={() => setEmptyForm(true)}><Plus size={11} />{tx("quickAdd")}</button>
            <button type="button" style={button} onClick={manageKeys}>{tx("manageKeys")}</button>
          </div>
          {emptyForm && <div style={{ marginTop: 9, paddingTop: 9, borderTop: "1px solid var(--border-2)" }}>
            <AiConnectionForm compact presets={presets} onSaved={() => void onConnectionSaved()} onCancel={() => setEmptyForm(false)} />
          </div>}
        </div>
      ) : !loading ? (
        <>
          <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "7px 8px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <select aria-label={tx("connection")} value={connectionId ?? ""} onChange={(event) => void chooseConnection(event.target.value)} style={{ ...button, maxWidth: 130, overflow: "hidden" }}>
                {connections.map((connection) => <option key={connection.id} value={connection.id}>{connection.name}</option>)}
              </select>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: 9.5, color: "var(--text-3)" }}>
                {currentConnection ? (isAnthropic ? tx("protocolAnthropic") : tx("protocolOpenai")) : tx("connectionNone")}
              </span>
              {editingModel ? (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <input aria-label={tx("model")} value={modelDraft} onChange={(event) => setModelDraft(event.target.value)} onKeyDown={(event) => {
                    if (event.key === "Enter") { event.preventDefault(); void saveModel(); }
                    if (event.key === "Escape") setEditingModel(false);
                  }} style={{ width: 130, boxSizing: "border-box", padding: "3px 5px", fontFamily: "var(--font-mono)", fontSize: 10, background: "var(--bg-1)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none" }} />
                  <button type="button" style={button} onClick={() => void saveModel()}>{tx("saveModel")}</button>
                  <button type="button" style={button} onClick={() => setEditingModel(false)}>{tx("cancelEdit")}</button>
                </span>
              ) : (
                <button type="button" style={{ ...button, fontFamily: "var(--font-mono)", maxWidth: 170, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={tx("editModel")} onClick={() => { setModelDraft(model); setEditingModel(true); }}>{model || tx("modelPlaceholder")}</button>
              )}
              {isAnthropic && (
                <select aria-label={tx("effort")} value={settings?.effort ?? "medium"} onChange={(event) => void changeEffort(event.target.value as Effort)} style={button}>
                  <option value="low">{tx("effortLow")}</option>
                  <option value="medium">{tx("effortMedium")}</option>
                  <option value="high">{tx("effortHigh")}</option>
                </select>
              )}
              <button type="button" style={button} aria-expanded={toolsOpen} onClick={() => setToolsOpen((open) => !open)}>{tx("toolPermissions")}<ChevronDown size={11} /></button>
            </div>
            {switchHint && <div style={{ fontSize: 9, color: "var(--accent-hi)", marginTop: 5 }}>{tx("newSessionHint")}</div>}
            {toolsOpen && <div style={{ borderTop: "1px solid var(--border-2)", marginTop: 6, paddingTop: 6 }}>
              {(settings?.available_groups ?? []).map((group) => (
                <label key={group.id} style={{ display: "flex", alignItems: "flex-start", gap: 5, padding: "3px 0", cursor: "pointer" }}>
                  <input type="checkbox" checked={settings?.groups.includes(group.id) ?? false} onChange={() => void toggleGroup(group.id)} style={{ margin: "2px 0 0" }} />
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: 10, color: "var(--text-2)" }}>{group.name_zh}</span>
                    <span style={{ display: "block", fontSize: 9, color: "var(--text-3)", lineHeight: 1.45 }}>{group.description}</span>
                    {(group.id === "simulation" || group.id === "recon") && <span style={{ display: "block", fontSize: 9, color: "var(--accent-hi)" }}>{tx("heavyGroupHint")}</span>}
                  </span>
                </label>
              ))}
            </div>}
          </div>

          <div style={{ border: "1px solid var(--border-2)", padding: "5px 7px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <button type="button" style={{ ...button, border: "none", padding: 0 }} onClick={() => setSessionsOpen((open) => !open)} aria-label={tx("sessionsToggle")}>{tx("sessions")}<ChevronDown size={11} /></button>
              <button type="button" style={{ ...button, padding: "2px 6px" }} onClick={() => void beginSession(connectionId, model)}><Plus size={11} />{tx("newSession")}</button>
            </div>
            {sessionsOpen && <div style={{ borderTop: "1px solid var(--border-2)", marginTop: 5, paddingTop: 4 }}>
              {sessions.length === 0 ? <div style={{ fontSize: 9.5, color: "var(--text-3)" }}>{tx("noSessions")}</div> : sessions.map((item) => (
                <div key={item.id} style={{ display: "flex", alignItems: "center", gap: 4, padding: "3px 0", borderBottom: "1px solid var(--border-2)" }}>
                  <button type="button" aria-label={tx("sessionAria")} onClick={() => void openSession(item)} style={{ ...button, flex: 1, justifyContent: "space-between", border: "none", padding: "2px 0", minWidth: 0 }}>
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.title}</span>
                    <span style={{ fontFamily: "var(--font-mono)", fontSize: 8.5, color: "var(--text-3)", flexShrink: 0 }}>{formatDateTime(item.updated_at * 1000, language)}</span>
                  </button>
                  {pendingDelete === item.id ? (
                    <span style={{ display: "inline-flex", gap: 3 }}>
                      <button type="button" style={{ ...button, padding: "2px 4px", color: "var(--red)", borderColor: "var(--red)" }} onClick={() => void removeSession(item.id)}>{tx("confirmDelete")}</button>
                      <button type="button" style={{ ...button, padding: "2px 4px" }} onClick={() => setPendingDelete(null)}>{tx("cancelDelete")}</button>
                    </span>
                  ) : (
                    <button type="button" style={{ ...button, border: "none", padding: "2px 3px", color: "var(--text-3)" }} onClick={() => setPendingDelete(item.id)} aria-label={tx("delete")}><Trash2 size={11} /></button>
                  )}
                </div>
              ))}
            </div>}
          </div>

          <div ref={scrollRef} onScroll={onScroll} style={{ flex: 1, minHeight: 80, overflowY: "auto", overflowX: "hidden", padding: "6px 8px 6px 2px" }}>
            {messages.length === 0 ? <div style={{ fontSize: 10, color: "var(--text-3)", padding: "8px 0" }}>{tx("emptyMessages")}</div> : messages.map((message, messageIndex) => {
              const isLive = sending && message.role === "assistant" && messageIndex === messages.length - 1 && !message.error;
              const lastPart = message.parts[message.parts.length - 1];
              const waitingLabel = !isLive ? null
                : !lastPart ? tx("aiThinking")
                : lastPart.type === "tool" ? (lastPart.status === "running" ? tx("aiCallingTool") : tx("aiAnalyzing"))
                : null;
              return (
              <div key={message.key} style={{ display: "flex", justifyContent: message.role === "user" ? "flex-end" : "flex-start", alignItems: "flex-start", gap: 6, marginBottom: 10 }}>
                {/* 助手消息左侧固定头像：身份只靠它表达（不再另起一行「AI 助手」文字），生成中由它承担动画 */}
                {message.role === "assistant" && (
                  <div role="img" aria-label={tx("aiLabel")} style={{ width: 22, height: 22, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center",
                    border: "1px solid var(--border-2)", background: "var(--bg-1)", borderRadius: 6, marginTop: 1 }}>
                    <AiIcon size={14} busy={isLive} />
                  </div>
                )}
                <div className={isLive ? "ggip-ai-live" : undefined} style={{ maxWidth: message.role === "user" ? "88%" : "calc(100% - 28px)", minWidth: 0, flex: message.role === "user" ? undefined : 1,
                  border: "1px solid var(--border-2)", borderRadius: 6, background: message.role === "user" ? "var(--bg-2)" : "var(--bg-1)", padding: "6px 9px" }}>
                  {message.role === "assistant" && message.thinking ? (
                    <details style={{ marginBottom: 5, fontSize: 9.5, color: "var(--text-3)" }}>
                      <summary style={{ cursor: "pointer" }}>{tx("thinking")}</summary>
                      <pre style={{ margin: "4px 0 0", padding: 5, whiteSpace: "pre-wrap", fontFamily: "var(--font-mono)", fontSize: 9.5, background: "var(--bg-1)", border: "1px solid var(--border-2)" }}>{message.thinking}</pre>
                    </details>
                  ) : null}
                  {message.parts.map((part, index) => {
                    if (part.type === "text") return <ChatMarkdown key={index} text={part.text} />;
                    if (part.type === "notice") return <div key={index} style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.5, marginTop: 4 }}>{noticeText(part.code)}</div>;
                    const color = part.status === "error" ? "var(--red)" : part.status === "ok" ? "var(--live)" : "var(--accent-hi)";
                    return (
                      <details key={index} style={{ marginTop: 4, border: "1px solid var(--border-2)", background: "var(--bg-1)", padding: "4px 6px" }}>
                        <summary style={{ cursor: "pointer", fontSize: 10, fontFamily: "var(--font-mono)", color: "var(--text-1)" }}>
                          <span style={{ color, marginRight: 4, display: "inline-flex", verticalAlign: "-1px" }}>{part.status === "running" ? <AiIcon size={10} busy /> : part.status === "ok" ? "✓" : "✕"}</span>
                          {part.name}<span style={{ marginLeft: 6, fontFamily: "inherit", color, fontSize: 9 }}>{statusText(part.status)}</span>
                        </summary>
                        <div style={{ marginTop: 4, fontFamily: "var(--font-mono)", fontSize: 9, color: "var(--text-3)", overflowWrap: "anywhere" }}>{part.input_summary}</div>
                        {part.duration_ms !== undefined && <div style={{ marginTop: 3, fontSize: 9, color: "var(--text-3)" }}>{tx("duration", { ms: part.duration_ms })}</div>}
                        {part.error_code && <div style={{ marginTop: 3, fontSize: 9, color: "var(--red)" }}>{tx("errorCode", { code: part.error_code })}</div>}
                      </details>
                    );
                  })}
                  {waitingLabel && <div style={{ marginTop: message.parts.length ? 6 : 0 }}><AiThinking label={waitingLabel} startedAt={sendStartedAt} icon={false} /></div>}
                  {message.error && <div style={{ marginTop: 5, color: "var(--red)", fontSize: 10, lineHeight: 1.5 }}>
                    <span>{errorText(message.error)}</span>
                    {message.error === "auth_failed" && <button type="button" style={{ ...button, marginLeft: 6, color: "var(--red)", borderColor: "var(--red)", padding: "1px 5px" }} onClick={manageKeys}>{tx("manageKeys")}</button>}
                  </div>}
                </div>
              </div>
              );
            })}
          </div>

          <div style={{ borderTop: "1px solid var(--border-2)", paddingTop: 7 }}>
            <textarea ref={inputRef} value={input} aria-label={tx("inputPlaceholder")} placeholder={tx("inputPlaceholder")} rows={3} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void send();
              }
            }} style={{ width: "100%", boxSizing: "border-box", resize: "vertical", padding: "6px 7px", fontFamily: "var(--font-mono)", fontSize: 10.5, lineHeight: 1.5, color: "var(--text-1)", background: "var(--bg-1)", border: "1px solid var(--border-2)", outline: "none" }} />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 6, marginTop: 5 }}>
              {sending && <button type="button" style={{ ...button, color: "var(--red)", borderColor: "var(--red)" }} onClick={() => void stop()}>{tx("stop")}</button>}
              <button type="button" style={{ ...button, borderColor: "var(--accent)", color: "var(--accent-hi)" }} disabled={!input.trim() || sending} onClick={() => void send()}><Send size={11} />{tx("send")}</button>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
