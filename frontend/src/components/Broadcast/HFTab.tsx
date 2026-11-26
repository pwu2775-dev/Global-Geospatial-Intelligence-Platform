/**
 * 广电面板「短波」标签：KiwiSDR 全球短波接收站网络（约 800 台在线）。
 *
 * 流程：先选频率（速查表或手动输入）→ 再选接收站 → 在新标签页打开该站客户端并自动调谐。
 * KiwiSDR 音频经各站自身 WebSocket 客户端传输，无普通 HTTP 流，故不接入内置播放器。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import apiClient from "../../api/client";
import type { HFReceiver } from "../MapView/HFReceiverLayer";
import { useCatalog } from "../../i18n/catalog";
import { HF_UI } from "../../i18n/catalogs/visibleChrome";

interface BandItem { name: string; freq: number; mode: string; }
interface BandGroup { group: string; items: BandItem[]; }

const MODES = ["am", "usb", "lsb", "cw"];

/** KiwiSDR 调谐直达链接：?f=<频率kHz><模式> */
function tuneUrl(rx: HFReceiver, freq: number, mode: string) {
  return `${rx.url.replace(/\/$/, "")}/?f=${freq}${mode}`;
}

export default function HFTab() {
  const t = useCatalog(HF_UI, "hf");
  const [bands, setBands] = useState<BandGroup[]>([]);
  const [freq, setFreq] = useState(10000);
  const [mode, setMode] = useState("am");
  const [q, setQ] = useState("");
  const [availOnly, setAvailOnly] = useState(true);
  const [list, setList] = useState<HFReceiver[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    apiClient.get("/hf/bands").then((r) => setBands(r.data?.bands ?? [])).catch(() => {});
  }, []);

  // 检索接收站（输入防抖）
  useEffect(() => {
    const t = setTimeout(async () => {
      const id = ++seq.current;
      setLoading(true);
      try {
        const r = await apiClient.get("/hf/receivers", {
          params: { q: q.trim(), available_only: availOnly, limit: 400 },
        });
        if (id === seq.current) {
          setList(r.data?.receivers ?? []);
          setTotal(r.data?.total ?? 0);
        }
      } catch {
        if (id === seq.current) { setList([]); setTotal(0); }
      } finally {
        if (id === seq.current) setLoading(false);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [q, availOnly]);

  // 当前频率是否落在该站可收范围内
  const inBand = useMemo(() => (r: HFReceiver) =>
    freq >= (r.band_lo_khz ?? 0) && freq <= (r.band_hi_khz ?? 30000), [freq]);

  const pickPreset = (v: string) => {
    const [f, m] = v.split("|");
    if (f) setFreq(Number(f));
    if (m) setMode(m);
  };

  return (
    <>
      {/* 频率选择 */}
      <div className="section-label">{t("freq")}</div>
      <select onChange={(e) => pickPreset(e.target.value)} defaultValue=""
        style={{
          width: "100%", padding: "6px 8px", fontSize: 11, cursor: "pointer", marginBottom: 7,
          background: "var(--bg-2, #10161f)", color: "var(--text-1)", border: "1px solid var(--border-2)",
        }}>
        <option value="">{t("presets")}</option>
        {bands.map((g) => (
          <optgroup key={g.group} label={g.group}>
            {g.items.map((it) => (
              <option key={`${g.group}-${it.name}-${it.freq}`} value={`${it.freq}|${it.mode}`}>
                {it.name} — {it.freq} kHz {it.mode.toUpperCase()}
              </option>
            ))}
          </optgroup>
        ))}
      </select>

      <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
        <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 5 }}>
          <input type="number" value={freq} min={0} max={30000}
            onChange={(e) => setFreq(Math.max(0, Math.min(30000, Number(e.target.value) || 0)))}
            style={{
              width: "100%", padding: "6px 8px", fontSize: 11, fontFamily: "var(--font-mono)",
              background: "var(--bg-2, #10161f)", color: "var(--accent-hi)",
              border: "1px solid var(--border-2)", outline: "none",
            }} />
          <span style={{ fontSize: 9.5, color: "var(--text-3)", flexShrink: 0 }}>kHz</span>
        </div>
        <select value={mode} onChange={(e) => setMode(e.target.value)}
          style={{
            padding: "6px 8px", fontSize: 11, cursor: "pointer", fontFamily: "var(--font-mono)",
            background: "var(--bg-2, #10161f)", color: "var(--text-1)", border: "1px solid var(--border-2)",
          }}>
          {MODES.map((m) => <option key={m} value={m}>{m.toUpperCase()}</option>)}
        </select>
      </div>

      {/* 接收站检索 */}
      <div className="section-label" style={{ display: "flex", justifyContent: "space-between" }}>
        <span>{t("receivers")}</span>
        <span style={{ color: "var(--text-3)", fontFamily: "var(--font-mono)" }}>{list.length}/{total}</span>
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("filter")}
        style={{
          width: "100%", padding: "7px 9px", fontSize: 11, marginBottom: 6,
          background: "var(--bg-2, #10161f)", color: "var(--text-1)",
          border: "1px solid var(--border-2)", outline: "none",
        }} />
      <label style={{
        display: "flex", alignItems: "center", gap: 6, cursor: "pointer",
        fontSize: 10, color: "var(--text-2)", marginBottom: 8,
      }}>
        <input type="checkbox" checked={availOnly} onChange={(e) => setAvailOnly(e.target.checked)} />
        {t("available")}
      </label>

      {loading && <Hint text={t("loading")} />}
      {!loading && list.length === 0 && <Hint text={t("empty")} />}

      {list.slice(0, 200).map((r) => {
        const ok = inBand(r);
        return (
          <div key={r.id} onClick={() => window.open(tuneUrl(r, freq, mode), "_blank", "noopener")}
            title={t("openTitle", { name: r.loc || r.name, freq, mode: mode.toUpperCase() })}
            style={{
              display: "flex", alignItems: "center", gap: 9, padding: "7px 4px", cursor: "pointer",
              borderBottom: "1px solid var(--border-2)", opacity: r.full ? 0.5 : 1,
            }}>
            <span style={{
              width: 7, height: 7, borderRadius: "50%", flexShrink: 0,
              background: r.full ? "#5c5140" : "#ffb648",
            }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{
                fontSize: 11.5, color: "var(--text-1)", fontWeight: 600,
                whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
              }}>{r.loc || r.name}</div>
              <div style={{
                fontSize: 9, color: "var(--text-3)", marginTop: 1,
                whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
              }}>
                {[
                  r.antenna || null,
                  t("snr", { n: r.snr }),
                  !ok ? t("outOfBand", { freq }) : null,
                ].filter(Boolean).join(" · ")}
              </div>
            </div>
            <span style={{
              fontSize: 9.5, fontFamily: "var(--font-mono)", flexShrink: 0,
              color: r.full ? "var(--text-3)" : "var(--live, #44ff88)",
            }}>{r.users}/{r.users_max}</span>
            {/* 外链图标 */}
            <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="var(--text-2)"
              strokeWidth="1.4" style={{ flexShrink: 0 }}>
              <path d="M6 3 H3 v10 h10 V10 M10 2 h4 v4 M14 2 L7.5 8.5" />
            </svg>
          </div>
        );
      })}

      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, lineHeight: 1.6 }}>
        {t("footnote")}
      </div>
    </>
  );
}

const Hint = ({ text }: { text: string }) => (
  <div style={{ fontSize: 10, color: "var(--text-3)", padding: "8px 2px", lineHeight: 1.6 }}>{text}</div>
);
