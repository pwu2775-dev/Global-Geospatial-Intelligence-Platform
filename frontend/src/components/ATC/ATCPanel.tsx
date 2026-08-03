/**
 * 侧栏「航班」页的 ATC 板块：
 *  - 输入机场 ICAO(如 KJFK/EGLL) → 列出 LiveATC 实时音频频道，点击收听(经全局播放器)。
 *  - VATSIM 在线管制席位(呼号/频率/席位/ATIS 文本)，支持搜索。
 */

import { useEffect, useRef, useState } from "react";
import apiClient from "../../api/client";
import { useBroadcastStore } from "../../store/broadcastStore";

interface Feed { mount: string; position: string; name: string; url: string; }
interface Pos { callsign: string; frequency: string; label: string; name: string; atis: string; kind: string; }

export default function ATCPanel() {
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
        play({ kind: "radio", name: `${ic.toUpperCase()} · ${feed.name}`, url: feed.url, meta: `LiveATC · ${feed.name}` });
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
  useEffect(() => { const t = setInterval(() => { if (!q.trim()) run(""); }, 30000); return () => clearInterval(t); /* eslint-disable-next-line */ }, [q]);

  const playFeed = (f: Feed) => play({
    kind: "radio", name: `${icao} · ${f.name}`, url: f.url, meta: `LiveATC · ${f.name}`,
  });

  return (
    <div style={{ marginTop: 20 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 8, paddingBottom: 6, borderBottom: "1px solid var(--border)" }}>
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="var(--accent-hi)" strokeWidth="1.3">
          <path d="M3 9 V7 a5 5 0 0 1 10 0 V9 M2.5 9 h1.5 v3 h-1.5 a0.6 0.6 0 0 1 -0.6 -0.6 v-1.8 a0.6 0.6 0 0 1 0.6 -0.6 Z M13.5 9 h-1.5 v3 h1 a1.4 1.4 0 0 0 1.4 -1.4 M8 12 v1.5 a1.2 1.2 0 0 1 -1.2 1.2 H5.5" />
        </svg>
        <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", color: "var(--text-1)" }}>空中交通管制 ATC</span>
      </div>

      <div style={{ display: "flex", gap: 6 }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="机场ICAO / 呼号 / 频率…"
          style={{ flex: 1, padding: "7px 9px", fontSize: 11, background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none" }} />
      </div>
      {loading && <Hint text="检索中…" />}

      {/* LiveATC 机场实时音频 */}
      {feeds !== null && (
        <>
          <div className="section-label" style={{ marginTop: 12 }}>机场实时音频 · LiveATC {icao ? `(${icao})` : ""}</div>
          {feeds.length === 0
            ? <Hint text="该机场暂无 LiveATC 在线音频（多为美国及部分主要机场覆盖）。" />
            : feeds.map((f) => {
              const active = nowUrl === f.url;
              return (
                <div key={f.mount} onClick={() => playFeed(f)} style={{
                  display: "flex", alignItems: "center", gap: 9, padding: "7px 3px", cursor: "pointer",
                  borderBottom: "1px solid var(--border-2)", background: active ? "var(--accent-dim)" : "transparent",
                }}>
                  <span style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--live, #44ff88)", flexShrink: 0 }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 11.5, color: active ? "var(--accent-hi)" : "var(--text-1)", fontWeight: active ? 700 : 600 }}>{f.name}</div>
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
        <span>在线管制席位 · VATSIM</span>
        <span style={{ color: "var(--text-3)", fontFamily: "var(--font-mono)" }}>{positions.length}/{total}</span>
      </div>
      {positions.length === 0 && !loading && <Hint text="无匹配的在线席位。" />}
      {positions.map((p) => {
        const open = expanded === p.callsign;
        const trying = tryCs === p.callsign;
        const na = noAudio.has(p.callsign);
        const active = nowUrl && nowUrl.includes(`/${(p.callsign.split("_")[0] || "").toLowerCase()}_`);
        return (
          <div key={p.callsign} style={{ borderBottom: "1px solid var(--border-2)" }}>
            <div onClick={() => tryPlayPos(p)} title="点击尝试经 LiveATC 收听该机场" style={{
              display: "flex", alignItems: "center", gap: 8, padding: "6px 3px", cursor: "pointer",
              background: active ? "var(--accent-dim)" : "transparent",
            }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 11.5, color: "var(--text-1)", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {p.callsign} <span style={{ color: "var(--text-3)", fontWeight: 400 }}>· {p.label}</span>
                </div>
                <div style={{ fontSize: 9, color: na ? "var(--text-faint, #666)" : "var(--text-3)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {trying ? "试听中…（探测 LiveATC）" : na ? "无 LiveATC 音频 · 仅文本/ATIS" : (p.name || "")}
                </div>
              </div>
              {p.frequency && <span style={{ fontSize: 10, fontFamily: "var(--font-mono)", color: "var(--accent-hi)", flexShrink: 0 }}>{p.frequency}</span>}
              {/* 播放图标 */}
              <svg width="13" height="13" viewBox="0 0 16 16" fill="var(--text-2)" style={{ flexShrink: 0 }}><path d="M4 2 L13 8 L4 14 Z" /></svg>
              {/* ATIS 展开(独立点击) */}
              {p.atis && (
                <button onClick={(e) => { e.stopPropagation(); setExpanded(open ? null : p.callsign); }} title="展开 ATIS 文本"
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
        点击席位会尝试经 LiveATC 收听该机场(以美国及主要机场覆盖为主)；无音频的席位仅提供频率与 ATIS 文本(展开▸)。
      </div>
    </div>
  );
}

const Hint = ({ text }: { text: string }) => (
  <div style={{ fontSize: 10, color: "var(--text-3)", padding: "8px 2px", lineHeight: 1.6 }}>{text}</div>
);
