/**
 * 侧栏「航班」页的 ATC 板块：
 *  - 输入机场 ICAO(如 KJFK/EGLL) → 列出 LiveATC 实时音频频道，点击收听(经全局播放器)。
 *  - VATSIM 在线管制席位(呼号/频率/席位/ATIS 文本)，支持搜索。
 */

import { useEffect, useRef, useState } from "react";
import apiClient from "../../api/client";
import { useBroadcastStore } from "../../store/broadcastStore";
import { usePolling } from "../../hooks/usePolling";
import { formatNumber, useLanguage } from "../../i18n";
import { useCatalog } from "../../i18n/catalog";
import { TRANSPORT_NAV_TEXT } from "../../i18n/catalogs/transportNav";

interface Feed { mount: string; position: string; name: string; url: string; }
interface Pos { callsign: string; frequency: string; label: string; name: string; atis: string; kind: string; facility?: number; }

const FACILITY_KEYS = ["atc.fac.0", "atc.fac.1", "atc.fac.2", "atc.position.gnd", "atc.position.twr", "atc.fac.5", "atc.position.ctr"];

export default function ATCPanel() {
  const language = useLanguage();
  const t = useCatalog(TRANSPORT_NAV_TEXT, "transportNav");
  const feedName = (feed: Feed) => {
    const id = `atc.position.${feed.position === "clnc" ? "del" : feed.position}`;
    return TRANSPORT_NAV_TEXT[id] ? t(id) : feed.name;
  };
  const play = useBroadcastStore((s) => s.play);
  const nowUrl = useBroadcastStore((s) => s.now?.url);
  const [q, setQ] = useState("");
  const [icao, setIcao] = useState("");
  const [feeds, setFeeds] = useState<Feed[] | null>(null);
  const [positions, setPositions] = useState<Pos[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [tryCs, setTryCs] = useState<string | null>(null);
  const [noAudio, setNoAudio] = useState<Set<string>>(new Set());
  const seq = useRef(0);

  // 点击 VATSIM 席位 → 解析呼号中的机场 ICAO + 席位，尝试经 LiveATC 收听；无音频则展开 ATIS 文本
  const tryPlayPos = async (p: Pos) => {
    const parts = (p.callsign || "").split("_");
    const ic = parts[0] || "";
    const suf = (parts[parts.length - 1] || "").toLowerCase();
    if (!/^[A-Za-z0-9]{3,4}$/.test(ic)) { setExpanded((e) => (e === p.callsign ? null : p.callsign)); return; }
    setTryCs(p.callsign);
    try {
      const r = await apiClient.get("/atc/airport", { params: { icao: ic } });
      const fs: Feed[] = r.data?.feeds ?? [];
      const feed = fs.find((f) => f.position === suf)
        || fs.find((f) => ["twr", "gnd", "app", "atis"].includes(f.position)) || fs[0];
      if (feed) {
        play({ kind: "radio", name: `${ic.toUpperCase()} · ${feedName(feed)}`, url: feed.url, meta: `LiveATC · ${feedName(feed)}` });
      } else {
        setNoAudio((s) => new Set(s).add(p.callsign));
        if (p.atis) setExpanded(p.callsign);
      }
    } catch {
      setNoAudio((s) => new Set(s).add(p.callsign));
    } finally {
      setTryCs(null);
    }
  };

  const run = async (query: string) => {
    const id = ++seq.current;
    setLoading(true);
    const isIcao = /^[A-Za-z0-9]{3,4}$/.test(query);
    setIcao(isIcao ? query.toUpperCase() : "");
    try {
      const [vat, ap] = await Promise.all([
        apiClient.get("/atc/vatsim", { params: { q: query } }),
        isIcao ? apiClient.get("/atc/airport", { params: { icao: query } }) : Promise.resolve(null),
      ]);
      if (id !== seq.current) return;
      setPositions(vat.data?.positions ?? []);
      setTotal(vat.data?.total ?? 0);
      setFeeds(ap ? (ap.data?.feeds ?? []) : null);
    } catch {
      if (id === seq.current) { setPositions([]); setFeeds(null); }
    } finally {
      if (id === seq.current) setLoading(false);
    }
  };

  // 输入防抖
  useEffect(() => { const t = setTimeout(() => run(q.trim()), 400); return () => clearTimeout(t); /* eslint-disable-next-line */ }, [q]);
  // 空闲时每 30s 刷新在线席位
  usePolling(() => { if (!q.trim()) run(""); }, 30000, { immediate: false });

  const playFeed = (f: Feed) => play({
    kind: "radio", name: `${icao} · ${feedName(f)}`, url: f.url, meta: `LiveATC · ${feedName(f)}`,
  });

  return (
    <div style={{ marginTop: 20 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 8, paddingBottom: 6, borderBottom: "1px solid var(--border)" }}>
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="var(--accent-hi)" strokeWidth="1.3">
          <path d="M3 9 V7 a5 5 0 0 1 10 0 V9 M2.5 9 h1.5 v3 h-1.5 a0.6 0.6 0 0 1 -0.6 -0.6 v-1.8 a0.6 0.6 0 0 1 0.6 -0.6 Z M13.5 9 h-1.5 v3 h1 a1.4 1.4 0 0 0 1.4 -1.4 M8 12 v1.5 a1.2 1.2 0 0 1 -1.2 1.2 H5.5" />
        </svg>
        <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", color: "var(--text-1)" }}>{t("atc.title")}</span>
      </div>

      <div style={{ display: "flex", gap: 6 }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("atc.query")} aria-label={t("atc.query")}
          style={{ flex: 1, minWidth: 0, padding: "7px 9px", fontSize: 11, background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none" }} />
      </div>
      {loading && <Hint text={t("atc.searching")} />}

      {/* LiveATC 机场实时音频 */}
      {feeds !== null && (
        <>
          <div className="section-label" style={{ marginTop: 12 }}>{t("atc.live")} {icao ? `(${icao})` : ""}</div>
          {feeds.length === 0
            ? <Hint text={t("atc.noFeeds")} />
            : feeds.map((f) => {
              const active = nowUrl === f.url;
              return (
                <div key={f.mount} onClick={() => playFeed(f)} style={{
                  display: "flex", alignItems: "center", gap: 9, padding: "7px 3px", cursor: "pointer",
                  borderBottom: "1px solid var(--border-2)", background: active ? "var(--accent-dim)" : "transparent",
                }}>
                  <span style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--live, #44ff88)", flexShrink: 0 }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 11.5, color: active ? "var(--accent-hi)" : "var(--text-1)", fontWeight: active ? 700 : 600 }}>{feedName(f)}</div>
                    <div style={{ fontSize: 9, color: "var(--text-3)", fontFamily: "var(--font-mono)" }}>{f.mount}</div>
                  </div>
                  <svg width="15" height="15" viewBox="0 0 16 16" fill={active ? "var(--live, #44ff88)" : "var(--text-2)"} style={{ flexShrink: 0 }}><path d="M4 2 L13 8 L4 14 Z" /></svg>
                </div>
              );
            })}
        </>
      )}

      {/* VATSIM 在线管制席位 */}
      <div className="section-label" style={{ marginTop: 14, display: "flex", justifyContent: "space-between" }}>
        <span>{t("atc.vatsim")}</span>
        <span style={{ color: "var(--text-3)", fontFamily: "var(--font-mono)" }}>{formatNumber(positions.length, language)}/{formatNumber(total, language)}</span>
      </div>
      {positions.length === 0 && !loading && <Hint text={t("atc.empty")} />}
      {positions.map((p) => {
        const open = expanded === p.callsign;
        const trying = tryCs === p.callsign;
        const na = noAudio.has(p.callsign);
        const facility = p.facility == null ? undefined : FACILITY_KEYS[p.facility];
        const active = nowUrl && nowUrl.includes(`/${(p.callsign.split("_")[0] || "").toLowerCase()}_`);
        return (
          <div key={p.callsign} style={{ borderBottom: "1px solid var(--border-2)" }}>
            <div onClick={() => tryPlayPos(p)} title={t("atc.listen")} style={{
              display: "flex", alignItems: "center", gap: 8, padding: "6px 3px", cursor: "pointer",
              background: active ? "var(--accent-dim)" : "transparent",
            }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 11.5, color: "var(--text-1)", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {p.callsign} <span style={{ color: "var(--text-3)", fontWeight: 400 }}>· {facility ? t(facility) : p.label}</span>
                </div>
                <div style={{ fontSize: 9, color: na ? "var(--text-faint, #666)" : "var(--text-3)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {trying ? t("atc.check") : na ? t("atc.noAudio") : (p.name || "")}
                </div>
              </div>
              {p.frequency && <span style={{ fontSize: 10, fontFamily: "var(--font-mono)", color: "var(--accent-hi)", flexShrink: 0 }}>{p.frequency}</span>}
              {/* 播放图标 */}
              <svg width="13" height="13" viewBox="0 0 16 16" fill="var(--text-2)" style={{ flexShrink: 0 }}><path d="M4 2 L13 8 L4 14 Z" /></svg>
              {/* ATIS 展开(独立点击) */}
              {p.atis && (
                <button type="button" aria-expanded={open} onClick={(e) => { e.stopPropagation(); setExpanded(open ? null : p.callsign); }} title={t(open ? "atc.collapse" : "atc.expand")}
                  style={{ background: "transparent", border: "none", cursor: "pointer", padding: 2, display: "flex", flexShrink: 0 }}>
                  <svg width="9" height="9" viewBox="0 0 10 10" fill="none" stroke="var(--text-dim)" strokeWidth="1.4"
                    style={{ transform: open ? "none" : "rotate(-90deg)", transition: "transform 0.12s" }}><path d="M2,3.5 L5,6.5 L8,3.5" /></svg>
                </button>
              )}
            </div>
            {open && p.atis && (
              <div style={{ fontSize: 10, color: "var(--text-2)", lineHeight: 1.6, padding: "2px 3px 8px", whiteSpace: "pre-wrap", fontFamily: "var(--font-mono)" }}>{p.atis}</div>
            )}
          </div>
        );
      })}

      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, lineHeight: 1.6 }}>
        {t("atc.description")}
      </div>
    </div>
  );
}

const Hint = ({ text }: { text: string }) => (
  <div style={{ fontSize: 10, color: "var(--text-3)", padding: "8px 2px", lineHeight: 1.6 }}>{text}</div>
);
