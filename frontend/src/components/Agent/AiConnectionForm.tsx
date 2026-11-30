/**
 * AI 模型连接共用表单：密钥面板与智能体面板共用。
 * 新建模式先选预设（自动填协议/Base URL/名称/默认模型），选「自定义」全部手填；
 * 编辑模式回填连接信息，API Key 留空表示不修改。
 * 已保存的连接可「获取模型列表」（推荐模型置顶，kind="other" 折叠）与「测试连接」。
 */

import { useMemo, useRef, useState } from "react";
import { Eye, EyeOff, RefreshCw } from "lucide-react";
import {
  createConnection, listModels, testConnection, updateConnection,
  type Connection, type ModelInfo, type Preset, type TestCode,
} from "../../api/aiConnections";
import { useCatalog } from "../../i18n/catalog";
import { AI_CONNECTIONS_TEXT } from "../../i18n/catalogs/aiConnections";

export interface AiConnectionFormProps {
  presets: Preset[];
  initial?: Connection; // 有则为编辑模式
  onSaved: (conn: Connection) => void;
  onCancel?: () => void;
  compact?: boolean; // 智能体面板里用紧凑布局
}

type TestOutcome = { ok: boolean; code: TestCode; tools_supported: boolean | null } | null;

const inputStyle: React.CSSProperties = {
  boxSizing: "border-box", width: "100%", padding: "5px 7px", fontSize: 10.5,
  background: "var(--bg-1, #0c0c0c)", color: "var(--text-1)",
  border: "1px solid var(--border-2)", outline: "none",
};

const labelStyle: React.CSSProperties = { fontSize: 9.5, color: "var(--text-2)", marginBottom: 3 };
const errStyle: React.CSSProperties = { color: "var(--red, #d05030)", fontSize: 9, marginTop: 2, overflowWrap: "anywhere" };

export default function AiConnectionForm(props: AiConnectionFormProps): JSX.Element {
  const { presets, initial, onSaved, onCancel, compact } = props;
  const tx = useCatalog(AI_CONNECTIONS_TEXT, "aiConnections");
  const editing = !!initial;

  // 新建模式默认选中第一个预设并自动填入其信息
  const firstPreset = presets[0] ?? null;
  const [presetId, setPresetId] = useState<string>(editing ? (initial!.preset_id ?? "__custom__") : (firstPreset?.id ?? "__custom__"));
  const [name, setName] = useState(initial?.name ?? firstPreset?.name ?? "");
  const [protocol, setProtocol] = useState<"anthropic" | "openai_compatible">(initial?.protocol ?? firstPreset?.protocol ?? "anthropic");
  const [baseUrl, setBaseUrl] = useState(initial?.base_url ?? firstPreset?.base_url ?? "");
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [model, setModel] = useState(initial?.model ?? firstPreset?.models.find((m) => m.default)?.id ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saveDetailErr, setSaveDetailErr] = useState<string | null>(null);

  // 模型列表
  const [models, setModels] = useState<ModelInfo[] | null>(null);
  const [recommended, setRecommended] = useState<string[]>([]);
  const [modelsErrorCode, setModelsErrorCode] = useState<TestCode | null>(null);
  const [fetching, setFetching] = useState(false);
  const [modelSearch, setSearch] = useState("");
  const [showOther, setShowOther] = useState(false);

  // 测试连接
  const [testing, setTesting] = useState(false);
  const [testOutcome, setTestOutcome] = useState<TestOutcome>(null);

  const preset = useMemo(() => presets.find((p) => p.id === presetId) ?? null, [presets, presetId]);
  // 新建后点「保存并获取模型列表」：连接已建好，但表单留在原地展示模型列表、可继续测试，
  // 之后再点「保存」（此时走更新）才通知外层收起，避免列表刚取到就被收起看不到。
  const [createdId, setCreatedId] = useState<string | null>(null);
  const savedId = initial?.id ?? createdId;
  const fetchButtonDisabled = !savedId || fetching;

  // 选预设时自动填
  const applyPreset = (id: string) => {
    setPresetId(id);
    setSaveDetailErr(null);
    if (id === "__custom__") {
      setProtocol("anthropic");
      setBaseUrl("");
      setName("");
      setModel("");
      return;
    }
    const p = presets.find((x) => x.id === id);
    if (!p) return;
    setProtocol(p.protocol);
    setBaseUrl(p.base_url ?? "");
    setName(p.name);
    setModel(p.models.find((m) => m.default)?.id ?? "");
  };

  const validate = (): boolean => {
    const e: Record<string, string> = {};
    if (!name.trim()) e.name = tx("errNameRequired");
    else if (name.trim().length > 40) e.name = tx("errNameTooLong");
    if (protocol === "openai_compatible") {
      if (!baseUrl.trim()) e.baseUrl = tx("errBaseUrlRequired");
      else if (!/^https?:\/\//i.test(baseUrl.trim())) e.baseUrl = tx("errBaseUrlHttp");
    } else if (baseUrl.trim() && !/^https?:\/\//i.test(baseUrl.trim())) {
      e.baseUrl = tx("errBaseUrlHttp");
    }
    if (!model.trim()) e.model = tx("errModelRequired");
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const doSave = async (): Promise<Connection | null> => {
    if (!validate()) return null;
    setSaving(true);
    setSaveDetailErr(null);
    try {
      const body = {
        name: name.trim(),
        protocol,
        ...(baseUrl.trim() ? { base_url: baseUrl.trim() } : {}),
        model: model.trim(),
        ...(apiKey.trim() ? { api_key: apiKey.trim() } : {}),
        ...(preset && presetId !== "__custom__" ? { preset_id: preset.id } : {}),
      };
      const conn = savedId ? await updateConnection(savedId, body) : await createConnection(body);
      return conn;
    } catch (err: any) {
      const detail: string | undefined = err?.response?.data?.detail;
      if (detail) {
        const key = `detail_${detail}`;
        setSaveDetailErr(AI_CONNECTIONS_TEXT[key] ? tx(key) : tx("saveFailed"));
      } else {
        setSaveDetailErr(tx("saveFailed"));
      }
      return null;
    } finally {
      setSaving(false);
    }
  };

  const save = async () => {
    const conn = await doSave();
    if (conn) onSaved(conn);
  };

  const saveAndFetch = async () => {
    const conn = await doSave();
    if (!conn) return;
    setCreatedId(conn.id);
    await fetchModels(conn.id);
  };

  const fetchModels = async (id: string, refresh?: boolean) => {
    setFetching(true);
    try {
      const res = await listModels(id, refresh);
      setModels(res.models);
      setRecommended(res.recommended);
      setModelsErrorCode(res.error_code);
      setShowOther(false);
    } catch {
      // apiClient 已统一上报，这里只把按钮复位
    } finally {
      setFetching(false);
    }
  };

  const runTest = async () => {
    if (!savedId) return;
    setTesting(true);
    try {
      const res = await testConnection(savedId, model.trim() || undefined);
      setTestOutcome({ ok: res.ok, code: res.code, tools_supported: res.tools_supported });
    } catch {
      setTestOutcome({ ok: false, code: "network", tools_supported: null });
    } finally {
      setTesting(false);
    }
  };

  // 模型列表展示：推荐置顶，其余按 id 排序，kind="other" 折叠
  const searchRef = useRef<HTMLInputElement | null>(null);
  const { chatModels, otherModels } = useMemo(() => {
    if (!models) return { chatModels: [], otherModels: [] };
    const rec = models.filter((m) => recommended.includes(m.id));
    const rest = models.filter((m) => !recommended.includes(m.id));
    const sortById = (a: ModelInfo, b: ModelInfo) => a.id.localeCompare(b.id);
    const filtered = (list: ModelInfo[]) =>
      modelSearch.trim() ? list.filter((m) => m.id.toLowerCase().includes(modelSearch.trim().toLowerCase())) : list;
    if (modelsErrorCode) {
      // 出错时只列推荐模型，仍可手填
      return { chatModels: filtered(rec.slice().sort(sortById)), otherModels: [] as ModelInfo[] };
    }
    return {
      chatModels: filtered(rec.slice().sort(sortById).concat(rest.filter((m) => m.kind !== "other").sort(sortById))),
      otherModels: filtered(rest.filter((m) => m.kind === "other").sort(sortById)),
    };
  }, [models, recommended, modelsErrorCode, modelSearch]);

  const modelInList = !models || models.some((m) => m.id === model.trim());

  return (
    <div data-testid="ai-connection-form" style={{
      padding: compact ? "8px 0" : "10px 12px",
      border: compact ? "none" : "1px solid var(--border-2)",
      background: compact ? "transparent" : "var(--bg-1, #0c0c0c)",
      display: "grid", gap: 8,
    }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-1)" }}>
        {editing ? tx("editTitle") : tx("newTitle")}
      </div>

      {!editing && (
        <div>
          <div style={labelStyle}>{tx("presetLabel")}</div>
          <select value={presetId} onChange={(e) => applyPreset(e.target.value)} style={inputStyle} aria-label={tx("presetLabel")}>
            {/* 预设里的 custom 与下面表单自带的「自定义」是同一回事，只保留一个 */}
            {presets.filter((p) => p.id !== "custom").map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}{p.local ? `（${tx("localTag")}）` : ""}
              </option>
            ))}
            <option value="__custom__">{tx("presetCustom")}</option>
          </select>
        </div>
      )}

      <div>
        <div style={labelStyle}>{tx("fieldName")}</div>
        <input value={name} onChange={(e) => setName(e.target.value)} aria-label={tx("fieldName")} style={inputStyle} maxLength={60} />
        {errors.name && <div role="alert" style={errStyle}>{errors.name}</div>}
      </div>

      <div>
        <div style={labelStyle}>{tx("fieldProtocol")}</div>
        <div style={{ display: "flex", gap: 12, fontSize: 10.5, color: "var(--text-2)" }} role="radiogroup" aria-label={tx("fieldProtocol")}>
          <label style={{ display: "flex", alignItems: "center", gap: 4, cursor: "pointer" }}>
            <input type="radio" name="ai-protocol" value="anthropic" aria-label={tx("protocolAnthropic")} checked={protocol === "anthropic"} onChange={() => setProtocol("anthropic")} />
            {tx("protocolAnthropic")}
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 4, cursor: "pointer" }}>
            <input type="radio" name="ai-protocol" value="openai_compatible" aria-label={tx("protocolOpenai")} checked={protocol === "openai_compatible"} onChange={() => setProtocol("openai_compatible")} />
            {tx("protocolOpenai")}
          </label>
        </div>
      </div>

      <div>
        <div style={labelStyle}>{tx("fieldBaseUrl")}</div>
        <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} aria-label={tx("fieldBaseUrl")}
          placeholder={protocol === "anthropic" ? tx("baseUrlOfficialHint") : "https://..."}
          style={inputStyle} spellCheck={false} />
        {errors.baseUrl && <div role="alert" style={errStyle}>{errors.baseUrl}</div>}
      </div>

      <div>
        <div style={{ ...labelStyle, display: "flex", alignItems: "center", gap: 6 }}>
          <span>{tx("fieldApiKey")}</span>
          {preset && !preset.requires_key && <span style={{ color: "var(--text-3)", fontSize: 9 }}>{tx("apiKeyOptional")}</span>}
          {editing && initial!.key_preview && (
            <span style={{ color: "var(--text-3)", fontSize: 9 }}>{tx("apiKeySaved", { tail: initial!.key_preview.replace(/^.*••••/, "") })}</span>
          )}
        </div>
        <div style={{ display: "flex", gap: 4 }}>
          <input type={showKey ? "text" : "password"} value={apiKey} onChange={(e) => setApiKey(e.target.value)}
            aria-label={tx("fieldApiKey")} style={{ ...inputStyle, flex: 1, minWidth: 0 }} autoComplete="new-password" spellCheck={false} />
          <button type="button" onClick={() => setShowKey((v) => !v)} aria-label={showKey ? tx("hideKey") : tx("showKey")}
            style={{ flexShrink: 0, display: "flex", alignItems: "center", padding: "0 7px", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)", cursor: "pointer" }}>
            {showKey ? <EyeOff size={12} /> : <Eye size={12} />}
          </button>
        </div>
      </div>

      <div>
        <div style={labelStyle}>{tx("fieldModel")}</div>
        <input value={model} onChange={(e) => setModel(e.target.value)} aria-label={tx("fieldModel")} style={inputStyle} spellCheck={false} />
        {errors.model && <div role="alert" style={errStyle}>{errors.model}</div>}
      </div>

      {/* 获取模型列表 */}
      <div>
        <div style={{ display: "flex", gap: 5, alignItems: "center", flexWrap: "wrap" }}>
          <button type="button" onClick={() => savedId && fetchModels(savedId)} disabled={fetchButtonDisabled}
            style={{ fontSize: 9.5, padding: "4px 8px", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)", cursor: savedId ? "pointer" : "not-allowed" }}>
            {fetching ? tx("fetching") : tx("fetchModels")}
          </button>
          {!editing && (
            <button type="button" onClick={saveAndFetch} disabled={saving}
              style={{ fontSize: 9.5, padding: "4px 8px", border: "1px solid var(--accent)", background: "var(--accent-dim)", color: "var(--accent-hi)", cursor: "pointer" }}>
              {tx("saveAndFetchModels")}
            </button>
          )}
          {!savedId && <span style={{ fontSize: 9, color: "var(--text-3)" }}>{tx("fetchModelsNeedsSave")}</span>}
          {savedId && models && (
            <button type="button" onClick={() => fetchModels(savedId, true)} aria-label={tx("refreshModels")} title={tx("refreshModels")}
              style={{ display: "flex", alignItems: "center", padding: "3px 6px", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-3)", cursor: "pointer" }}>
              <RefreshCw size={11} />
            </button>
          )}
        </div>
        {modelsErrorCode && (
          <div role="alert" style={{ ...errStyle, color: "var(--red, #d05030)" }}>
            {tx("modelsErrorPrefix", { reason: tx(`err_${modelsErrorCode}`) })}
          </div>
        )}
        {models && (
          <div style={{ marginTop: 6, border: "1px solid var(--border-2)", padding: "5px 7px", background: "var(--bg-2)" }}>
            <input value={modelSearch} onChange={(e) => setSearch(e.target.value)} placeholder={tx("searchModels")}
              ref={searchRef} aria-label={tx("searchModels")} style={{ ...inputStyle, marginBottom: 5 }} />
            <div style={{ display: "grid", gap: 2, maxHeight: "calc(120 * var(--zvh))", overflowY: "auto" }}>
              {chatModels.map((m) => (
                <button type="button" key={m.id} onClick={() => setModel(m.id)}
                  style={{
                    display: "flex", alignItems: "center", gap: 6, textAlign: "left", fontSize: 10,
                    padding: "3px 5px", border: "none", background: "transparent", color: "var(--text-2)", cursor: "pointer",
                    overflowWrap: "anywhere",
                  }}>
                  {recommended.includes(m.id) && <span style={{ fontSize: 8.5, color: "var(--accent-hi)" }}>{tx("recommendedTag")}</span>}
                  <span style={{ fontFamily: "var(--font-mono)" }}>{m.id}</span>
                </button>
              ))}
              {otherModels.length > 0 && !showOther && (
                <button type="button" onClick={() => setShowOther(true)}
                  style={{ textAlign: "left", fontSize: 10, padding: "3px 5px", border: "none", background: "transparent", color: "var(--text-3)", cursor: "pointer" }}>
                  ▸ {tx("otherModels")}（{otherModels.length}）
                </button>
              )}
              {showOther && otherModels.map((m) => (
                <button type="button" key={m.id} onClick={() => setModel(m.id)}
                  style={{
                    textAlign: "left", fontSize: 10, padding: "3px 5px", border: "none",
                    background: "transparent", color: "var(--text-3)", cursor: "pointer", fontFamily: "var(--font-mono)",
                    overflowWrap: "anywhere",
                  }}>
                  {m.id}
                </button>
              ))}
              {chatModels.length === 0 && otherModels.length === 0 && (
                <div style={{ fontSize: 9.5, color: "var(--text-3)", padding: "3px 5px" }}>&nbsp;</div>
              )}
            </div>
            {model.trim() && !modelInList && (
              <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 4, overflowWrap: "anywhere" }}>{tx("modelNotInList")}</div>
            )}
          </div>
        )}
      </div>

      {/* 测试连接（仅已保存的连接） */}
      {savedId && (
        <div>
          <button type="button" onClick={runTest} disabled={testing}
            style={{ fontSize: 9.5, padding: "4px 8px", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)", cursor: "pointer" }}>
            {testing ? tx("testing") : tx("testConnection")}
          </button>
          {testOutcome && (
            <div role="status" style={{
              fontSize: 9.5, marginTop: 4, overflowWrap: "anywhere",
              color: testOutcome.ok ? "var(--live)" : "var(--red, #d05030)",
            }}>
              {tx(`code_${testOutcome.code}`)}
              {testOutcome.ok && testOutcome.tools_supported === false && (
                <div style={{ color: "var(--red, #d05030)", marginTop: 2 }}>{tx("noToolsHint")}</div>
              )}
            </div>
          )}
        </div>
      )}

      {saveDetailErr && <div role="alert" style={errStyle}>{saveDetailErr}</div>}

      <div style={{ display: "flex", gap: 5 }}>
        <button type="button" onClick={save} disabled={saving}
          style={{ flex: 1, fontSize: 10.5, padding: "6px 0", border: "1px solid var(--accent)", background: "var(--accent-dim)", color: "var(--accent-hi)", fontWeight: 700, cursor: "pointer" }}>
          {saving ? tx("saving") : tx("save")}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={saving}
            style={{ fontSize: 10.5, padding: "6px 12px", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)", cursor: "pointer" }}>
            {tx("cancel")}
          </button>
        )}
      </div>

      <div style={{ fontSize: 8.5, lineHeight: 1.6, color: "var(--text-3)", overflowWrap: "anywhere" }}>
        {tx("privacyNote")}
      </div>
    </div>
  );
}
