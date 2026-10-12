/**
 * "密钥"面板：集中列出所有需要密钥的信源，显示填写情况/是否正常工作，
 * 支持用户手动填写/更改密钥，且支持同一信源配置多个密钥——额度耗尽时
 * 后端会在下一次请求里自动轮询切换到下一个（见 backend/app/services/key_store.py）。
 *
 * 出于安全考虑，已保存的密钥只回传脱敏预览（如 abc••••xyz），不会把明文
 * 回显到输入框——"更改"等同于"重新整份填写"，与大多数密钥管理界面一致。
 */

import { useEffect, useState } from "react";
import { CheckCircle2, ChevronDown, ChevronRight, ExternalLink, Eye, EyeOff, Plus, RefreshCw, Trash2, XCircle } from "lucide-react";
import apiClient from "../../api/client";
import { getMaptilerFrontendKeySettings, maptilerKeyCount, resetMaptilerFrontendKeys, saveMaptilerFrontendKeys } from "../../utils/maptilerKeys";

type KeyField = { name: string; label: string };
type KeyHealth = { ok: boolean; detail: string; checked_at: number } | null;
type KeyEntry = { index: number; masked: Record<string, string>; active: boolean; health: KeyHealth };
type SourceStatus = {
  id: string; name_zh: string; docs_url: string; note: string;
  fields: KeyField[]; origin: "user" | "env" | "none"; configured: boolean;
  can_rotate: boolean; keys: KeyEntry[];
};

function originBadge(s: SourceStatus) {
  if (s.origin === "user") return { text: `已配置 · 用户填写 · ${s.keys.length} 个密钥`, color: "var(--live)" };
  if (s.origin === "env") return { text: "已配置 · 来自 .env", color: "var(--accent-hi)" };
  return { text: "未配置", color: "var(--text-3)" };
}

function timeAgo(ts: number): string {
  const s = Math.max(0, Math.round(Date.now() / 1000 - ts));
  if (s < 60) return `${s}秒前`;
  if (s < 3600) return `${Math.round(s / 60)}分钟前`;
  return `${Math.round(s / 3600)}小时前`;
}

function HealthBadge({ h }: { h: KeyHealth }) {
  if (!h) return <span style={{ fontSize: 9, color: "var(--text-3)" }}>尚未测试</span>;
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 3, fontSize: 9,
      color: h.ok ? "var(--live)" : "var(--red, #d05030)",
    }} title={h.detail}>
      {h.ok ? <CheckCircle2 size={11} strokeWidth={2} /> : <XCircle size={11} strokeWidth={2} />}
      {h.detail.length > 18 ? `${h.detail.slice(0, 18)}…` : h.detail}
      <span style={{ color: "var(--text-3)" }}>· {timeAgo(h.checked_at)}</span>
    </span>
  );
}

function FrontendMaptilerKeySettings({ onChanged }: { onChanged: () => void }) {
  const current = getMaptilerFrontendKeySettings();
  const [editing, setEditing] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");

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
      setError("浏览器未允许本地存储，无法保存底图密钥。");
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
      setError("浏览器未允许本地存储，无法恢复构建配置。");
    }
  };

  return (
    <div style={{ margin: "7px 0 9px", padding: "7px 8px", border: "1px solid var(--border-2)", background: "var(--bg-1, #0c0c0c)" }}>
      <div style={{ fontSize: 9.5, color: "var(--text-2)", marginBottom: 5 }}>
        前端底图密钥 · {current.source === "browser" ? "本浏览器覆盖配置" : "VITE_MAPTILER_API_KEY 构建配置"} · {current.keys.length} 把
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
              {revealed ? <EyeOff size={11} /> : <Eye size={11} />}{revealed ? "隐藏" : "查看密钥"}
            </button>}
            <button type="button" onClick={beginEdit}
              style={{ flex: 1, padding: "4px 7px", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)", cursor: "pointer", fontSize: 9.5 }}>
              {current.keys.length ? "修改前端密钥" : "配置前端密钥"}
            </button>
            {current.overridden && <button type="button" onClick={reset}
              style={{ padding: "4px 7px", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-3)", cursor: "pointer", fontSize: 9.5 }}>
              恢复 .env
            </button>}
          </div>
        </>
      ) : (
        <>
          <div style={{ display: "flex", gap: 5 }}>
            <input aria-label="MapTiler 前端密钥列表" type={revealed ? "text" : "password"} value={draft}
              onChange={(event) => setDraft(event.target.value)} placeholder="密钥1, 密钥2（英文逗号分隔）"
              autoComplete="off" spellCheck={false}
              style={{ flex: 1, minWidth: 0, boxSizing: "border-box", padding: "5px 7px", fontSize: 10, background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)" }} />
            <button type="button" onClick={() => setRevealed((value) => !value)} aria-label={revealed ? "隐藏输入的密钥" : "显示输入的密钥"}
              style={{ display: "flex", alignItems: "center", padding: "0 6px", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)", cursor: "pointer" }}>
              {revealed ? <EyeOff size={12} /> : <Eye size={12} />}
            </button>
          </div>
          <div style={{ fontSize: 8.5, color: "var(--text-3)", lineHeight: 1.5, marginTop: 4 }}>
            保存后仅存于本浏览器，并优先于 VITE_MAPTILER_API_KEY；刷新页面后生效。客户端密钥会用于浏览器地图请求。
          </div>
          {error && <div role="alert" style={{ color: "var(--red, #d05030)", fontSize: 9, marginTop: 4 }}>{error}</div>}
          <div style={{ display: "flex", gap: 5, marginTop: 6 }}>
            <button type="button" onClick={save} style={{ flex: 1, padding: "5px 7px", border: "1px solid var(--accent)", background: "var(--accent-dim)", color: "var(--accent-hi)", cursor: "pointer", fontSize: 9.5 }}>保存并刷新页面生效</button>
            <button type="button" onClick={() => { setEditing(false); setError(""); }} style={{ padding: "5px 8px", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)", cursor: "pointer", fontSize: 9.5 }}>取消</button>
          </div>
        </>
      )}
    </div>
  );
}

function SourceCard({ s, onChanged }: { s: SourceStatus; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState<number | "active" | null>(null);
  const [testMsg, setTestMsg] = useState<Record<number, string>>({});
  const badge = originBadge(s);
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
      setTestMsg((m) => ({ ...m, [index ?? -1]: data.ok ? `正常：${data.detail}` : `失败：${data.detail}` }));
      onChanged();
    } catch {
      setTestMsg((m) => ({ ...m, [index ?? -1]: "测试请求失败" }));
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
          <div style={{ fontSize: 12, color: "var(--text-1)", fontWeight: 600 }}>{s.name_zh}</div>
          {s.id === "maptiler" ? (
            <div style={{ fontSize: 9, lineHeight: 1.5, marginTop: 2 }}>
              <div style={{ color: frontendMaptilerKeys ? "var(--live)" : "var(--text-3)" }}>
                底图密钥：{frontendMaptilerKeys ? `已配置 · ${frontendMaptilerKeys} 把轮询` : "未配置"}
              </div>
              <div style={{ color: s.configured ? badge.color : "var(--text-3)" }}>
                后端密钥（等高线/探针）：{s.configured ? badge.text : "未配置 · 可选"}
              </div>
            </div>
          ) : (
            <div style={{ fontSize: 9.5, color: badge.color, marginTop: 1 }}>{badge.text}</div>
          )}
        </div>
        <a href={s.docs_url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}
           title="申请密钥" style={{ color: "var(--text-3)", display: "flex" }}>
          <ExternalLink size={12} strokeWidth={1.8} />
        </a>
      </div>

      {open && (
        <div style={{ padding: "0 10px 10px", borderTop: "1px solid var(--border-2)" }}>
          {s.note && (
            <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.6, margin: "8px 0" }}>{s.note}</div>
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
                      }} title={k.active ? "当前激活" : "备用"} />
                    )}
                    <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-2)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {Object.values(k.masked).filter(Boolean).join(" / ") || "（空）"}
                    </span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                    <HealthBadge h={testMsg[k.index] ? { ok: testMsg[k.index].startsWith("正常"), detail: testMsg[k.index], checked_at: Date.now() / 1000 } : k.health} />
                    <button onClick={() => test(k.index)} disabled={testing !== null}
                      style={{ fontSize: 9, padding: "2px 6px", cursor: "pointer", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)" }}>
                      {testing === k.index ? "测试中…" : "测试"}
                    </button>
                  </div>
                </div>
              ))}
              <div style={{ display: "flex", gap: 4, marginTop: 8 }}>
                <button onClick={startEdit} style={{ flex: 1, fontSize: 10, padding: "5px 0", cursor: "pointer", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)" }}>
                  更改密钥
                </button>
                {s.can_rotate && (
                  <button onClick={rotate} disabled={saving} title="手动切换到下一个密钥"
                    style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10, padding: "5px 8px", cursor: "pointer", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)" }}>
                    <RefreshCw size={11} strokeWidth={1.8} />轮换
                  </button>
                )}
                {s.origin === "user" && (
                  <button onClick={clear} disabled={saving} title="清空并回退到 .env 配置"
                    style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10, padding: "5px 8px", cursor: "pointer", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-3)" }}>
                    <Trash2 size={11} strokeWidth={1.8} />清空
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
              填写密钥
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
                      placeholder={f.label}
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
                    <button onClick={() => removeRow(i)} title="删除这一组"
                      style={{ flexShrink: 0, padding: "5px 6px", cursor: "pointer", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-3)" }}>
                      <Trash2 size={11} strokeWidth={1.8} />
                    </button>
                  )}
                </div>
              ))}
              <button onClick={addRow} style={{
                display: "flex", alignItems: "center", gap: 4, fontSize: 9.5, padding: "4px 8px", cursor: "pointer",
                border: "1px dashed var(--border-2)", background: "transparent", color: "var(--text-3)", marginBottom: 8,
              }}>
                <Plus size={11} strokeWidth={1.8} />再加一个密钥（用于轮询）
              </button>
              <div style={{ display: "flex", gap: 4 }}>
                <button onClick={save} disabled={saving} style={{
                  flex: 1, fontSize: 10.5, padding: "6px 0", cursor: "pointer",
                  border: "1px solid var(--accent)", background: "var(--accent-dim)", color: "var(--accent-hi)", fontWeight: 700,
                }}>
                  {saving ? "保存中…" : "保存"}
                </button>
                <button onClick={() => setEditing(false)} disabled={saving} style={{
                  fontSize: 10.5, padding: "6px 12px", cursor: "pointer",
                  border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)",
                }}>
                  取消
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
  const [sources, setSources] = useState<SourceStatus[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = async () => {
    setRefreshing(true);
    try {
      const { data } = await apiClient.get("/keys/status");
      setSources(data.sources);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => { load(); }, []);

  if (!sources) {
    return <div style={{ color: "var(--text-3)", fontSize: 11, padding: "12px 0" }}>加载信源密钥登记表…</div>;
  }

  const configuredCount = sources.filter((s) => s.configured).length;

  return (
    <div>
      <div style={{
        display: "flex", justifyContent: "space-between", alignItems: "center",
        marginBottom: 10, fontSize: 10.5, color: "var(--text-3)",
      }}>
        <span>{configuredCount} / {sources.length} 个信源已配置密钥</span>
        <button onClick={load} disabled={refreshing} title="刷新"
          style={{ display: "flex", alignItems: "center", gap: 4, cursor: "pointer", border: "none", background: "transparent", color: "var(--text-3)" }}>
          <RefreshCw size={12} strokeWidth={1.8} />
        </button>
      </div>

      {sources.map((s) => <SourceCard key={s.id} s={s} onChanged={load} />)}

      <div style={{ fontSize: 9, lineHeight: 1.7, color: "var(--text-3)", marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--border-2)" }}>
        已保存的密钥只显示脱敏预览，"更改密钥"需要重新整份填写。同一信源可填写多个密钥——
        某个密钥请求返回鉴权失败/限流（401/403/429）时，后端会在下一次请求里自动切换到
        下一个密钥重试；也可以手动点"轮换"立即切换。留空则回退使用根 .env 的静态配置。
      </div>
    </div>
  );
}
