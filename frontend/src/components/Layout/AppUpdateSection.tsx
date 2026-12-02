/** 「关于」弹窗里的检查更新区块：按安装渠道分流（商店 / 安装包 / 源码），逻辑见后端 app/services/app_update.py。 */
import { useEffect, useState } from "react";
import { useCatalog } from "../../i18n/catalog";
import { useI18n } from "../../i18n";
import { APP_UPDATE_TEXT } from "../../i18n/catalogs/appUpdate";
import { appUpdateApi } from "../../api/appUpdate";
import { autoCheckEnabled, setAutoCheckEnabled, useUpdateStore } from "../../store/updateStore";

const btn: React.CSSProperties = {
  padding: "5px 12px", fontSize: 11, cursor: "pointer", borderRadius: 3,
  border: "1px solid var(--accent)", background: "var(--bg-active)", color: "var(--accent-hi)",
};

export default function AppUpdateSection() {
  const tx = useCatalog(APP_UPDATE_TEXT, "appUpdate");
  const { language } = useI18n();
  const { info, check, progress, checking, checkedAt, loadInfo, runCheck, startDownload, pollProgress } = useUpdateStore();
  const [auto, setAuto] = useState(autoCheckEnabled());
  const [msg, setMsg] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);

  useEffect(() => { void loadInfo(); }, [loadInfo]);
  // 下载 / 校验期间轮询进度
  useEffect(() => {
    if (progress?.state !== "downloading" && progress?.state !== "verifying") return;
    const id = window.setInterval(() => { void pollProgress(); }, 700);
    return () => window.clearInterval(id);
  }, [progress?.state, pollProgress]);

  const channel = info?.channel;
  const available = check?.status === "available";
  const pct = progress?.total ? `${Math.min(100, Math.floor((progress.received / progress.total) * 100))}%` : "…";
  const lastChecked = checkedAt ? new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" }).format(checkedAt) : null;

  const act = async (fn: () => Promise<void>, fail?: string) => {
    setMsg(null);
    try { await fn(); } catch { setMsg(fail ?? tx("unavailable")); }
  };

  return (
    <section aria-label={tx("title")} style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--border-2)", fontSize: 11, color: "var(--text-2)" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <div>
          <strong style={{ color: "var(--text-1)" }}>{tx("title")}</strong>
          {info && <span style={{ marginLeft: 8, color: "var(--text-3)" }}>
            {tx("current", { v: info.current_version })} · {tx(channel === "store" ? "channelStore" : channel === "installer" ? "channelInstaller" : "channelDev")}
          </span>}
        </div>
        <button style={btn} disabled={checking || !info} onClick={() => void runCheck(true)}>{checking ? tx("checking") : tx("checkBtn")}</button>
      </div>

      {check && (
        <div style={{ marginTop: 8, lineHeight: 1.7 }}>
          {check.status === "latest" && <div style={{ color: "var(--live)" }}>{tx("latest")}</div>}
          {check.status === "unavailable" && <div>{tx("unavailable")}</div>}
          {available && <div style={{ color: "var(--accent-hi)" }}>{tx("available", { v: check.latest_version ?? "" })}</div>}
          {available && check.notes && (
            <details style={{ marginTop: 4 }}>
              <summary style={{ cursor: "pointer", color: "var(--text-3)" }}>{tx("notes")}</summary>
              <pre style={{ whiteSpace: "pre-wrap", margin: "4px 0 0", maxHeight: 140, overflow: "auto", fontFamily: "inherit", fontSize: 10.5 }}>{check.notes}</pre>
            </details>
          )}
          {available && channel === "store" && (
            <button style={{ ...btn, marginTop: 6 }} onClick={() => void act(appUpdateApi.openStore, tx("storeFailed"))}>{tx("openStore")}</button>
          )}
          {available && channel === "installer" && check.can_auto_install && (
            <div style={{ marginTop: 6, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              {(!progress || progress.state === "idle" || progress.state === "error") && (
                <button style={btn} onClick={() => void act(startDownload)}>{tx("download")}</button>
              )}
              {progress?.state === "downloading" && <span>{tx("downloading", { p: pct })}</span>}
              {progress?.state === "verifying" && <span>{tx("verifying")}</span>}
              {progress?.state === "ready" && !installing && (
                <button style={btn} onClick={() => { setInstalling(true); void act(appUpdateApi.install); }}>{tx("install")}</button>
              )}
              {installing && <span>{tx("installing")}</span>}
              {progress?.state === "error" && <span style={{ color: "var(--red)" }}>{tx("downloadFailed", { e: progress.error ?? "" })}</span>}
            </div>
          )}
          {available && channel === "installer" && !check.can_auto_install && (
            <div style={{ marginTop: 4 }}>{tx("manual")}{" "}
              {info && <a href={info.releases_url} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent-hi)" }}>{tx("releases")}</a>}</div>
          )}
        </div>
      )}
      {channel === "dev" && (
        <div style={{ marginTop: 6, color: "var(--text-3)" }}>{tx("devNote")}{" "}
          {info && <a href={info.releases_url} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent-hi)" }}>{tx("releases")}</a>}</div>
      )}
      {msg && <div role="alert" style={{ marginTop: 6, color: "var(--red)" }}>{msg}</div>}

      <label style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8, cursor: "pointer" }}>
        <input type="checkbox" checked={auto} onChange={(e) => { setAuto(e.target.checked); setAutoCheckEnabled(e.target.checked); }} />
        {tx("auto")}
      </label>
      <div style={{ marginTop: 4, fontSize: 9.5, color: "var(--text-3)" }}>
        {tx("privacy")}{lastChecked ? ` · ${tx("checkedAt", { t: lastChecked })}` : ""}
      </div>
    </section>
  );
}
