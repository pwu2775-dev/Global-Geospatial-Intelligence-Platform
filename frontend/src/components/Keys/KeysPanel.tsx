/**
 * "密钥"面板：集中列出所有需要密钥的信源，显示填写情况/是否正常工作，
 * 支持用户手动填写/更改密钥，且支持同一信源配置多个密钥——额度耗尽时
 * 后端会在下一次请求里自动轮询切换到下一个（见 backend/app/services/key_store.py）。
 *
 * 出于安全考虑，已保存的密钥只回传脱敏预览（如 abc••••xyz），不会把明文
 * 回显到输入框——"更改"等同于"重新整份填写"，与大多数密钥管理界面一致。
 */

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, ChevronDown, ChevronRight, ExternalLink, Eye, EyeOff, Plus, RefreshCw, Trash2, XCircle } from "lucide-react";
import apiClient from "../../api/client";
import { getMaptilerFrontendKeySettings, maptilerKeyCount, resetMaptilerFrontendKeys, saveMaptilerFrontendKeys } from "../../utils/maptilerKeys";
import { useI18n } from "../../i18n";
import { textOf, useCatalog } from "../../i18n/catalog";
import { KEYS_UI } from "../../i18n/catalogs/keysPanel";
import { KEY_SOURCE_TEXT } from "../../i18n/catalogs/keySources";
import { useUIStore } from "../../store/uiStore";
import { isDemo } from "../../demo";
import { DemoGate } from "../../demo/DemoUi";
import AiConnectionsSection from "./AiConnectionsSection";

type Catalog = (id: string, values?: Record<string, string | number>) => string;

const wrapText: React.CSSProperties = { whiteSpace: "normal", lineHeight: 1.35, height: "auto", overflowWrap: "anywhere" };

type KeyField = { name: string; label: string };
type KeyHealth = { ok: boolean; detail: string; checked_at: number } | null;
type KeyEntry = { index: number; masked: Record<string, string>; active: boolean; health: KeyHealth };
type SourceStatus = {
  id: string; name_zh: string; docs_url: string; note: string;
  fields: KeyField[]; origin: "user" | "env" | "none"; configured: boolean;
  can_rotate: boolean; keys: KeyEntry[];
};

function originBadge(s: SourceStatus, t: Catalog) {
  if (s.origin === "user") return { text: t("originUser", { n: s.keys.length }), color: "var(--live)" };
  if (s.origin === "env") return { text: t("originEnv"), color: "var(--accent-hi)" };
  return { text: t("originNone"), color: "var(--text-3)" };
}

function timeAgo(ts: number, t: Catalog): string {
  const s = Math.max(0, Math.round(Date.now() / 1000 - ts));
  if (s < 60) return t("secAgo", { n: s });
  if (s < 3600) return t("minAgo", { n: Math.round(s / 60) });
  return t("hourAgo", { n: Math.round(s / 3600) });
}

function HealthBadge({ h }: { h: KeyHealth }) {
  const t = useCatalog(KEYS_UI, "keysPanel");
  if (!h) return <span style={{ fontSize: 9, color: "var(--text-3)" }}>{t("notTested")}</span>;
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 3, fontSize: 9,
      color: h.ok ? "var(--live)" : "var(--red, #d05030)",
    }} title={h.detail}>
      {h.ok ? <CheckCircle2 size={11} strokeWidth={2} /> : <XCircle size={11} strokeWidth={2} />}
      {h.detail.length > 18 ? `${h.detail.slice(0, 18)}…` : h.detail}
      <span style={{ color: "var(--text-3)" }}>· {timeAgo(h.checked_at, t)}</span>
    </span>
  );
}

function FrontendMaptilerKeySettings({ onChanged }: { onChanged: () => void }) {
  const t = useCatalog(KEYS_UI, "keysPanel");
  const current = getMaptilerFrontendKeySettings();
  const [editing, setEditing] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<"" | "save" | "reset">("");

  const beginEdit = () => {
    setDraft(current.keys.join(", "));
    setError("");
    setEditing(true);
  };

  const save = () => {
    try {
      saveMaptilerFrontendKeys(draft);
      setEditing(false);
      setRevealed(false);
      setError("");
      onChanged();
    } catch {
      setError("save");
    }
  };

  const reset = () => {
    try {
      resetMaptilerFrontendKeys();
      setEditing(false);
      setRevealed(false);
      setError("");
      onChanged();
    } catch {
      setError("reset");
    }
  };

  return (
    <div style={{ margin: "7px 0 9px", padding: "7px 8px", border: "1px solid var(--border-2)", background: "var(--bg-1, #0c0c0c)" }}>
      <div style={{ fontSize: 9.5, color: "var(--text-2)", marginBottom: 5, overflowWrap: "anywhere", lineHeight: 1.45 }}>
        {t("frontendLine", { source: current.source === "browser" ? t("sourceBrowser") : t("sourceBuild"), n: current.keys.length })}
      </div>
      {!editing ? (
        <>
          {revealed && current.keys.length > 0 && (
            <div style={{ margin: "5px 0 7px", display: "grid", gap: 4 }}>
              {current.keys.map((key, index) => (
                <div key={index} style={{ fontSize: 9, fontFamily: "var(--font-mono)", color: "var(--text-2)", overflowWrap: "anywhere" }}>
                  {index + 1}. {key}
                </div>
              ))}
            </div>
          )}
          <div style={{ display: "flex", gap: 5 }}>
            {current.keys.length > 0 && <button type="button" onClick={() => setRevealed((value) => !value)}
              style={{ display: "flex", alignItems: "center", gap: 4, padding: "4px 7px", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)", cursor: "pointer", fontSize: 9.5 }}>
              {revealed ? <EyeOff size={11} /> : <Eye size={11} />}{revealed ? t("hide") : t("showKeys")}
            </button>}
            <button type="button" onClick={beginEdit}
              style={{ flex: 1, padding: "4px 7px", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)", cursor: "pointer", fontSize: 9.5 }}>
              {current.keys.length ? t("editFrontend") : t("setFrontend")}
            </button>
            {current.overridden && <button type="button" onClick={reset}
              style={{ padding: "4px 7px", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-3)", cursor: "pointer", fontSize: 9.5 }}>
              {t("restoreEnv")}
            </button>}
          </div>
        </>
      ) : (
        <>
          <div style={{ display: "flex", gap: 5 }}>
            <input aria-label={t("ariaList")} type={revealed ? "text" : "password"} value={draft}
              onChange={(event) => setDraft(event.target.value)} placeholder={t("placeholder")}
              autoComplete="off" spellCheck={false}
              style={{ flex: 1, minWidth: 0, boxSizing: "border-box", padding: "5px 7px", fontSize: 10, background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)" }} />
            <button type="button" onClick={() => setRevealed((value) => !value)} aria-label={revealed ? t("ariaHideInput") : t("ariaShowInput")}
              style={{ display: "flex", alignItems: "center", padding: "0 6px", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)", cursor: "pointer" }}>
              {revealed ? <EyeOff size={12} /> : <Eye size={12} />}
            </button>
          </div>
          <div style={{ fontSize: 8.5, color: "var(--text-3)", lineHeight: 1.5, marginTop: 4 }}>
            {t("browserHint")}
          </div>
          {error && <div role="alert" style={{ color: "var(--red, #d05030)", fontSize: 9, marginTop: 4, overflowWrap: "anywhere", lineHeight: 1.45 }}>{error === "save" ? t("errSave") : t("errReset")}</div>}
          <div style={{ display: "flex", gap: 5, marginTop: 6 }}>
            <button type="button" onClick={save} style={{ flex: 1, minWidth: 0, padding: "5px 7px", border: "1px solid var(--accent)", background: "var(--accent-dim)", color: "var(--accent-hi)", cursor: "pointer", fontSize: 9.5, ...wrapText }}>{t("saveReload")}</button>
            <button type="button" onClick={() => { setEditing(false); setError(""); }} style={{ padding: "5px 8px", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)", cursor: "pointer", fontSize: 9.5, ...wrapText }}>{t("cancel")}</button>
          </div>
        </>
      )}
    </div>
  );
}

function SourceCard({ s, onChanged }: { s: SourceStatus; onChanged: () => void }) {
  const { language } = useI18n();
  const t = useCatalog(KEYS_UI, "keysPanel");
  const sourceText = (id: string, original: string) =>
    language === "zh-CN" ? original : textOf(language, KEY_SOURCE_TEXT[id], "keySource", id, original);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState<number | "active" | null>(null);
  const [testMsg, setTestMsg] = useState<Record<number, { ok: boolean; detail: string; requestFailed?: boolean }>>({});
  const badge = originBadge(s, t);
  const frontendMaptilerKeys = s.id === "maptiler" ? maptilerKeyCount() : 0;

  const startEdit = () => {
    const initial = s.keys.length && s.origin === "user"
      ? s.keys.map(() => Object.fromEntries(s.fields.map((f) => [f.name, ""])))
      : [Object.fromEntries(s.fields.map((f) => [f.name, ""]))];
    setRows(initial);
    setEditing(true);
    setOpen(true);
  };

  const addRow = () => setRows((r) => [...r, Object.fromEntries(s.fields.map((f) => [f.name, ""]))]);
  const removeRow = (i: number) => setRows((r) => r.filter((_, idx) => idx !== i));
  const setField = (i: number, field: string, value: string) =>
    setRows((r) => r.map((row, idx) => (idx === i ? { ...row, [field]: value } : row)));

  const save = async () => {
    const cleaned = rows.filter((row) => Object.values(row).some((v) => v.trim()));
    setSaving(true);
    try {
      await apiClient.put(`/keys/${s.id}`, { keys: cleaned });
      setEditing(false);
      onChanged();
    } catch {
      // 面板级错误已由 apiClient 拦截器统一处理/上报，这里静默即可
    } finally {
      setSaving(false);
    }
  };

  const clear = async () => {
    setSaving(true);
    try {
      await apiClient.delete(`/keys/${s.id}`);
      setEditing(false);
      onChanged();
    } finally {
      setSaving(false);
    }
  };

  const rotate = async () => {
    setSaving(true);
    try {
      await apiClient.post(`/keys/${s.id}/rotate`);
      onChanged();
    } finally {
      setSaving(false);
    }
  };

  const test = async (index: number | null) => {
    setTesting(index === null ? "active" : index);
    try {
      const { data } = await apiClient.post(`/keys/${s.id}/test`, null, {
        params: index === null ? {} : { index },
      });
      setTestMsg((m) => ({ ...m, [index ?? -1]: { ok: !!data.ok, detail: `${data.detail ?? ""}` } }));
      onChanged();
    } catch {
      setTestMsg((m) => ({ ...m, [index ?? -1]: { ok: false, detail: "", requestFailed: true } }));
    } finally {
      setTesting(null);
    }
  };

  return (
    <div style={{ border: "1px solid var(--border-2)", marginBottom: 6, background: "var(--bg-2)" }}>
      <div
        onClick={() => setOpen((o) => !o)}
        style={{
          display: "flex", alignItems: "center", gap: 6, padding: "8px 10px", cursor: "pointer",
        }}
      >
        {open ? <ChevronDown size={13} strokeWidth={2} /> : <ChevronRight size={13} strokeWidth={2} />}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 12, color: "var(--text-1)", fontWeight: 600, overflowWrap: "anywhere" }}>{sourceText(s.id, s.name_zh)}</div>
          {s.id === "maptiler" ? (
            <div style={{ fontSize: 9, lineHeight: 1.5, marginTop: 2 }}>
              <div style={{ color: frontendMaptilerKeys ? "var(--live)" : "var(--text-3)", overflowWrap: "anywhere" }}>
                {t("basemapKeys", { state: frontendMaptilerKeys ? t("basemapOn", { n: frontendMaptilerKeys }) : t("basemapOff") })}
              </div>
              <div style={{ color: s.configured ? badge.color : "var(--text-3)", overflowWrap: "anywhere" }}>
                {t("backendKeys", { state: s.configured ? badge.text : t("backendOff") })}
              </div>
            </div>
          ) : (
            <div style={{ fontSize: 9.5, color: badge.color, marginTop: 1 }}>{badge.text}</div>
          )}
        </div>
        <a href={s.docs_url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}
           title={t("applyDocs")} style={{ color: "var(--text-3)", display: "flex" }}>
          <ExternalLink size={12} strokeWidth={1.8} />
        </a>
      </div>

      {open && (
        <div style={{ padding: "0 10px 10px", borderTop: "1px solid var(--border-2)" }}>
          {s.note && (
            <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.6, margin: "8px 0", overflowWrap: "anywhere" }}>{sourceText(`${s.id}.note`, s.note)}</div>
          )}
          {s.id === "maptiler" && <FrontendMaptilerKeySettings onChanged={onChanged} />}

          {!editing && s.keys.length > 0 && (
            <div style={{ marginTop: 8 }}>
              {s.keys.map((k) => (
                <div key={k.index} style={{
                  display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8,
                  padding: "5px 0", borderBottom: "1px solid var(--border-2)", fontSize: 10.5,
                }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, flex: 1 }}>
                    {s.can_rotate && (
                      <span style={{
                        width: 6, height: 6, borderRadius: "50%", flexShrink: 0,
                        background: k.active ? "var(--live)" : "var(--border-strong, var(--border))",
                      }} title={k.active ? t("active") : t("standby")} />
                    )}
                    <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-2)", minWidth: 0, overflowWrap: "anywhere" }}>
                      {Object.values(k.masked).filter(Boolean).join(" / ") || t("emptyKey")}
                    </span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                    <HealthBadge h={testMsg[k.index] ? {
                      ok: testMsg[k.index].ok,
                      detail: testMsg[k.index].requestFailed ? t("testFailRequest") : t(testMsg[k.index].ok ? "testOk" : "testFail", { detail: testMsg[k.index].detail }),
                      checked_at: Date.now() / 1000,
                    } : k.health} />
                    <button onClick={() => test(k.index)} disabled={testing !== null}
                      style={{ fontSize: 9, padding: "2px 6px", cursor: "pointer", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)", ...wrapText }}>
                      {testing === k.index ? t("testing") : t("test")}
                    </button>
                  </div>
                </div>
              ))}
              <div style={{ display: "flex", gap: 4, marginTop: 8 }}>
                <button onClick={startEdit} style={{ flex: 1, minWidth: 0, fontSize: 10, padding: "5px 0", cursor: "pointer", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)", ...wrapText }}>
                  {t("changeKeys")}
                </button>
                {s.can_rotate && (
                  <button onClick={rotate} disabled={saving} title={t("rotateTitle")}
                    style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10, padding: "5px 8px", cursor: "pointer", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)", ...wrapText }}>
                    <RefreshCw size={11} strokeWidth={1.8} />{t("rotate")}
                  </button>
                )}
                {s.origin === "user" && (
                  <button onClick={clear} disabled={saving} title={t("clearTitle")}
                    style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10, padding: "5px 8px", cursor: "pointer", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-3)", ...wrapText }}>
                    <Trash2 size={11} strokeWidth={1.8} />{t("clear")}
                  </button>
                )}
              </div>
            </div>
          )}

          {!editing && s.keys.length === 0 && (
            <button onClick={startEdit} style={{
              width: "100%", marginTop: 8, fontSize: 10.5, padding: "6px 0", cursor: "pointer",
              border: "1px solid var(--accent)", background: "var(--accent-dim)", color: "var(--accent-hi)",
            }}>
              {t("fillKeys")}
            </button>
          )}

          {editing && (
            <div style={{ marginTop: 8 }}>
              {rows.map((row, i) => (
                <div key={i} style={{ display: "flex", gap: 4, alignItems: "center", marginBottom: 5 }}>
                  {s.fields.map((f) => (
                    <input
                      key={f.name}
                      type="text"
                      placeholder={sourceText(KEY_SOURCE_TEXT[`field.${s.id}.${f.name}`] ? `field.${s.id}.${f.name}` : `field.${f.name}`, f.label)}
                      value={row[f.name] ?? ""}
                      onChange={(e) => setField(i, f.name, e.target.value)}
                      style={{
                        flex: 1, minWidth: 0, boxSizing: "border-box", padding: "5px 7px", fontSize: 10.5,
                        background: "var(--bg-1, #0c0c0c)", color: "var(--text-1)",
                        border: "1px solid var(--border-2)", outline: "none",
                      }}
                    />
                  ))}
                  {rows.length > 1 && (
                    <button onClick={() => removeRow(i)} title={t("removeRow")}
                      style={{ flexShrink: 0, padding: "5px 6px", cursor: "pointer", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-3)" }}>
                      <Trash2 size={11} strokeWidth={1.8} />
                    </button>
                  )}
                </div>
              ))}
              <button onClick={addRow} style={{
                display: "flex", alignItems: "center", gap: 4, fontSize: 9.5, padding: "4px 8px", cursor: "pointer",
                border: "1px dashed var(--border-2)", background: "transparent", color: "var(--text-3)", marginBottom: 8,
                maxWidth: "100%", ...wrapText,
              }}>
                <Plus size={11} strokeWidth={1.8} />{t("addKey")}
              </button>
              <div style={{ display: "flex", gap: 4 }}>
                <button onClick={save} disabled={saving} style={{
                  flex: 1, fontSize: 10.5, padding: "6px 0", cursor: "pointer",
                  border: "1px solid var(--accent)", background: "var(--accent-dim)", color: "var(--accent-hi)", fontWeight: 700,
                }}>
                  {saving ? t("saving") : t("save")}
                </button>
                <button onClick={() => setEditing(false)} disabled={saving} style={{
                  fontSize: 10.5, padding: "6px 12px", cursor: "pointer",
                  border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)", ...wrapText,
                }}>
                  {t("cancel")}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function KeysPanel() {
  const t = useCatalog(KEYS_UI, "keysPanel");
  const [sources, setSources] = useState<SourceStatus[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // 锚点定位：智能体面板跳转时滚动到「AI 模型连接」分组并短暂高亮，然后消费掉 keysAnchor
  const keysAnchor = useUIStore((s) => s.keysAnchor);
  const highlightRef = useRef<number | null>(null);
  const [anchorHighlight, setAnchorHighlight] = useState(false);

  useEffect(() => {
    if (keysAnchor !== "ai-connections") return;
    useUIStore.setState({ keysAnchor: null });
    const el = document.getElementById("keys-ai-connections");
    if (!el) return;
    el.scrollIntoView({ block: "start" });
    setAnchorHighlight(true);
    if (highlightRef.current !== null) window.clearTimeout(highlightRef.current);
    highlightRef.current = window.setTimeout(() => setAnchorHighlight(false), 1500);
    return () => {
      if (highlightRef.current !== null) window.clearTimeout(highlightRef.current);
    };
  }, [keysAnchor]);

  const load = async () => {
    setRefreshing(true);
    try {
      const { data } = await apiClient.get("/keys/status");
      setSources(data.sources);
    } finally {
      setRefreshing(false);
    }
  };

  // 演示版不请求 /keys/*；面板里全是密钥编辑/测试，统一换成说明卡片
  useEffect(() => { if (!isDemo) load(); }, []);

  if (isDemo) return <DemoGate feature="keysEdit" />;

  if (!sources) {
    return <div style={{ color: "var(--text-3)", fontSize: 11, padding: "12px 0", overflowWrap: "anywhere" }}>{t("loading")}</div>;
  }

  const configuredCount = sources.filter((s) => s.configured).length;

  return (
    <div>
      <div style={anchorHighlight ? { outline: "1.5px solid var(--accent-hi)", outlineOffset: 2 } : undefined}>
        <AiConnectionsSection />
      </div>
      <div style={{ height: 8 }} />
      <div style={{
        display: "flex", justifyContent: "space-between", alignItems: "center",
        marginBottom: 10, fontSize: 10.5, color: "var(--text-3)",
      }}>
        <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{t("summary", { done: configuredCount, total: sources.length })}</span>
        <button onClick={load} disabled={refreshing} title={t("refresh")}
          style={{ display: "flex", alignItems: "center", gap: 4, cursor: "pointer", border: "none", background: "transparent", color: "var(--text-3)" }}>
          <RefreshCw size={12} strokeWidth={1.8} />
        </button>
      </div>

      {sources.map((s) => <SourceCard key={s.id} s={s} onChanged={load} />)}

      <div style={{ fontSize: 9, lineHeight: 1.7, color: "var(--text-3)", marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--border-2)", overflowWrap: "anywhere" }}>
        {t("footer")}
      </div>
    </div>
  );
}
