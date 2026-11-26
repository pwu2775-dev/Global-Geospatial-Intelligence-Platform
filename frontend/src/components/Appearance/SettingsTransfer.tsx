/**
 * 「全部设置」导出 / 导入卡片（外观面板内）。
 * 导出：把本机浏览器里的 GGIP 偏好写成一个 JSON 文件下载；文件不含密钥、令牌等凭证（见 utils/settingsBundle）。
 * 导入：选择文件 → 先预览将应用哪些分组、丢弃了哪些项 → 确认后写入并刷新页面，让各处设置重新读取。
 */
import { useRef, useState } from "react";
import {
  SETTINGS_GROUPS, SETTINGS_VERSION, applySettings, collectSettings, parseSettings, settingsFileName,
  type ParsedSettings, type SettingsErrorCode, type SettingsGroupId,
} from "../../utils/settingsBundle";
import { useI18n } from "../../i18n";
import { textOf, useCatalog } from "../../i18n/catalog";
import { SETTINGS_GROUP_TEXT, SETTINGS_UI } from "../../i18n/catalogs/settingsUi";
import { formatDateTime } from "../../i18n/format";

const btn: React.CSSProperties = {
  padding: "5px 10px", fontSize: 11, cursor: "pointer", background: "transparent", border: "1px solid var(--border-2)", color: "var(--text-2)",
};
const primary: React.CSSProperties = { ...btn, borderColor: "var(--accent-hi)", color: "var(--accent-hi)" };
const note: React.CSSProperties = { fontSize: 10, lineHeight: 1.6, color: "var(--text-3)" };

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function SettingsTransfer() {
  const { language } = useI18n();
  const t = useCatalog(SETTINGS_UI, "settingsUi");
  const [includeData, setIncludeData] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [parsed, setParsed] = useState<{ file: string; data: ParsedSettings } | null>(null);
  const [selected, setSelected] = useState<Set<SettingsGroupId>>(new Set());
  const fileRef = useRef<HTMLInputElement>(null);

  const groupLabel = (id: SettingsGroupId) => textOf(language, SETTINGS_GROUP_TEXT[id].label, "settingsGroup", `${id}.label`);
  const groupHint = (id: SettingsGroupId) => textOf(language, SETTINGS_GROUP_TEXT[id].hint, "settingsGroup", `${id}.hint`);
  const errorText = (code: SettingsErrorCode, version?: number) => {
    if (code === "version_new") return t("err_version_new", { version: version ?? "?", supported: SETTINGS_VERSION });
    return t(`err_${code}`);
  };

  const doExport = () => {
    try {
      const bundle = collectSettings(window.localStorage, { includeData });
      download(settingsFileName(), JSON.stringify(bundle, null, 2));
      const extra = bundle.redacted ? t("redacted", { n: bundle.redacted }) : "";
      setMsg({ ok: true, text: t("exported", { n: bundle.entries.length, extra }) });
    } catch {
      setMsg({ ok: false, text: t("exportFail") });
    }
  };

  const onFile = async (file: File | undefined) => {
    setMsg(null); setParsed(null);
    if (!file) return;
    const r = parseSettings(await file.text());
    if (!r.ok) { setMsg({ ok: false, text: errorText(r.error, r.version) }); return; }
    setParsed({ file: file.name, data: r.parsed });
    setSelected(new Set(r.parsed.bundle.groups.filter((g) => g !== "data")));
  };

  const doApply = () => {
    if (!parsed) return;
    try {
      const written = applySettings(parsed.data.bundle, window.localStorage, [...selected]);
      setMsg({ ok: true, text: t("applied", { n: written.length }) });
      window.setTimeout(() => window.location.reload(), 600);
    } catch {
      setMsg({ ok: false, text: t("applyFail") });
    }
  };

  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ ...note, marginBottom: 8 }}>
        {t("intro")}
        <b style={{ color: "var(--text-2)" }}> {t("excludes")}</b>{t("excludesBody")}
      </div>

      <label style={{ display: "flex", gap: 6, alignItems: "flex-start", fontSize: 11, color: "var(--text-2)", marginBottom: 8, cursor: "pointer" }}>
        <input type="checkbox" checked={includeData} onChange={(e) => setIncludeData(e.target.checked)} style={{ marginTop: 2 }} />
        <span>{t("includeData")}<br /><span style={note}>{t("includeDataHint")}</span></span>
      </label>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button type="button" style={primary} onClick={doExport}>{t("exportBtn")}</button>
        <button type="button" style={btn} onClick={() => fileRef.current?.click()}>{t("importBtn")}</button>
        <input ref={fileRef} type="file" accept="application/json,.json" aria-label={t("fileAria")} hidden
          onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
      </div>

      {parsed && (
        <div role="group" aria-label={t("previewAria")} style={{ marginTop: 10, padding: 8, border: "1px solid var(--border-2)", background: "var(--surface)" }}>
          <div style={{ fontSize: 11, color: "var(--text-1)", marginBottom: 6 }}>
            {parsed.file}
            {parsed.data.bundle.exportedAt && <span style={note}>　{t("exportedAt", { when: formatDateTime(parsed.data.bundle.exportedAt, language) })}</span>}
          </div>
          {SETTINGS_GROUPS.filter((g) => parsed.data.counts[g.id]).map((g) => (
            <label key={g.id} style={{ display: "flex", gap: 6, alignItems: "flex-start", fontSize: 11, color: "var(--text-2)", marginBottom: 5, cursor: "pointer" }}>
              <input type="checkbox" checked={selected.has(g.id)} style={{ marginTop: 2 }}
                onChange={(e) => setSelected((s) => { const n = new Set(s); if (e.target.checked) n.add(g.id); else n.delete(g.id); return n; })} />
              <span>{groupLabel(g.id)}{t("countItems", { n: parsed.data.counts[g.id] ?? 0 })}<br /><span style={note}>{groupHint(g.id)}</span></span>
            </label>
          ))}
          {parsed.data.ignored.length > 0 && (
            <div style={{ ...note, marginTop: 4 }}>{t("ignored", {
              n: parsed.data.ignored.length,
              list: parsed.data.ignored.slice(0, 4).map((k) => k === "(invalid)" ? t("invalidItem") : k).join(language === "zh-CN" ? "、" : ", ") + (parsed.data.ignored.length > 4 ? "…" : ""),
            })}</div>
          )}
          {parsed.data.redacted > 0 && <div style={note}>{t("redactedImport", { n: parsed.data.redacted })}</div>}
          <div style={{ ...note, marginTop: 4 }}>{t("overwrite")}</div>
          <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
            <button type="button" style={selected.size ? primary : { ...btn, opacity: 0.5, cursor: "default" }} disabled={!selected.size} onClick={doApply}>{t("apply")}</button>
            <button type="button" style={btn} onClick={() => { setParsed(null); setMsg(null); }}>{t("cancel")}</button>
          </div>
        </div>
      )}

      {msg && <div role="status" style={{ ...note, marginTop: 8, color: msg.ok ? "var(--accent-hi)" : "var(--critical)" }}>{msg.text}</div>}
    </div>
  );
}
