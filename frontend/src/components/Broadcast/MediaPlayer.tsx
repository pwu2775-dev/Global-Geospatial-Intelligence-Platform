/**
 * 全局浮动播放器（电台音频 / 电视 HLS 视频）——切换标签/浏览地图时持续播放。
 * 电视流多为 HLS(.m3u8)，用 hls.js 播放（Safari 走原生）；.pls 等播放列表先经后端解析为直连。
 * 可自由拖动位置、拖角改变大小（带最小/最大限制）；右上角图钉锁定位置与大小。
 */

import { useEffect, useRef, useState } from "react";
import type Hls from "hls.js";
import {
  useBroadcastStore, PLAYER_MIN_W, PLAYER_MIN_H, PLAYER_MAX_W, PLAYER_MAX_H,
} from "../../store/broadcastStore";
import apiClient from "../../api/client";
import { resolveUnlessCancelled } from "../../utils/asyncCancellation";
import { useCatalog, textOf } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6C_BROADCAST } from "../../i18n/catalogs/p6cBroadcast";
import { BROADCAST_UI } from "../../i18n/catalogs/broadcastPanel";
import { P6A_LAYOUT } from "../../i18n/catalogs/p6aLayout";
import { EVACUATION_PANEL_TEXT } from "../../i18n/catalogs/evacuationPanelUi";
import { toCssPx, viewportW, viewportH } from "../../utils/pageZoom";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export default function MediaPlayer() {
  const t = useCatalog(P6C_BROADCAST, "p6cBroadcast");
  const broadcastText = useCatalog(BROADCAST_UI, "broadcastPanel");
  const layout = useCatalog(P6A_LAYOUT, "p6aLayout");
  const simText = useCatalog(EVACUATION_PANEL_TEXT, "evacuationPanelUi");
  const now = useBroadcastStore((s) => s.now);
  const stop = useBroadcastStore((s) => s.stop);
  const volume = useBroadcastStore((s) => s.volume);
  const muted = useBroadcastStore((s) => s.muted);
  const setVolume = useBroadcastStore((s) => s.setVolume);
  const toggleMute = useBroadcastStore((s) => s.toggleMute);
  const toggleFavorite = useBroadcastStore((s) => s.toggleFavorite);
  const favorites = useBroadcastStore((s) => s.favorites);
  const { playerX, playerY, playerW, playerH, pinned } = useBroadcastStore();
  const setPlayerPos = useBroadcastStore((s) => s.setPlayerPos);
  const setPlayerSize = useBroadcastStore((s) => s.setPlayerSize);
  const togglePin = useBroadcastStore((s) => s.togglePin);

  const mediaRef = useRef<HTMLMediaElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<"loading" | "playing" | "paused" | "error">("loading");
  const [errMsg, setErrMsg] = useState<string>("");
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const [tl, setTl] = useState({ cur: 0, start: 0, end: 0, seekable: false });

  // 监听舞台尺寸 → 电台台标/文字随窗口大小自适应
  useEffect(() => {
    const elx = stageRef.current;
    if (!elx || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const cr = entries[0]?.contentRect;
      if (cr) setStage({ w: cr.width, h: cr.height });
    });
    ro.observe(elx);
    return () => ro.disconnect();
  }, [now]);

  // 加载/切换节目 → 建立播放（HLS 或直连）
  useEffect(() => {
    const el = mediaRef.current;
    if (!el || !now) return;
    let hls: Hls | null = null;
    let cancelled = false;
    setStatus("loading");
    setErrMsg("");

    const setup = async () => {
      let url = now.url;
      if (now.needsResolve) {
        try {
          const r = await apiClient.get("/broadcast/stream/resolve", { params: { url: now.url } });
          if (r.data?.url) url = r.data.url;
        } catch { /* 用原地址兜底 */ }
      }
      if (cancelled || !url) { if (!url) { setStatus("error"); setErrMsg(textOf(currentLanguage(), P6C_BROADCAST.noStreamUrl, "p6cBroadcast", "noStreamUrl")); } return; }

      // HLS(.m3u8) 无论电台/电视都走 hls.js（部分电台如 BBC 也是 HLS 音频流）
      const isHls = /\.m3u8(\?|$)/i.test(url);
      if (isHls) {
        try {
          const HlsMod = await resolveUnlessCancelled(
            import("hls.js").then((mod) => mod.default),
            () => cancelled,
          );
          if (!HlsMod) return;
          if (HlsMod.isSupported()) {
            hls = new HlsMod({ lowLatencyMode: false, enableWorker: true, maxBufferLength: 20 });
            hls.loadSource(url);
            hls.attachMedia(el);   // 可挂载到 <audio> 或 <video>
            hls.on(HlsMod.Events.MANIFEST_PARSED, () => { if (!cancelled) el.play().catch(() => {}); });
            hls.on(HlsMod.Events.ERROR, (_e, data) => {
              if (data.fatal) {
                setStatus("error");
                setErrMsg(now.kind === "tv"
                  ? textOf(currentLanguage(), P6C_BROADCAST.videoLoadFailed, "p6cBroadcast", "videoLoadFailed")
                  : textOf(currentLanguage(), P6C_BROADCAST.audioLoadFailed, "p6cBroadcast", "audioLoadFailed"));
              }
            });
          } else if (el.canPlayType("application/vnd.apple.mpegurl")) {
            el.src = url; el.play().catch(() => {});
          } else {
            setStatus("error"); setErrMsg(textOf(currentLanguage(), P6C_BROADCAST.hlsUnsupported, "p6cBroadcast", "hlsUnsupported"));
          }
        } catch {
          setStatus("error"); setErrMsg(textOf(currentLanguage(), P6C_BROADCAST.playerInitFailed, "p6cBroadcast", "playerInitFailed"));
        }
      } else {
        el.src = url;
        el.play().catch(() => { /* 自动播放可能被浏览器拦截，用户可手动点击 */ });
      }
    };
    setup();

    return () => {
      cancelled = true;
      if (hls) hls.destroy();
      try { el.pause(); el.removeAttribute("src"); el.load(); } catch { /* */ }
    };
  }, [now]);

  // 同步音量/静音
  useEffect(() => {
    const el = mediaRef.current;
    if (!el) return;
    el.volume = volume;
    el.muted = muted;
  }, [volume, muted, now]);

  // 播放时间线：直播用 seekable 窗口（右端=直播边缘），无 DVR 则为纯直播
  useEffect(() => {
    if (!now) return;
    const tick = () => {
      const el = mediaRef.current;
      if (!el) return;
      let start = 0, end = 0, seekable = false;
      try {
        if (el.seekable && el.seekable.length) {
          start = el.seekable.start(0);
          end = el.seekable.end(el.seekable.length - 1);
          seekable = isFinite(end) && (end - start) > 6;
        }
      } catch { /* */ }
      if ((!isFinite(end) || end === 0) && isFinite(el.duration) && el.duration > 0) {
        start = 0; end = el.duration; seekable = el.duration > 6;
      }
      setTl({ cur: el.currentTime || 0, start, end, seekable });
    };
    tick();
    // 音频在后台仍继续播放，但这个 400ms 的进度刷新此时无人可见，暂停以省 CPU；
    // 回到前台立即补一次，进度条不会停在旧值。
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") tick();
    }, 400);
    const onVis = () => { if (document.visibilityState === "visible") tick(); };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [now]);

  if (!now) return null;

  const isTv = now.kind === "tv";
  const fav = favorites.some((f) => f.url === now.url);
  const w = clamp(playerW, PLAYER_MIN_W, PLAYER_MAX_W);
  const h = clamp(playerH, PLAYER_MIN_H, PLAYER_MAX_H);
  const vw = typeof window !== "undefined" ? viewportW() : 1280;
  const vh = typeof window !== "undefined" ? viewportH() : 720;
  const x = clamp(playerX ?? 64, 0, Math.max(0, vw - w));
  const y = clamp(playerY ?? Math.max(8, vh - h - 56), 0, Math.max(0, vh - h));

  const el = mediaRef.current;
  const togglePlay = () => {
    if (!el) return;
    if (el.paused) el.play().catch(() => {});
    else el.pause();
  };

  // 时间线派生量
  const dur = tl.end - tl.start;
  const frac = tl.seekable && dur > 0 ? clamp((tl.cur - tl.start) / dur, 0, 1) : 1;
  const atLive = !tl.seekable || tl.end - tl.cur < 4;
  const seekAt = (clientX: number, track: HTMLElement) => {
    if (!tl.seekable || !el) return;
    const r = track.getBoundingClientRect();
    el.currentTime = tl.start + clamp((clientX - r.left) / r.width, 0, 1) * dur;
  };
  const onTimelineDown = (e: React.MouseEvent) => {
    if (!tl.seekable) return;
    const track = e.currentTarget as HTMLElement;
    seekAt(e.clientX, track);
    const move = (ev: MouseEvent) => seekAt(ev.clientX, track);
    const up = () => { window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up); };
    window.addEventListener("mousemove", move); window.addEventListener("mouseup", up);
  };
  const goLive = () => { if (el && tl.end) el.currentTime = Math.max(tl.start, tl.end - 0.5); };
  const fmt = (s: number) => {
    if (!isFinite(s) || s < 0) return "0:00";
    const m = Math.floor(s / 60), ss = Math.floor(s % 60);
    return `${m}:${ss < 10 ? "0" : ""}${ss}`;
  };

  // 拖动整窗
  const startDrag = (e: React.MouseEvent) => {
    if (pinned) return;
    e.preventDefault();
    const sx = e.clientX, sy = e.clientY, ox = x, oy = y;
    const move = (ev: MouseEvent) => {
      setPlayerPos(
        clamp(ox + toCssPx(ev.clientX - sx), 0, Math.max(0, viewportW() - w)),
        clamp(oy + toCssPx(ev.clientY - sy), 0, Math.max(0, viewportH() - h)),
      );
    };
    const up = () => { window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up); };
    window.addEventListener("mousemove", move); window.addEventListener("mouseup", up);
  };

  // 拖右下角改变大小（带最小/最大 + 视口限制）
  const startResize = (e: React.MouseEvent) => {
    if (pinned) return;
    e.preventDefault(); e.stopPropagation();
    const sx = e.clientX, sy = e.clientY, ow = w, oh = h;
    const move = (ev: MouseEvent) => {
      const maxW = Math.min(PLAYER_MAX_W, viewportW() - x);
      const maxH = Math.min(PLAYER_MAX_H, viewportH() - y);
      setPlayerSize(
        clamp(ow + toCssPx(ev.clientX - sx), PLAYER_MIN_W, maxW),
        clamp(oh + toCssPx(ev.clientY - sy), PLAYER_MIN_H, maxH),
      );
    };
    const up = () => { window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up); };
    window.addEventListener("mousemove", move); window.addEventListener("mouseup", up);
  };

  const stopBubble = (e: React.MouseEvent) => e.stopPropagation();

  return (
    <div style={{
      position: "absolute", left: x, top: y, width: w, height: h, zIndex: 40,
      background: "var(--bg-1)", border: "1px solid var(--border-strong, var(--border))",
      borderRadius: 4, boxShadow: "var(--shadow)", backdropFilter: "blur(14px)",
      overflow: "hidden", display: "flex", flexDirection: "column",
      fontFamily: '"JetBrains Mono", "Cascadia Code", "Consolas", monospace',
    }}>
      {/* 顶部标题栏（拖动手柄）+ 图钉 / 关闭 */}
      <div
        onMouseDown={startDrag}
        style={{
          display: "flex", alignItems: "center", gap: 7, padding: "6px 8px", flexShrink: 0,
          borderBottom: "1px solid var(--border-2, var(--border))",
          cursor: pinned ? "default" : "move", userSelect: "none",
          background: "var(--overlay-light)",
        }}
      >
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke={isTv ? "var(--info)" : "var(--live)"} strokeWidth="1.3" style={{ flexShrink: 0 }}>
          {isTv
            ? <><rect x="1.5" y="3" width="13" height="9" rx="1" /><path d="M6 14.5 L10 14.5" /></>
            : <><circle cx="8" cy="9" r="4.5" /><path d="M8 4.5 L13 2" /></>}
        </svg>
        <span style={{ flex: 1, minWidth: 0, fontSize: 11, color: "var(--text-1)", fontWeight: 600,
          whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{now.name}</span>
        {/* 图钉：锁定位置与大小 */}
        <button onMouseDown={stopBubble} onClick={togglePin} title={pinned ? t("pinLockedTitle") : t("pinUnlockTitle")}
          style={{ ...iconBtn, color: pinned ? "var(--live, #44ff88)" : "var(--text-2)",
            borderColor: pinned ? "var(--live, #44ff88)" : "var(--border-2, var(--border))" }}>
          {pinned
            ? <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="M9.5 1.5 L14.5 6.5 L11.5 7 L9 12 L4 7 L9 4.5 Z M6 10 L1.5 14.5" stroke="currentColor" strokeWidth="1" /></svg>
            : <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3"><path d="M10 2 L14 6 L11 6.5 L8.5 11 L5 7.5 L9.5 5 Z M6 10 L2 14" /></svg>}
        </button>
        <button onMouseDown={stopBubble} onClick={stop} title={t("stopTitle")} style={iconBtn}>
          <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M3 3 L13 13 M13 3 L3 13" /></svg>
        </button>
      </div>

      {/* 舞台：电视=视频；电台=台标卡片 */}
      <div ref={stageRef} style={{ flex: 1, minHeight: 0, position: "relative", background: isTv ? "#000" : "var(--bg-0)", display: "flex", alignItems: "center", justifyContent: "center" }}>
        {isTv ? (
          <video
            key="tv"
            ref={(n) => { mediaRef.current = n; }}
            playsInline controls={false}
            onPlaying={() => setStatus("playing")} onPause={() => setStatus("paused")} onWaiting={() => setStatus("loading")}
            style={{ width: "100%", height: "100%", objectFit: "contain", background: "#000" }}
          />
        ) : (() => {
          // 台标与文字随舞台尺寸自适应
          const base = Math.max(0, Math.min(stage.w, stage.h));
          const icon = clamp(base * 0.42, 40, 300);
          const font = clamp(icon * 0.17, 9, 24);
          return (
            <div style={{ textAlign: "center", padding: 12, width: "100%", boxSizing: "border-box" }}>
              <audio
                key="radio"
                ref={(n) => { mediaRef.current = n; }}
                onPlaying={() => setStatus("playing")} onPause={() => setStatus("paused")} onWaiting={() => setStatus("loading")}
              />
              <div style={{ width: icon, height: icon, margin: `0 auto ${Math.round(icon * 0.16)}px`, borderRadius: Math.round(icon * 0.11),
                overflow: "hidden", background: "var(--bg-2, #10161f)", display: "flex", alignItems: "center", justifyContent: "center",
                border: "1px solid var(--border-2, var(--border))" }}>
                {now.favicon
                  ? <img src={now.favicon} alt="" width={icon} height={icon} style={{ objectFit: "cover" }}
                      onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
                  : <svg width={icon * 0.46} height={icon * 0.46} viewBox="0 0 16 16" fill="none" stroke="var(--live)" strokeWidth="1.1"><circle cx="8" cy="9" r="4.5" /><path d="M8 4.5 L13 2" /><circle cx="8" cy="9" r="1.2" fill="var(--live)" /></svg>}
              </div>
              <div style={{ fontSize: font, lineHeight: 1.35, color: status === "error" ? "var(--red, #ff5a5a)" : "var(--text-3)",
                whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {status === "error" ? errMsg : status === "loading" ? t("buffering") : t("radioLabel", { meta: now.meta ? ` · ${now.meta}` : "" })}
              </div>
            </div>
          );
        })()}
        {/* 电视缓冲/错误提示（叠加） */}
        {isTv && (status === "loading" || status === "error") && (
          <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 10, color: status === "error" ? "#ffb4b4" : "#ffffff",
            background: "rgba(0,0,0,0.35)", textAlign: "center", padding: 10 }}>
            {status === "error" ? errMsg : t("buffering")}
          </div>
        )}
      </div>

      {/* 控制条：左=播放/收藏，中=时间线(右端为直播)，右=音量/主页 */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 9px", flexShrink: 0,
        borderTop: "1px solid var(--border-2, var(--border))" }}>
        <button onClick={togglePlay} title={status === "playing" ? simText("pause") : simText("play")} style={iconBtn}>
          {status === "playing"
            ? <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><rect x="3" y="2" width="4" height="12" /><rect x="9" y="2" width="4" height="12" /></svg>
            : <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="M4 2 L13 8 L4 14 Z" /></svg>}
        </button>
        {/* 收藏 */}
        <button onClick={() => toggleFavorite(now)} title={fav ? broadcastText("favOn") : broadcastText("favOff")} style={{ ...iconBtn, color: fav ? "var(--amber)" : "var(--text-2)", borderColor: fav ? "var(--amber)" : "var(--border-2, var(--border))" }}>
          <svg width="12" height="12" viewBox="0 0 16 16" fill={fav ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.2">
            <path d="M8 1.7 L10 6 L14.5 6.3 L11 9.3 L12.2 13.8 L8 11.2 L3.8 13.8 L5 9.3 L1.5 6.3 L6 6 Z" />
          </svg>
        </button>

        {/* 播放时间线（右端=实时；有 DVR 窗口时可拖动定位） */}
        <div onMouseDown={onTimelineDown} title={tl.seekable ? t("seekTitle") : t("liveTitle")}
          style={{ flex: 1, position: "relative", height: 16, display: "flex", alignItems: "center", cursor: tl.seekable ? "pointer" : "default" }}>
          <div style={{ position: "absolute", left: 0, right: 0, height: 4, borderRadius: 2, background: "var(--control-track)" }} />
          <div style={{ position: "absolute", left: 0, width: `${frac * 100}%`, height: 4, borderRadius: 2, background: "var(--live, #44ff88)" }} />
          {tl.seekable && (
            <div style={{ position: "absolute", left: `${frac * 100}%`, width: 11, height: 11, marginLeft: -5.5,
              borderRadius: "50%", background: "var(--text-1)", boxShadow: "var(--shadow-sm)" }} />
          )}
        </div>

        {/* 落后于直播的秒数（有 DVR 时显示） */}
        {tl.seekable && !atLive && (
          <span style={{ fontSize: 8.5, color: "var(--text-3)", fontFamily: "var(--font-mono)", flexShrink: 0 }}>
            -{fmt(tl.end - tl.cur)}
          </span>
        )}
        {/* 直播徽标：亮=已在直播边缘；暗=落后，点击回到直播 */}
        <button onClick={goLive} title={atLive ? t("liveTitle") : t("backToLive")} disabled={atLive}
          style={{ display: "flex", alignItems: "center", gap: 3, flexShrink: 0, background: "transparent", border: "none",
            cursor: atLive ? "default" : "pointer", padding: "0 2px", color: atLive ? "var(--critical)" : "var(--text-3)" }}>
          <span style={{ width: 6, height: 6, borderRadius: "50%", background: atLive ? "var(--critical)" : "var(--text-3)" }} />
          <span style={{ fontSize: 8.5, fontWeight: 700, letterSpacing: "0.06em" }}>LIVE</span>
        </button>

        {/* 音量（移到右侧） */}
        <button onClick={toggleMute} title={muted ? t("unmuteTitle") : t("muteTitle")} style={{ ...iconBtn, width: 22, height: 22 }}>
          {muted
            ? <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3"><path d="M2 6 H4 L7 3 V13 L4 10 H2 Z" fill="currentColor" stroke="none" /><path d="M10 6 L14 10 M14 6 L10 10" /></svg>
            : <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3"><path d="M2 6 H4 L7 3 V13 L4 10 H2 Z" fill="currentColor" stroke="none" /><path d="M10 5 Q12.5 8 10 11 M12 3.5 Q15.5 8 12 12.5" /></svg>}
        </button>
        <input type="range" min={0} max={1} step={0.02} value={muted ? 0 : volume}
          onChange={(e) => setVolume(Number(e.target.value))}
          style={{ width: 66, flexShrink: 0, accentColor: "var(--live, #44ff88)", height: 3 }} />
        {now.homepage && (
          <a href={now.homepage} target="_blank" rel="noreferrer" title={t("homepageTitle")} style={{ color: "var(--text-3)", display: "flex", flexShrink: 0 }}>
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3"><path d="M6 3 H3 V13 H13 V10 M9 3 H13 V7 M13 3 L7 9" /></svg>
          </a>
        )}
      </div>

      {/* 右下角缩放手柄（锁定时隐藏） */}
      {!pinned && (
        <div onMouseDown={startResize} title={layout("commonResize")} style={{
          position: "absolute", right: 0, bottom: 0, width: 16, height: 16, cursor: "nwse-resize", zIndex: 2,
        }}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="var(--text-3)" strokeWidth="1.1">
            <path d="M11 15 L15 11 M8 15 L15 8 M13 15 L15 13" />
          </svg>
        </div>
      )}
    </div>
  );
}

const iconBtn: React.CSSProperties = {
  flexShrink: 0, width: 24, height: 24, display: "flex", alignItems: "center", justifyContent: "center",
  cursor: "pointer", background: "transparent", border: "1px solid var(--border-2, var(--border))",
  borderRadius: 3, color: "var(--text-2)",
};
