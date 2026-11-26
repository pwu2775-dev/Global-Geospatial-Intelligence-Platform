/**
 * 侧栏「广播电视」面板：检索并收听/观看电台(Radio-Browser/Shoutcast)、
 * 电视直播(iptv-org + Free-TV)与短波接收站(KiwiSDR)。
 * 播放交由全局浮动播放器 <MediaPlayer />（点击即播，切换标签仍继续）。
 */

import { useEffect, useRef, useState } from "react";
import apiClient from "../../api/client";
import { useBroadcastStore, type NowPlaying } from "../../store/broadcastStore";
import type { RadioStation, TvChannel, TvCountry } from "../../types";
import HFTab from "./HFTab";
import { useCatalog } from "../../i18n/catalog";
import { BROADCAST_UI } from "../../i18n/catalogs/broadcastPanel";

type Mode = "radio" | "tv" | "hf";
type RadioError = { kind: "api"; text: string } | { kind: "timeout" } | { kind: "fail" };

const RADIO_COUNTRY_CODES = ["", "CN", "US", "GB", "JP", "DE", "FR", "RU", "KR"];

const wrap: React.CSSProperties = { overflowWrap: "anywhere", lineHeight: 1.4 };

export default function BroadcastPanel() {
  const t = useCatalog(BROADCAST_UI, "broadcastPanel");
  const [mode, setMode] = useState<Mode>("radio");

  return (
    <div>
      {/* 收藏夹（可展开） */}
      <FavoritesMenu />

      {/* 广播 / 电视 / 短波 切换 */}
      <div style={{ display: "flex", gap: 1, marginBottom: 12 }}>
        {(["radio", "tv", "hf"] as Mode[]).map((m) => (
          <button key={m} onClick={() => setMode(m)} style={{
            flex: 1, padding: "7px 6px", cursor: "pointer", fontSize: 11, fontWeight: mode === m ? 700 : 400,
            border: `1px solid ${mode === m ? "var(--accent)" : "var(--border-2)"}`,
            background: mode === m ? "var(--accent-dim)" : "transparent",
            color: mode === m ? "var(--accent-hi)" : "var(--text-2)",
            whiteSpace: "normal", lineHeight: 1.35, overflowWrap: "anywhere",
          }}>{t(`mode.${m}`)}</button>
        ))}
      </div>
      {mode === "radio" ? <RadioTab /> : mode === "tv" ? <TvTab /> : <HFTab />}
    </div>
  );
}

// ── 收藏夹（可展开菜单，置于面板顶部）────────────────────────────────────────
function FavoritesMenu() {
  const t = useCatalog(BROADCAST_UI, "broadcastPanel");
  const favorites = useBroadcastStore((s) => s.favorites);
  const play = useBroadcastStore((s) => s.play);
  const toggleFavorite = useBroadcastStore((s) => s.toggleFavorite);
  const nowUrl = useBroadcastStore((s) => s.now?.url);
  const [open, setOpen] = useState(true);

  return (
    <div style={{ marginBottom: 12, border: "1px solid var(--border-2)", borderRadius: 3 }}>
      <div onClick={() => setOpen((o) => !o)} style={{
        display: "flex", alignItems: "center", gap: 7, padding: "7px 9px", cursor: "pointer", userSelect: "none",
      }}>
        <svg width="9" height="9" viewBox="0 0 10 10" fill="none" stroke="var(--text-dim)" strokeWidth="1.4"
          style={{ transform: open ? "none" : "rotate(-90deg)", transition: "transform 0.12s", flexShrink: 0 }}>
          <path d="M2,3.5 L5,6.5 L8,3.5" />
        </svg>
        <svg width="12" height="12" viewBox="0 0 16 16" fill="var(--amber)" stroke="var(--amber)" strokeWidth="1">
          <path d="M8 1.7 L10 6 L14.5 6.3 L11 9.3 L12.2 13.8 L8 11.2 L3.8 13.8 L5 9.3 L1.5 6.3 L6 6 Z" />
        </svg>
        <span style={{ flex: 1, minWidth: 0, fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", color: "var(--text-2)", ...wrap }}>{t("favorites")}</span>
        <span style={{ fontSize: 9, color: "var(--text-3)", fontFamily: "var(--font-mono)" }}>{favorites.length}</span>
      </div>
      {open && (
        <div style={{ padding: "0 6px 6px" }}>
          {favorites.length === 0
            ? <div style={{ fontSize: 9.5, color: "var(--text-3)", padding: "4px 3px 6px", lineHeight: 1.6, overflowWrap: "anywhere" }}>
                {t("favoritesEmpty")}
              </div>
            : favorites.map((f) => (
              <MediaRow
                key={f.url}
                active={!!nowUrl && nowUrl === f.url}
                logo={f.favicon}
                title={f.name}
                sub={[f.kind === "tv" ? t("kindTv") : t("kindRadio"), f.meta].filter(Boolean).join(" · ")}
                fav
                square={f.kind === "tv"}
                onPlay={() => play(f)}
                onToggleFav={() => toggleFavorite(f)}
              />
            ))}
        </div>
      )}
    </div>
  );
}

// ── 电台 ──────────────────────────────────────────────────────────────────────
function RadioTab() {
  const t = useCatalog(BROADCAST_UI, "broadcastPanel");
  const play = useBroadcastStore((s) => s.play);
  const nowUrl = useBroadcastStore((s) => s.now?.url);
  const favorites = useBroadcastStore((s) => s.favorites);
  const toggleFavorite = useBroadcastStore((s) => s.toggleFavorite);
  const [q, setQ] = useState("");
  const [country, setCountry] = useState("");
  const [list, setList] = useState<RadioStation[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<RadioError | null>(null);
  const seq = useRef(0);
  const request = useRef<AbortController | null>(null);

  const load = async () => {
    const id = ++seq.current;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError(null);
    setList([]);
    try {
      const r = await apiClient.get("/broadcast/radio/search", {
        params: { q: q.trim(), country, limit: 80 },
        signal: controller.signal,
      });
      if (id === seq.current) setList(r.data?.stations ?? []);
    } catch (failure: any) {
      if (id === seq.current && !controller.signal.aborted) {
        const detail = failure?.response?.data?.detail;
        setError(typeof detail === "string" ? { kind: "api", text: detail } : failure?.code === "ECONNABORTED" ?
          { kind: "timeout" } : { kind: "fail" });
      }
    } finally {
      if (id === seq.current) setLoading(false);
    }
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [country]);
  useEffect(() => () => { ++seq.current; request.current?.abort(); }, []);

  const toNP = (s: RadioStation): NowPlaying => ({
    kind: "radio", name: s.name, url: s.url, needsResolve: s.needs_resolve,
    favicon: s.favicon, homepage: s.homepage,
    meta: [s.country, s.codec?.toUpperCase(), s.bitrate ? `${s.bitrate}kbps` : null].filter(Boolean).join(" · ") || null,
  });
  const favUrls = new Set(favorites.map((f) => f.url));

  return (
    <>
      <SearchRow value={q} onChange={setQ} onSubmit={load} placeholder={t("radioPlaceholder")} />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, margin: "8px 0 10px" }}>
        {RADIO_COUNTRY_CODES.map((code) => (
          <button key={code || "world"} onClick={() => setCountry(code)} style={{ ...chip(country === code), ...wrap }}>{t(code ? `country.${code}` : "country.world")}</button>
        ))}
      </div>
      {loading && <Hint text={t("searching")} />}
      {!loading && error && <div role="alert" style={{ fontSize: 11, color: "var(--text-2)", lineHeight: 1.7, overflowWrap: "anywhere" }}>
        <div>{error.kind === "api" ? error.text : error.kind === "timeout" ? t("radioTimeout") : t("radioFail")}</div>
        <button onClick={load} style={{ ...chip(false), marginTop: 8, ...wrap }}>{t("retry")}</button>
      </div>}
      {!loading && !error && list.length === 0 && <Hint text={t("radioEmpty")} />}
      <div>
        {list.map((s) => (
          <MediaRow
            key={s.uuid}
            active={!!nowUrl && nowUrl === s.url}
            logo={s.favicon}
            title={s.name}
            sub={[s.country, s.tags?.split(",").slice(0, 2).join(" / "), s.bitrate ? `${s.bitrate}kbps` : null].filter(Boolean).join(" · ")}
            fav={favUrls.has(s.url)}
            onPlay={() => play(toNP(s))}
            onToggleFav={() => toggleFavorite(toNP(s))}
          />
        ))}
      </div>
    </>
  );
}

// ── 电视 ──────────────────────────────────────────────────────────────────────
function TvTab() {
  const t = useCatalog(BROADCAST_UI, "broadcastPanel");
  const play = useBroadcastStore((s) => s.play);
  const nowUrl = useBroadcastStore((s) => s.now?.url);
  const favorites = useBroadcastStore((s) => s.favorites);
  const toggleFavorite = useBroadcastStore((s) => s.toggleFavorite);
  const [countries, setCountries] = useState<TvCountry[]>([]);
  const [code, setCode] = useState("");
  const [q, setQ] = useState("");
  const [list, setList] = useState<TvChannel[]>([]);
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    apiClient.get("/broadcast/tv/countries").then((r) => setCountries(r.data?.countries ?? [])).catch(() => {});
  }, []);

  const loadByCountry = async (c: string) => {
    const id = ++seq.current; setLoading(true); setQ("");
    try {
      const r = await apiClient.get("/broadcast/tv/bycountry", { params: { code: c, limit: 300 } });
      if (id === seq.current) setList(r.data?.channels ?? []);
    } catch { if (id === seq.current) setList([]); }
    finally { if (id === seq.current) setLoading(false); }
  };

  const search = async () => {
    if (!q.trim()) { if (code) loadByCountry(code); return; }
    const id = ++seq.current; setLoading(true);
    try {
      const r = await apiClient.get("/broadcast/tv/search", { params: { q: q.trim(), limit: 120 } });
      if (id === seq.current) setList(r.data?.channels ?? []);
    } catch { if (id === seq.current) setList([]); }
    finally { if (id === seq.current) setLoading(false); }
  };

  const toNP = (c: TvChannel): NowPlaying => ({
    kind: "tv", name: c.name, url: c.url, favicon: c.logo,
    meta: (c.categories ?? []).slice(0, 2).join(" / ") || c.country || null,
  });
  const favUrls = new Set(favorites.map((f) => f.url));

  return (
    <>
      <SearchRow value={q} onChange={setQ} onSubmit={search} placeholder={t("tvPlaceholder")} />
      <div style={{ margin: "8px 0 10px" }}>
        <select value={code} onChange={(e) => { setCode(e.target.value); if (e.target.value) loadByCountry(e.target.value); }}
          style={{
            width: "100%", padding: "6px 8px", fontSize: 11, cursor: "pointer",
            background: "var(--bg-2, #10161f)", color: "var(--text-1)", border: "1px solid var(--border-2)",
          }}>
          <option value="">{t("tvCountryPlaceholder")}</option>
          {countries.map((c) => (
            <option key={c.code} value={c.code}>{c.flag ? c.flag + " " : ""}{c.name}{t("countParen", { n: c.count })}</option>
          ))}
        </select>
      </div>
      {loading && <Hint text={t("tvLoading")} />}
      {!loading && list.length === 0 && <Hint text={t("tvEmpty")} />}
      <div>
        {list.map((c) => (
          <MediaRow
            key={c.id}
            active={!!nowUrl && nowUrl === c.url}
            logo={c.logo}
            title={c.name}
            sub={[
              (c.categories ?? []).slice(0, 2).join(" / "),
              c.source === "free-tv" ? "Free-TV" : null,
              c.restricted ? t("restricted") : null,
            ].filter(Boolean).join(" · ")}
            fav={favUrls.has(c.url)}
            onPlay={() => play(toNP(c))}
            onToggleFav={() => toggleFavorite(toNP(c))}
            square
          />
        ))}
      </div>
    </>
  );
}

// ── 复用小组件 ────────────────────────────────────────────────────────────────
function SearchRow({ value, onChange, onSubmit, placeholder }: {
  value: string; onChange: (v: string) => void; onSubmit: () => void; placeholder: string;
}) {
  const t = useCatalog(BROADCAST_UI, "broadcastPanel");
  return (
    <div style={{ display: "flex", gap: 6 }}>
      <input
        value={value} onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") onSubmit(); }}
        placeholder={placeholder}
        style={{
          flex: 1, padding: "7px 9px", fontSize: 11, background: "var(--bg-2, #10161f)",
          color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none",
        }}
      />
      <button onClick={onSubmit} title={t("search")} style={{
        padding: "0 11px", cursor: "pointer", background: "var(--accent-dim)",
        border: "1px solid var(--accent)", color: "var(--accent-hi)",
      }}>
        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="7" cy="7" r="5" /><path d="M11 11 L14 14" /></svg>
      </button>
    </div>
  );
}

function MediaRow({ active, logo, title, sub, onPlay, onToggleFav, fav, square }: {
  active: boolean; logo?: string | null; title: string; sub?: string;
  onPlay: () => void; onToggleFav?: () => void; fav?: boolean; square?: boolean;
}) {
  const t = useCatalog(BROADCAST_UI, "broadcastPanel");
  return (
    <div onClick={onPlay} style={{
      display: "flex", alignItems: "center", gap: 9, padding: "7px 4px", cursor: "pointer",
      borderBottom: "1px solid var(--border-2)", background: active ? "var(--accent-dim)" : "transparent",
    }}>
      <div style={{
        width: 28, height: 28, flexShrink: 0, borderRadius: square ? 2 : "50%", overflow: "hidden",
        background: "var(--bg-2, #10161f)", display: "flex", alignItems: "center", justifyContent: "center",
      }}>
        {logo
          ? <img src={logo} alt="" width={28} height={28} style={{ objectFit: "cover" }}
              onError={(e) => { (e.target as HTMLImageElement).style.visibility = "hidden"; }} />
          : <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="var(--text-3)" strokeWidth="1.2"><circle cx="8" cy="8" r="6" /></svg>}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 11.5, color: active ? "var(--accent-hi)" : "var(--text-1)", fontWeight: active ? 700 : 500, ...wrap }}>{title}</div>
        {sub && <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 1, ...wrap }}>{sub}</div>}
      </div>
      {/* 收藏（星标） */}
      {onToggleFav && (
        <button onClick={(e) => { e.stopPropagation(); onToggleFav(); }} title={fav ? t("favOn") : t("favOff")}
          style={{ flexShrink: 0, background: "transparent", border: "none", cursor: "pointer", padding: 2,
            color: fav ? "var(--amber)" : "var(--text-3)", display: "flex" }}>
          <svg width="14" height="14" viewBox="0 0 16 16" fill={fav ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.2">
            <path d="M8 1.7 L10 6 L14.5 6.3 L11 9.3 L12.2 13.8 L8 11.2 L3.8 13.8 L5 9.3 L1.5 6.3 L6 6 Z" />
          </svg>
        </button>
      )}
      <svg width="15" height="15" viewBox="0 0 16 16" fill={active ? "var(--live, #44ff88)" : "var(--text-2)"} style={{ flexShrink: 0 }}>
        <path d="M4 2 L13 8 L4 14 Z" />
      </svg>
    </div>
  );
}

const Hint = ({ text }: { text: string }) => (
  <div style={{ fontSize: 10, color: "var(--text-3)", padding: "10px 2px", lineHeight: 1.6, overflowWrap: "anywhere" }}>{text}</div>
);

const chip = (active: boolean): React.CSSProperties => ({
  fontSize: 10, padding: "2px 8px", cursor: "pointer",
  border: `1px solid ${active ? "var(--accent)" : "var(--border-2)"}`,
  background: active ? "var(--accent-dim)" : "transparent",
  color: active ? "var(--accent-hi)" : "var(--text-3)",
});
