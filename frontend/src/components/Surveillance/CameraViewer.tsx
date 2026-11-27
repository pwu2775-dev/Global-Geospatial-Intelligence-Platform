/**
 * 监控快照查看器：把静态摄像头画面在可拖动/可缩放的浮窗里放大，支持下载与历史影像。
 *
 * 复用 Layout/FloatingPanel（项目既有的浮窗外壳）。图像一律经后端
 * `/osint/cctv/snapshot` 代理取回，原因见
 * docs/superpowers/specs/2026-10-04-camera-viewer-design.md：
 * 跨域图片的 <a download> 会被浏览器忽略，在浏览器里 fetch 取 blob 又需要 CORS 头，
 * 而实测 TfL、新加坡 LTA 的图片 CDN 都不发 Access-Control-Allow-Origin。
 * 代理顺带承担"查看即留档"——每看一眼就为这台相机存下一帧。
 *
 * 历史分两类，界面上如实分开标注、绝不混为一谈：
 *  - 本平台存档：用户实际查看/下载时留存的帧（带真实时间戳）
 *  - 上游原生历史：目前只有新加坡 LTA 支持按时刻回溯（实测 ≥1 年）
 */
import { useCallback, useEffect, useState } from "react";
import FloatingPanel, { makePanelGeom } from "../Layout/FloatingPanel";
import { useCameraViewerStore } from "../../store/cameraViewerStore";
import { useCatalog, textOf, fill } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6C_SURVEILLANCE } from "../../i18n/catalogs/p6cSurveillance";
import { P6A_MAP_LAYERS } from "../../i18n/catalogs/p6aMapLayers";
import { P6A_LAYOUT } from "../../i18n/catalogs/p6aLayout";
import { CLIMATE_TRENDS_UI } from "../../i18n/catalogs/climateTrendsUi";
import { STATUS_UI } from "../../i18n/catalogs/statusChrome";
import { p7CameraName } from "../../i18n/catalogs/p7Cameras";

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

/** 模块级 geom：关闭再打开沿用上次拖动/缩放后的位置与大小（与其它浮窗一致）。 */
const GEOM = makePanelGeom(760, 580);

interface HistoryFrame {
  t: string;
  file: string;
  bytes: number;
  origin: string;
  present: boolean;
}

const btn = (primary = false, disabled = false): React.CSSProperties => ({
  padding: "4px 9px", fontSize: 10.5, cursor: disabled ? "not-allowed" : "pointer",
  background: primary ? "var(--accent-dim)" : "transparent",
  color: disabled ? "var(--text-3)" : primary ? "var(--accent-hi)" : "var(--text-2)",
  border: "1px solid var(--border-2)", opacity: disabled ? 0.6 : 1,
});

function fmtTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("zh-CN", { hour12: false });
}

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1048576).toFixed(1)} MB`;
}

/** 本地时间 → 新加坡时区的 datetime-local 值（上游历史接口按 SGT 解释时刻）。 */
function toSgtInputValue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const sgt = new Date(d.getTime() + 8 * 3600 * 1000);
  return sgt.toISOString().slice(0, 16);
}

export default function CameraViewer() {
  const t = useCatalog(P6C_SURVEILLANCE, "p6cSurveillance");
  const mapText = useCatalog(P6A_MAP_LAYERS, "p6aMapLayers");
  const layout = useCatalog(P6A_LAYOUT, "p6aLayout");
  const climateText = useCatalog(CLIMATE_TRENDS_UI, "climateTrends");
  const statusText = useCatalog(STATUS_UI, "statusChrome");
  const tx = (id: string, values?: Record<string, string | number>) => {
    const s = textOf(currentLanguage(), P6C_SURVEILLANCE[id], "p6cSurveillance", id);
    return values ? fill(s, values) : s;
  };
  const target = useCameraViewerStore((s) => s.target);
  const close = useCameraViewerStore((s) => s.close);
  const name = target ? p7CameraName(target.video_id, currentLanguage()) ?? target.name : "";

  const [src, setSrc] = useState<string>("");
  const [shownLabel, setShownLabel] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [frames, setFrames] = useState<HistoryFrame[]>([]);
  const [nativeHistory, setNativeHistory] = useState(false);
  const [nativeNote, setNativeNote] = useState("");
  const [at, setAt] = useState("");

  const isLive = target?.kind === "live";
  const canDownload = !!src && !isLive;

  const loadHistory = useCallback(async (cam: string, source: string) => {
    try {
      const r = await fetch(`${API}/osint/cctv/history?cam=${encodeURIComponent(cam)}&source=${encodeURIComponent(source)}`);
      const j = await r.json();
      setFrames(Array.isArray(j.frames) ? j.frames : []);
      setNativeHistory(!!j.native_history);
      setNativeNote(typeof j.native_note === "string" ? j.native_note : "");
    } catch {
      // 历史拉取失败不该挡住看图：清空列表并让下方说明兜底
      setFrames([]); setNativeHistory(false); setNativeNote("");
    }
  }, []);

  // 打开新相机：重置状态 → 取当前画面（经代理，同时留档）→ 取历史
  useEffect(() => {
    if (!target) return;
    setError(""); setFrames([]); setShownLabel("");
    setNativeHistory(false); setNativeNote("");
    setAt(toSgtInputValue(new Date().toISOString()));
    void loadHistory(target.cam, target.source);

    if (target.kind === "live") { setSrc(""); return; }
    if (!target.feed_url) { setSrc(""); setError(tx("noFeedUrl")); return; }
    setSrc(`${API}/osint/cctv/snapshot?cam=${encodeURIComponent(target.cam)}&url=${encodeURIComponent(target.feed_url)}`);
    setLoading(true);
  }, [target, loadHistory]);

  if (!target) return null;

  const onFrame = (f: HistoryFrame) => {
    setError("");
    setSrc(`${API}/osint/cctv/history/frame?cam=${encodeURIComponent(target.cam)}&file=${encodeURIComponent(f.file)}`);
    setShownLabel(tx("frameLabel", {
      time: fmtTime(f.t),
      origin: tx(f.origin === "upstream" ? "upstreamHistory" : "platformArchive"),
    }));
  };

  const onPickUpstream = () => {
    if (!at) return;
    setError("");
    // 按 SGT 输入的时刻换回 UTC ISO 发给后端（后端会再转成上游要求的 SGT 字符串）
    const iso = new Date(`${at}:00+08:00`).toISOString();
    setSrc(`${API}/osint/cctv/history/upstream?cam=${encodeURIComponent(target.cam)}`
      + `&at=${encodeURIComponent(iso)}&lat=${target.lat}&lon=${target.lon}`);
    setLoading(true);
    setShownLabel(tx("upstreamPickedLabel", { time: at }));
    void loadHistory(target.cam, target.source);
  };

  const downloadUrl = canDownload ? `${src}${src.includes("?") ? "&" : "?"}download=1` : "";

  return (
    <FloatingPanel
      title={t("viewerTitle", { name })}
      ariaLabel={mapText("cameraViewerLabel")}
      geom={GEOM}
      minW={420}
      minH={340}
      onClose={close}
      meta={
        <>
          <div>
            {climateText("sourceLabel")}<span style={{ color: "var(--text-1)" }}>{target.source || "—"}</span>
            {t("cityLabel")}<span style={{ color: "var(--text-1)" }}>{target.city || "—"}</span>
            {layout("commonCoordinates")}<span style={{ fontFamily: "var(--font-mono)" }}>
              {Math.abs(target.lat).toFixed(4)}°{target.lat >= 0 ? "N" : "S"}{" "}
              {Math.abs(target.lon).toFixed(4)}°{target.lon >= 0 ? "E" : "W"}</span>
          </div>
          {shownLabel && <div>{t("currentDisplay")}<span style={{ fontFamily: "var(--font-mono)" }}>{shownLabel}</span></div>}
        </>
      }
    >
      {() => (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, height: "100%" }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
            {target.kind === "snapshot" && target.feed_url && (
              <button
                style={btn()} aria-label={t("refreshAria")}
                onClick={() => {
                  setError(""); setShownLabel("");
                  setSrc(`${API}/osint/cctv/snapshot?cam=${encodeURIComponent(target.cam)}`
                    + `&url=${encodeURIComponent(target.feed_url!)}&t=${Date.now()}`);
                  setLoading(true);
                  void loadHistory(target.cam, target.source);
                }}
              >{statusText("refresh")}</button>
            )}
            {canDownload && (
              // 代理端点带 Content-Disposition，浏览器会直接落盘（跨域直链做不到这点）
              <a href={downloadUrl} download aria-label={t("downloadCurrent")} style={{ ...btn(true), textDecoration: "none", display: "inline-block" }}>
                {t("downloadCurrent")}
              </a>
            )}
            {!canDownload && !isLive && <span style={{ fontSize: 10, color: "var(--text-3)", alignSelf: "center" }}>{t("noDownloadable")}</span>}
            {isLive && <span style={{ fontSize: 10, color: "var(--text-3)", alignSelf: "center" }}>{t("liveNoDownload")}</span>}
          </div>

          <div style={{
            flex: 1, minHeight: 0, display: "flex", alignItems: "center", justifyContent: "center",
            background: "var(--bg-0)", border: "1px solid var(--border)", overflow: "hidden",
          }}>
            {isLive && target.video_id ? (
              <iframe
                src={`https://www.youtube.com/embed/${target.video_id}?autoplay=1&mute=1&modestbranding=1`}
                title={name}
                style={{ width: "100%", height: "100%", border: "none" }}
                allow="autoplay; encrypted-media" allowFullScreen loading="lazy"
              />
            ) : src ? (
              <img
                src={src} alt={name} referrerPolicy="no-referrer"
                onLoad={() => {
                  setLoading(false);
                  // 代理是「查看即留档」：这一帧刚被写进归档，历史列表必须跟上。
                  // 历史原本是在取图**之前**拉的，所以刚打开时永远显示 0 帧——
                  // 明明刚存下一帧却告诉用户"还没有存档"。
                  void loadHistory(target.cam, target.source);
                }}
                onError={() => { setLoading(false); setError(tx("imageLoadFailed")); }}
                // 用 width/height 100% + object-fit: contain，而不是 maxWidth/maxHeight：
                // 后者只能限制、不能放大，小尺寸来源（如香港运输署 320×240）在大窗口里
                // 会缩成一小块。contain 保证完整画面可见且不变形，窗口缩放时自动跟随。
                style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
              />
            ) : (
              <div style={{ fontSize: 11, color: "var(--text-3)" }}>{loading ? t("fetchingImage") : t("noFrame")}</div>
            )}
          </div>

          {error && <div role="alert" style={{ fontSize: 10.5, color: "var(--critical)", lineHeight: 1.6 }}>{error}</div>}

          {!isLive && (
            <div style={{ flexShrink: 0, borderTop: "1px solid var(--border-2)", paddingTop: 7 }}>
              <div style={{ fontSize: 10.5, fontWeight: 700, color: "var(--text-2)", marginBottom: 4 }}>
                {t("historyImages")} <span style={{ color: "var(--text-3)", fontWeight: 400 }}>{t("frameCount", { n: frames.length })}</span>
              </div>
              {nativeNote && (
                <div style={{ fontSize: 9.5, color: nativeHistory ? "var(--normal)" : "var(--text-3)", lineHeight: 1.6, marginBottom: 5 }}>
                  {nativeNote}
                </div>
              )}

              {nativeHistory && (
                <div style={{ display: "flex", gap: 4, alignItems: "center", marginBottom: 6, flexWrap: "wrap" }}>
                  <input
                    type="datetime-local" value={at} aria-label={t("pickTimeAria")}
                    onChange={(e) => setAt(e.target.value)}
                    style={{ padding: "4px 6px", fontSize: 10.5, background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)" }}
                  />
                  <button style={btn(true)} aria-label={t("pickAtButton")} onClick={onPickUpstream}>{t("pickAtButton")}</button>
                  <span style={{ fontSize: 9, color: "var(--text-3)" }}>{t("singaporeTime")}</span>
                </div>
              )}

              {frames.length === 0 ? (
                <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.6 }}>
                  {t("noArchiveNote")}
                </div>
              ) : (
                <div style={{ maxHeight: 120, overflowY: "auto", display: "flex", flexDirection: "column", gap: 3 }}>
                  {frames.map((f) => (
                    <button
                      key={f.file} disabled={!f.present} onClick={() => onFrame(f)} style={{
                        display: "flex", justifyContent: "space-between", gap: 8, textAlign: "left",
                        padding: "4px 6px", fontSize: 10, border: "1px solid var(--border-2)",
                        background: "transparent", cursor: f.present ? "pointer" : "not-allowed",
                        color: f.present ? "var(--text-2)" : "var(--text-3)", opacity: f.present ? 1 : 0.55,
                      }}
                    >
                      <span style={{ fontFamily: "var(--font-mono)" }}>{fmtTime(f.t)}</span>
                      <span style={{ color: "var(--text-3)" }}>
                        {f.origin === "upstream" ? t("upstreamHistory") : t("platformArchive")} · {fmtBytes(f.bytes)}
                        {f.present ? "" : t("fileMissingSuffix")}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </FloatingPanel>
  );
}
