/**
 * 「密钥」面板顶部的「AI 模型连接」分组：列出所有模型连接（含环境变量只读连接），
 * 支持新增/编辑/删除/设为默认/测试。表单复用 AiConnectionForm。
 * 外层容器 id="keys-ai-connections"，供智能体面板锚点滚动定位。
 */

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Plus, XCircle } from "lucide-react";
import {
  deleteConnection, listConnections, setDefaultConnection, testConnection,
  type Connection, type ConnectionsResponse, type Preset,
} from "../../api/aiConnections";
import AiConnectionForm from "../Agent/AiConnectionForm";
import { useCatalog } from "../../i18n/catalog";
import { AI_CONNECTIONS_TEXT } from "../../i18n/catalogs/aiConnections";

function timeAgo(ts: number, tx: (id: string, values?: Record<string, string | number>) => string): string {
  const s = Math.max(0, Math.round(Date.now() / 1000 - ts));
  if (s < 60) return tx("secAgo", { n: s });
  if (s < 3600) return tx("minAgo", { n: Math.round(s / 60) });
  return tx("hourAgo", { n: Math.round(s / 3600) });
}

export default function AiConnectionsSection(): JSX.Element {
  const tx = useCatalog(AI_CONNECTIONS_TEXT, "aiConnections");
  const [data, setData] = useState<ConnectionsResponse | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      const res = await listConnections();
      setData(res);
    } catch {
      setLoadFailed(true);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const presets: Preset[] = data?.presets ?? [];

  const setDefault = async (id: string) => {
    await setDefaultConnection(id);
    load();
  };

  const test = async (conn: Connection) => {
    setTestingId(conn.id);
    try {
      await testConnection(conn.id, conn.model || undefined);
      load();
    } finally {
      setTestingId(null);
    }
  };

  const remove = async (id: string) => {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    setConfirmDeleteId(null);
    await deleteConnection(id);
    load();
  };

  return (
    <div id="keys-ai-connections" data-testid="ai-connections-section"
      style={{ marginBottom: 12, paddingBottom: 10, borderBottom: "1px solid var(--border-2)" }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-1)" }}>{tx("sectionTitle")}</div>
      <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 2, lineHeight: 1.5, overflowWrap: "anywhere" }}>
        {tx("sectionIntro")}
      </div>

      <div style={{ marginTop: 7 }}>
        {loadFailed && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 10.5, color: "var(--red, #d05030)" }}>
            <span>{tx("loadFailed")}</span>
            <button type="button" onClick={load}
              style={{ fontSize: 9.5, padding: "3px 8px", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)", cursor: "pointer" }}>
              {tx("retry")}
            </button>
          </div>
        )}

        {!loadFailed && !data && <div style={{ fontSize: 10, color: "var(--text-3)" }}>{tx("loading")}</div>}

        {!loadFailed && data && (
          <>
            {(data.connections ?? []).length === 0 && (
              <div style={{ fontSize: 10, color: "var(--text-3)", margin: "6px 0" }}>{tx("emptyList")}</div>
            )}
            <div style={{ display: "grid", gap: 5 }}>
              {(data.connections ?? []).map((conn) => {
                const editing = editingId === conn.id;
                return (
                  <div key={conn.id} style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "6px 8px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 11, color: "var(--text-1)", fontWeight: 600, overflowWrap: "anywhere" }}>
                        {conn.name}
                      </span>
                      <span style={{ fontSize: 8.5, padding: "1px 5px", border: "1px solid var(--border-2)", color: "var(--text-2)" }}>
                        {conn.protocol === "anthropic" ? tx("protocolAnthropic") : tx("protocolOpenai")}
                      </span>
                      {conn.source === "env" && (
                        <span style={{ fontSize: 8.5, padding: "1px 5px", border: "1px solid var(--accent)", color: "var(--accent-hi)" }}>
                          {tx("envTag")}
                        </span>
                      )}
                      {conn.is_default && (
                        <span style={{ fontSize: 8.5, padding: "1px 5px", background: "var(--accent-dim)", color: "var(--accent-hi)" }}>
                          {tx("defaultTag")}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 2, fontFamily: "var(--font-mono)", overflowWrap: "anywhere" }}>
                      {conn.model}{conn.key_preview ? ` · ${conn.key_preview}` : ""}
                    </div>
                    <div style={{ fontSize: 9, marginTop: 2 }}>
                      {conn.last_test ? (
                        <span style={{ color: conn.last_test.ok ? "var(--live)" : "var(--red, #d05030)", display: "inline-flex", alignItems: "center", gap: 3, overflowWrap: "anywhere" }}>
                          {conn.last_test.ok ? <CheckCircle2 size={10} /> : <XCircle size={10} />}
                          {tx(`code_${conn.last_test.code}`)}
                          <span style={{ color: "var(--text-3)" }}>· {timeAgo(conn.last_test.checked_at, tx)}</span>
                        </span>
                      ) : (
                        <span style={{ color: "var(--text-3)" }}>{tx("notTested")}</span>
                      )}
                    </div>
                    <div style={{ display: "flex", gap: 5, marginTop: 5, flexWrap: "wrap" }}>
                      <button type="button" onClick={() => setDefault(conn.id)} disabled={conn.is_default}
                        style={{ fontSize: 9, padding: "2px 6px", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)", cursor: conn.is_default ? "default" : "pointer" }}>
                        {tx("setDefault")}
                      </button>
                      <button type="button" onClick={() => test(conn)} disabled={testingId === conn.id}
                        style={{ fontSize: 9, padding: "2px 6px", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)", cursor: "pointer" }}>
                        {testingId === conn.id ? tx("testing") : tx("test")}
                      </button>
                      {conn.source === "user" && (
                        <>
                          <button type="button" onClick={() => { setEditingId(editing ? null : conn.id); setCreating(false); }}
                            style={{ fontSize: 9, padding: "2px 6px", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)", cursor: "pointer" }}>
                            {tx("edit")}
                          </button>
                          <button type="button" onClick={() => remove(conn.id)}
                            style={{
                              fontSize: 9, padding: "2px 6px", border: "1px solid var(--border-2)", background: "transparent",
                              color: confirmDeleteId === conn.id ? "var(--red, #d05030)" : "var(--text-3)", cursor: "pointer",
                            }}>
                            {confirmDeleteId === conn.id ? tx("confirmDelete") : tx("delete")}
                          </button>
                        </>
                      )}
                    </div>
                    {editing && (
                      <div style={{ marginTop: 7, borderTop: "1px solid var(--border-2)", paddingTop: 7 }}>
                        <AiConnectionForm
                          presets={presets}
                          initial={conn}
                          onSaved={() => { setEditingId(null); load(); }}
                          onCancel={() => setEditingId(null)}
                        />
                      </div>
                    )}
                  </div>
                );
              })}

              {creating && (
                <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "8px" }}>
                  <AiConnectionForm
                    presets={presets}
                    onSaved={() => { setCreating(false); load(); }}
                    onCancel={() => setCreating(false)}
                  />
                </div>
              )}

              {!creating && (
                <button type="button" onClick={() => { setCreating(true); setEditingId(null); }}
                  style={{
                    display: "flex", alignItems: "center", justifyContent: "center", gap: 4, width: "100%",
                    fontSize: 10.5, padding: "6px 0", border: "1px dashed var(--border-2)", background: "transparent",
                    color: "var(--text-2)", cursor: "pointer",
                  }}>
                  <Plus size={11} />{tx("addConnection")}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
