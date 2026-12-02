/**
 * 顶栏警铃（图层组合按钮与航班/船舶计数之间）：轮询 /macro/live/alerts（高权重条目），
 * 鼠标移上去展开列表。新出现的高优先级警报按类型响不同提示音，紧急级别另推一条右下角通知横幅。
 * 首次加载只建立基线，不响铃、不弹横幅，避免一打开页面就连环报警。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bell, BellRing } from "lucide-react";
import apiClient from "../../api/client";
import { useCatalog } from "../../i18n/catalog";
import { ALERTS } from "../../i18n/catalogs/alerts";
import { NEWS_AI_TEXT } from "../../i18n/catalogs/newsAi";
import { useLanguageStore } from "../../i18n/store";
import { useMapStore } from "../../store/mapStore";
import { pushNotice } from "../../store/noticeStore";
import { ALERT_KIND_COLOR } from "../../utils/alertKinds";
import { askAi, alertPrompt } from "../../utils/askAi";
import { AiIcon } from "../common/AiIndicators";
import { isDemo } from "../../demo";
import AlertHeadlines from "./AlertHeadlines";
import { playCue, readSoundPrefs, writeSoundPrefs, type SoundCue } from "../../utils/sound";

export interface AlertItem {
  id: string; title: string; source: string; source_name?: string; kind: string; level: string; priority: number;
  time?: string | null; time_ts?: number | null; url?: string | null; lat?: number | null; lon?: number | null;
  detail?: string | null; reasons?: string[];
}
interface AlertsResp { items: AlertItem[]; sources?: { id: string; name: string; status: string }[] }

export const ALERT_POLL_MS = 120_000;
const SEEN_KEY = "ggip-alerts-seen";
const LEVEL_COLOR: Record<string, string> = { critical: "#ff4d4f", high: "#ffa940", medium: "#ffd666", low: "#8c9bab" };

function readSeen(): Set<string> {
  try { return new Set(JSON.parse(sessionStorage.getItem(SEEN_KEY) || "[]")); } catch { return new Set(); }
}
function writeSeen(s: Set<string>) {
  try { sessionStorage.setItem(SEEN_KEY, JSON.stringify([...s].slice(-400))); } catch { /* 忽略 */ }
}

export default function AlertBell() {
  const t = useCatalog(ALERTS, "alerts");
  const aiT = useCatalog(NEWS_AI_TEXT, "newsAi");
  const language = useLanguageStore((s) => s.language);
  const [items, setItems] = useState<AlertItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [notConfigured, setNotConfigured] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [read, setRead] = useState<Set<string>>(() => readSeen());
  const [sound, setSound] = useState(readSoundPrefs);
  const known = useRef<Set<string> | null>(null);
  const closeTimer = useRef<number | undefined>(undefined);

  const load = useCallback(async () => {
    if (document.visibilityState !== "visible") return;
    try {
      // 聚合十几个上游，冷启动或某源挂住时会超过全局 15 s 超时；后端已给单源设预算，这里再放宽兜底
      const r = await apiClient.get<AlertsResp>("/macro/live/alerts", { params: { min_level: "high", limit: 30 }, timeout: 45_000 });
      const list = r.data?.items ?? [];
      setItems(list); setFailed(false);
      setNotConfigured((r.data?.sources ?? []).filter((s) => s.status === "not_configured").map((s) => s.name));
      const prev = known.current;
      known.current = new Set(list.map((i) => i.id));
      if (!prev) return;                                   // 首次：只建立基线
      const fresh = list.filter((i) => !prev.has(i.id));
      if (!fresh.length) return;
      const top = fresh[0];                                // 已按优先级倒序
      for (const it of fresh.filter((i) => i.level === "critical").slice(0, 3)) {
        pushNotice({ id: `alert:${it.id}`, tone: "alert", kind: it.kind, title: it.title, source: it.source_name || it.source,
          body: t("newAlert"), autoCloseMs: 15_000, silent: true });
      }
      playCue((top.kind as SoundCue) || "breaking");
    } catch {
      setFailed(true);
    }
  }, [t]);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), ALERT_POLL_MS);
    const onVis = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { window.clearInterval(id); document.removeEventListener("visibilitychange", onVis); };
  }, [load]);

  useEffect(() => {
    const onPrefs = () => setSound(readSoundPrefs());
    window.addEventListener("ggip-sound-prefs", onPrefs);
    return () => window.removeEventListener("ggip-sound-prefs", onPrefs);
  }, []);

  const unread = useMemo(() => (items ?? []).filter((i) => !read.has(i.id)), [items, read]);
  const topKind = unread[0]?.kind;
  const accent = topKind ? ALERT_KIND_COLOR[topKind] ?? ALERT_KIND_COLOR.breaking : "var(--text-3)";

  const markAllRead = () => {
    const next = new Set([...read, ...(items ?? []).map((i) => i.id)]);
    setRead(next); writeSeen(next);
  };
  const show = () => { window.clearTimeout(closeTimer.current); setOpen(true); };
  const hide = () => { closeTimer.current = window.setTimeout(() => setOpen(false), 220); };

  const ago = (ts?: number | null) => {
    if (!ts) return "";
    const m = Math.max(0, Math.round((Date.now() / 1000 - ts) / 60));
    return m < 1 ? t("justNow") : m < 60 ? t("minutesAgo", { n: m }) : t("hoursAgo", { n: Math.round(m / 60) });
  };

  return (
    <div className="ggip-alert-bell" style={{ position: "relative", display: "flex", alignItems: "center" }}
      onMouseEnter={show} onMouseLeave={hide}>
      <button type="button" data-tour="alerts" aria-label={unread.length ? t("bellCount", { n: unread.length }) : t("bell")}
        aria-expanded={open} aria-haspopup="dialog" onFocus={show} onClick={() => (open ? setOpen(false) : show())}
        style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "center", width: 28, height: 26, padding: 0,
          cursor: "pointer", background: "transparent", border: "1px solid var(--border-2)", color: unread.length ? accent : "var(--text-2)" }}>
        {unread.length ? <BellRing size={15} strokeWidth={1.8} aria-hidden className="ggip-bell-ring" /> : <Bell size={15} strokeWidth={1.6} aria-hidden />}
        {unread.length > 0 && (
          <span aria-hidden style={{ position: "absolute", top: -6, right: -7, minWidth: 15, height: 15, padding: "0 3px", boxSizing: "border-box",
            borderRadius: 8, background: accent, color: "#0b0d10", fontSize: 9, fontWeight: 800, lineHeight: "15px", textAlign: "center",
            fontFamily: "var(--font-mono)" }}>{unread.length > 99 ? "99+" : unread.length}</span>
        )}
      </button>
      <style>{`@keyframes ggip-bell-ring{0%,100%{transform:rotate(0)}10%{transform:rotate(14deg)}20%{transform:rotate(-12deg)}30%{transform:rotate(8deg)}40%{transform:rotate(-6deg)}50%{transform:rotate(0)}}
.ggip-bell-ring{animation:ggip-bell-ring 2.4s ease-in-out infinite;transform-origin:50% 10%}
@media (prefers-reduced-motion: reduce){.ggip-bell-ring{animation:none}}
@keyframes ggip-alert-pop{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}`}</style>

      {open && (
        <div role="dialog" aria-label={t("panelTitle")}
          style={{ position: "absolute", top: "calc(100% + 8px)", right: -40, width: 380, maxHeight: "calc(70 * var(--zvh))", overflowY: "auto", zIndex: 60,
            background: "var(--bg-1)", border: "1px solid var(--border-strong, var(--border))", borderRadius: "var(--ui-r, 0px)", boxShadow: "var(--shadow)",
            animation: "ggip-alert-pop .18s ease both", fontSize: 11, color: "var(--text-2)" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "9px 12px 6px", borderBottom: "1px solid var(--border-2)" }}>
            <b style={{ color: "var(--text-1)", fontSize: 12 }}>{t("panelTitle")}</b>
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 4, cursor: "pointer", fontSize: 10.5 }}>
                <input type="checkbox" checked={sound.enabled} aria-label={t("sound")}
                  onChange={(e) => { const p = { ...sound, enabled: e.target.checked }; setSound(p); writeSoundPrefs(p); if (p.enabled) playCue("notice"); }} />
                {t("sound")}
              </label>
              <input type="range" min={0} max={1} step={0.05} value={sound.volume} aria-label={t("volume")} disabled={!sound.enabled}
                onChange={(e) => { const p = { ...sound, volume: Number(e.target.value) }; setSound(p); writeSoundPrefs(p); }}
                onMouseUp={() => playCue("notice")} style={{ width: 60, accentColor: "var(--accent)" }} />
              {unread.length > 0 && <button type="button" onClick={markAllRead}
                style={{ fontSize: 10.5, padding: "1px 6px", cursor: "pointer", background: "transparent", color: "var(--text-2)", border: "1px solid var(--border-2)" }}>{t("markRead")}</button>}
            </span>
          </div>
          <div style={{ padding: "6px 12px", fontSize: 10, lineHeight: 1.5, color: "var(--text-3)" }}>{t("panelHint")}</div>
          {items === null && !failed && <div style={{ padding: "8px 12px" }}>{t("loading")}</div>}
          {failed && <div style={{ padding: "8px 12px", color: "var(--red, #ff5050)" }}>{t("failed")}</div>}
          {items && items.length === 0 && <div style={{ padding: "8px 12px" }}>{t("empty")}</div>}
          {(items ?? []).map((it) => {
            const color = ALERT_KIND_COLOR[it.kind] ?? ALERT_KIND_COLOR.breaking;
            const isRead = read.has(it.id);
            return (
              <div key={it.id} className="ggip-alert-row" data-kind={it.kind}
                style={{ padding: "7px 12px 7px 10px", borderTop: "1px solid var(--border-2)", borderLeft: `3px solid ${color}`, opacity: isRead ? 0.72 : 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 9.5, letterSpacing: "0.04em" }}>
                  <span style={{ color, fontWeight: 700 }}>{t(`kind.${it.kind}`)}</span>
                  <span style={{ color: LEVEL_COLOR[it.level] ?? "var(--text-3)", border: `1px solid ${LEVEL_COLOR[it.level] ?? "var(--border-2)"}`, padding: "0 4px", lineHeight: "13px" }}>
                    {t(it.level)} {it.priority}
                  </span>
                  <span style={{ color: "var(--text-3)" }}>{it.source_name || it.source}</span>
                  <span style={{ marginLeft: "auto", color: "var(--text-3)", fontFamily: "var(--font-mono)" }}>{ago(it.time_ts)}</span>
                </div>
                <div style={{ color: "var(--text-1)", fontWeight: isRead ? 400 : 600, margin: "2px 0" }}>{it.title}</div>
                {it.detail && <div style={{ fontSize: 10, color: "var(--text-3)" }}>{it.detail}</div>}
                <div style={{ display: "flex", gap: 8, marginTop: 3, fontSize: 10 }}>
                  {it.lat != null && it.lon != null && (
                    <button type="button" onClick={() => { useMapStore.getState().flyTo(it.lat as number, it.lon as number, 6); const n = new Set([...read, it.id]); setRead(n); writeSeen(n); }}
                      style={{ padding: 0, border: "none", background: "transparent", color, cursor: "pointer", fontSize: 10 }}>{t("locate")}</button>
                  )}
                  {it.url && <a href={it.url} target="_blank" rel="noopener noreferrer" style={{ color }}>{t("open")}</a>}
                  {!isDemo && (
                    <button type="button"
                      onClick={() => askAi(alertPrompt({ title: it.title, source_name: it.source_name, kind: it.kind, level: it.level, detail: it.detail, url: it.url }, language))}
                      style={{ display: "inline-flex", alignItems: "center", gap: 2, padding: 0, border: "none", background: "transparent", color: "var(--text-3)", cursor: "pointer", fontSize: 10 }}>
                      <AiIcon size={11} />{aiT("askAiButton")}
                    </button>
                  )}
                  {it.reasons?.length ? <span title={it.reasons.join("\n")} style={{ color: "var(--text-3)", cursor: "help" }}>{t("why")}</span> : null}
                </div>
              </div>
            );
          })}
          {notConfigured.length > 0 && (
            <div style={{ padding: "7px 12px", borderTop: "1px solid var(--border-2)", fontSize: 10, color: "var(--text-3)" }}>
              {t("sourcesOff", { list: notConfigured.join(" / ") })}
            </div>
          )}
          <AlertHeadlines ago={ago} />
        </div>
      )}
    </div>
  );
}
