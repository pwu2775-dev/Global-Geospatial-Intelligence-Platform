/**
 * 「全部设置」导出 / 导入卡片（外观面板内）。
 * 导出：把本机浏览器里的 GGIP 偏好写成一个 JSON 文件下载；文件不含密钥、令牌等凭证（见 utils/settingsBundle）。
 * 导入：选择文件 → 先预览将应用哪些分组、丢弃了哪些项 → 确认后写入并刷新页面，让各处设置重新读取。
 */
import { useRef, useState } from "react";
import {
  SETTINGS_GROUPS, applySettings, collectSettings, parseSettings, settingsFileName,
  type ParsedSettings, type SettingsGroupId,
} from "../../utils/settingsBundle";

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
  const [includeData, setIncludeData] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [parsed, setParsed] = useState<{ file: string; data: ParsedSettings } | null>(null);
  const [selected, setSelected] = useState<Set<SettingsGroupId>>(new Set());
  const fileRef = useRef<HTMLInputElement>(null);

  const doExport = () => {
    try {
      const bundle = collectSettings(window.localStorage, { includeData });
      download(settingsFileName(), JSON.stringify(bundle, null, 2));
      setMsg({ ok: true, text: `已导出 ${bundle.entries.length} 项设置${bundle.redacted ? `（自动剔除了 ${bundle.redacted} 处疑似密钥内容）` : ""}。文件不含密钥与登录凭证。` });
    } catch {
      setMsg({ ok: false, text: "导出失败：浏览器不允许读取本机存储（可能处于隐私模式）" });
    }
  };

  const onFile = async (file: File | undefined) => {
    setMsg(null); setParsed(null);
    if (!file) return;
    const r = parseSettings(await file.text());
    if (!r.ok) { setMsg({ ok: false, text: r.error }); return; }
    setParsed({ file: file.name, data: r.parsed });
    setSelected(new Set(r.parsed.bundle.groups.filter((g) => g !== "data")));
  };

  const doApply = () => {
    if (!parsed) return;
    try {
      const written = applySettings(parsed.data.bundle, window.localStorage, [...selected]);
      setMsg({ ok: true, text: `已写入 ${written.length} 项设置，正在刷新页面使其生效…` });
      window.setTimeout(() => window.location.reload(), 600);
    } catch {
      setMsg({ ok: false, text: "写入失败：本机存储不可用或已满" });
    }
  };

  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ ...note, marginBottom: 8 }}>
        一键导出全部设置（外观、地图与图层、布局、关注城市、各工作区偏好）为文件，在另一台电脑或另一个 GGIP 实例里导入即可还原。
        <b style={{ color: "var(--text-2)" }}> 不包含</b> MapTiler 等各类密钥、令牌、登录凭证，也不含「密钥」面板里保存在服务端的内容和本地接收机连接信息，
        这些需要在新实例里自行配置。
      </div>

      <label style={{ display: "flex", gap: 6, alignItems: "flex-start", fontSize: 11, color: "var(--text-2)", marginBottom: 8, cursor: "pointer" }}>
        <input type="checkbox" checked={includeData} onChange={(e) => setIncludeData(e.target.checked)} style={{ marginTop: 2 }} />
        <span>同时导出我的数据（图钉、战术标绘、导入的图层）<br /><span style={note}>这是你的内容而不是设置，体积可能较大；默认不导出。</span></span>
      </label>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button type="button" style={primary} onClick={doExport}>导出全部设置</button>
        <button type="button" style={btn} onClick={() => fileRef.current?.click()}>导入设置文件…</button>
        <input ref={fileRef} type="file" accept="application/json,.json" aria-label="选择设置文件" hidden
          onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
      </div>

      {parsed && (
        <div role="group" aria-label="导入预览" style={{ marginTop: 10, padding: 8, border: "1px solid var(--border-2)", background: "var(--surface)" }}>
          <div style={{ fontSize: 11, color: "var(--text-1)", marginBottom: 6 }}>
            {parsed.file}
            {parsed.data.bundle.exportedAt && <span style={note}>　导出于 {new Date(parsed.data.bundle.exportedAt).toLocaleString()}</span>}
          </div>
          {SETTINGS_GROUPS.filter((g) => parsed.data.counts[g.id]).map((g) => (
            <label key={g.id} style={{ display: "flex", gap: 6, alignItems: "flex-start", fontSize: 11, color: "var(--text-2)", marginBottom: 5, cursor: "pointer" }}>
              <input type="checkbox" checked={selected.has(g.id)} style={{ marginTop: 2 }}
                onChange={(e) => setSelected((s) => { const n = new Set(s); if (e.target.checked) n.add(g.id); else n.delete(g.id); return n; })} />
              <span>{g.label}（{parsed.data.counts[g.id]} 项）<br /><span style={note}>{g.hint}</span></span>
            </label>
          ))}
          {parsed.data.ignored.length > 0 && (
            <div style={{ ...note, marginTop: 4 }}>已忽略 {parsed.data.ignored.length} 个不属于设置白名单的项：{parsed.data.ignored.slice(0, 4).join("、")}{parsed.data.ignored.length > 4 ? "…" : ""}</div>
          )}
          {parsed.data.redacted > 0 && <div style={note}>导入时清除了 {parsed.data.redacted} 处疑似密钥内容。</div>}
          <div style={{ ...note, marginTop: 4 }}>应用会覆盖本机上同名的设置，并刷新页面；其余设置保持不变。</div>
          <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
            <button type="button" style={selected.size ? primary : { ...btn, opacity: 0.5, cursor: "default" }} disabled={!selected.size} onClick={doApply}>应用并刷新页面</button>
            <button type="button" style={btn} onClick={() => { setParsed(null); setMsg(null); }}>取消</button>
          </div>
        </div>
      )}

      {msg && <div role="status" style={{ ...note, marginTop: 8, color: msg.ok ? "var(--accent-hi)" : "var(--critical)" }}>{msg.text}</div>}
    </div>
  );
}
