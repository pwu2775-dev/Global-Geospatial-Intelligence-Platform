/**
 * 监控摄像头面板 — 独立侧栏标签，汇总 /osint/cctv 的全部要素（交通局静态快照
 * + 经核实的公开直播摄像头），支持类型/来源分类、检索、点击定位到地图。
 * 面板自行拉取数据（不复用地图图层的 GeoJSON source），关闭对应图层不影响本面板。
 */

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import apiClient from "../../api/client";
import { useMapStore } from "../../store/mapStore";
import { useCameraViewerStore, type CameraTarget } from "../../store/cameraViewerStore";
import { parseCctvFeatureCollection, filterCameras, type CameraFeature, type CameraKind } from "../../utils/cameraFilter";
import { useCatalog, textOf } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6C_SURVEILLANCE } from "../../i18n/catalogs/p6cSurveillance";
import { FEATURE_LAYERS_TEXT } from "../../i18n/catalogs/featureLayersUi";
import { ACTIVITY_TEXT } from "../../i18n/catalogs/activity";
import { LAUNCH_ANALYTICS_TEXT } from "../../i18n/catalogs/launchAnalyticsUi";
import { DETAIL } from "../../i18n/catalogs/detail";
import { LAUNCH_ARCHIVE_TEXT } from "../../i18n/catalogs/launchArchiveUi";
import { p7CameraName } from "../../i18n/catalogs/p7Cameras";

const LIST_CAP = 200;
const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

const actionBtn = (primary = false): CSSProperties => ({
  padding: "3px 8px", fontSize: 10, cursor: "pointer",
  background: primary ? "var(--accent-dim)" : "transparent",
  color: primary ? "var(--accent-hi)" : "var(--text-2)",
  border: "1px solid var(--border-2)",
});

// JSX 属性值不经过 HTML 解析，React 已经安全地把这些值原样赋给 DOM 属性——
// utils/html 的 esc/safeUrl 是为拼接 setHTML() 用的 HTML 字符串设计的，用在这里
// 反而会把 URL 里的 "&" 转义成 "&amp;" 破坏查询参数。这里只做协议白名单校验，
// 校验通过原样返回，不做实体转义。
const YT_VIDEO_ID_RE = /^[A-Za-z0-9_-]{6,20}$/;
function safeImgSrc(u: string | null | undefined): string | undefined {
  if (!u) return undefined;
  return /^https?:\/\//i.test(u) ? u : undefined;
}

const KIND_TABS: { id: "all" | CameraKind; labelId: string }[] = [
  { id: "live", labelId: "kindLive" },
  { id: "snapshot", labelId: "snapshotWord" },
  { id: "all", labelId: "filter.all" },
];

export default function CctvPanel() {
  const t = useCatalog(P6C_SURVEILLANCE, "p6cSurveillance");
  const featureText = useCatalog(FEATURE_LAYERS_TEXT, "featureLayers");
  const activityText = useCatalog(ACTIVITY_TEXT, "activity");
  const launchText = useCatalog(LAUNCH_ANALYTICS_TEXT, "launchAnalytics");
  const detailText = useCatalog(DETAIL, "detail");
  const archiveText = useCatalog(LAUNCH_ARCHIVE_TEXT, "launchArchive");
  const flyTo = useMapStore((s) => s.flyTo);
  const openViewerStore = useCameraViewerStore((s) => s.open);
  // 复用地点搜索的地图图钉标记（同一个 mapStore 字段/同一个视觉样式）——飞过去后
  // 光有地图移动用户根本认不出一堆同色圆点里哪个是刚点的那个，必须钉一个标记。
  const setSearchMarker = useMapStore((s) => s.setSearchMarker);
  // 直播分类走 /osint/cctv/live(纯本地固定清单，秒开)；/osint/cctv 是全量合并
  // 端点，内部要并发打 8 个交通局上游接口，任一个慢/不可达都会拖住整个响应
  // (2026-09-03 用户反馈"直播"分类卡在加载中，排查后发现是被绑在了同一个
  // 请求里)。两路独立请求：全量一旦到达即成为权威数据源(是直播的超集)，
  // 加载完成前"直播"分类先用快速通道的结果顶上，不必等慢的那一路。
  const [liveCameras, setLiveCameras] = useState<CameraFeature[]>([]);
  const [liveLoading, setLiveLoading] = useState(true);
  const [liveError, setLiveError] = useState("");
  const [fullCameras, setFullCameras] = useState<CameraFeature[] | null>(null);
  const [fullLoading, setFullLoading] = useState(true);
  const [fullError, setFullError] = useState("");
  const [kind, setKind] = useState<"all" | CameraKind>("live");
  const [source, setSource] = useState("");
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const language = currentLanguage();
  const displayName = (c: CameraFeature) => p7CameraName(c.video_id, language) ?? c.name;

  useEffect(() => {
    let cancelled = false;

    setLiveLoading(true); setLiveError("");
    apiClient.get("/osint/cctv/live")
      .then((r) => { if (!cancelled) setLiveCameras(parseCctvFeatureCollection(r.data)); })
      .catch(() => { if (!cancelled) setLiveError(textOf(currentLanguage(), P6C_SURVEILLANCE.liveLoadFailed, "p6cSurveillance", "liveLoadFailed")); })
      .finally(() => { if (!cancelled) setLiveLoading(false); });

    setFullLoading(true); setFullError("");
    apiClient.get("/osint/cctv")
      .then((r) => { if (!cancelled) setFullCameras(parseCctvFeatureCollection(r.data)); })
      .catch(() => { if (!cancelled) setFullError(textOf(currentLanguage(), P6C_SURVEILLANCE.snapshotLoadFailed, "p6cSurveillance", "snapshotLoadFailed")); })
      .finally(() => { if (!cancelled) setFullLoading(false); });

    return () => { cancelled = true; };
  }, []);

  // 全量到达前用快速通道数据顶上（直播分类立即可用）；全量一到就成为权威来源
  const cameras = fullCameras ?? liveCameras;
  const loading = kind === "live" ? liveLoading && liveCameras.length === 0 : fullLoading && fullCameras === null;
  const error = kind === "live" ? liveError : (fullCameras === null ? fullError : "");

  // 切换主分类(直播/快照/全部)时，之前选的"来源"筛选可能已不在新分类里，清空避免筛出空列表
  useEffect(() => { setSource(""); }, [kind]);

  const liveCount = useMemo(() => cameras.filter((c) => c.kind === "live").length, [cameras]);
  const snapshotCount = cameras.length - liveCount;

  const sources = useMemo(() => {
    if (kind === "all") return [];
    const counts = new Map<string, number>();
    for (const c of cameras) {
      if (c.kind !== kind) continue;
      if (!c.source) continue;
      counts.set(c.source, (counts.get(c.source) ?? 0) + 1);
    }
    return [...counts.entries()].sort(([, a], [, b]) => b - a);
  }, [cameras, kind]);

  const filtered = useMemo(
    () => filterCameras(cameras, { kind, source, query }),
    [cameras, kind, source, query],
  );
  const list = filtered.slice(0, LIST_CAP);
  const truncated = filtered.length > LIST_CAP;

  // 面板卸载(切到其他侧栏标签)时把图钉一并撤掉，不留一个跟当前上下文无关的孤立标记
  useEffect(() => () => setSearchMarker(null), [setSearchMarker]);

  const open = (c: CameraFeature) => {
    const closing = expanded === c.id;
    setExpanded(closing ? null : c.id);
    if (closing) {
      setSearchMarker(null);
    } else {
      flyTo(c.lat, c.lon, 15);
      setSearchMarker({ lat: c.lat, lon: c.lon, label: displayName(c) });
    }
  };

  /** 把面板里的相机交给浮窗查看器（放大/下载/历史都在那里）。 */
  const openViewer = (c: CameraFeature) => {
    const target: CameraTarget = {
      cam: c.id, kind: c.kind, name: displayName(c), source: c.source, city: c.city,
      lat: c.lat, lon: c.lon, feed_url: c.feed_url ?? null, video_id: c.video_id,
    };
    openViewerStore(target);
  };

  return (
    <div style={{ fontSize: 12 }}>
      <div style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.6, marginBottom: 10 }}>
        {t("intro")}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginBottom: 12 }}>
        <div style={{ border: "1px solid var(--border)", padding: "7px 8px", background: "var(--bg-2)" }}>
          <div className="section-label" style={{ marginBottom: 4 }}>{t("liveSourceCount")}</div>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 15, fontWeight: 700, color: "var(--critical)", lineHeight: 1 }}>
            {liveCount}
          </div>
        </div>
        <div style={{ border: "1px solid var(--border)", padding: "7px 8px", background: "var(--bg-2)" }}>
          <div className="section-label" style={{ marginBottom: 4 }}>{t("snapshotSourceCount")}</div>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 15, fontWeight: 700, color: "var(--accent-hi)", lineHeight: 1 }}>
            {snapshotCount.toLocaleString()}
          </div>
        </div>
      </div>

      <div style={{ display: "flex", gap: 4, marginBottom: 8 }}>
        {KIND_TABS.map((tab) => {
          const sel = kind === tab.id;
          const label = tab.labelId === "snapshotWord"
            ? launchText(tab.labelId)
            : tab.labelId === "filter.all"
              ? activityText(tab.labelId)
              : t(tab.labelId);
          return (
            <button key={tab.id} onClick={() => setKind(tab.id)} style={{
              flex: 1, padding: "6px 4px", cursor: "pointer", fontSize: 11, fontWeight: sel ? 700 : 400,
              border: `1px solid ${sel ? "var(--accent)" : "var(--border-2)"}`,
              background: sel ? "var(--accent-dim)" : "transparent",
              color: sel ? "var(--accent-hi)" : "var(--text-3)",
            }}>{label}</button>
          );
        })}
      </div>

      {sources.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 8 }}>
          <button onClick={() => setSource("")} style={{
            fontSize: 10, padding: "2px 8px", cursor: "pointer",
            border: `1px solid ${source === "" ? "var(--accent)" : "var(--border-2)"}`,
            background: source === "" ? "var(--accent-dim)" : "transparent",
            color: source === "" ? "var(--accent-hi)" : "var(--text-3)",
          }}>{t("allSources")}</button>
          {sources.map(([s, count]) => {
            const sel = source === s;
            return (
              <button key={s} onClick={() => setSource(sel ? "" : s)} style={{
                fontSize: 10, padding: "2px 8px", cursor: "pointer",
                border: `1px solid ${sel ? "var(--accent)" : "var(--border-2)"}`,
                background: sel ? "var(--accent-dim)" : "transparent",
                color: sel ? "var(--accent-hi)" : "var(--text-3)",
              }}>{s} ({count})</button>
            );
          })}
        </div>
      )}

      <input
        value={query} onChange={(e) => setQuery(e.target.value)}
        placeholder={t("searchPlaceholder")}
        style={{
          width: "100%", boxSizing: "border-box", padding: "6px 8px", marginBottom: 8, fontSize: 11,
          background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none",
        }}
      />

      {loading && <div style={{ color: "var(--text-3)", fontSize: 11 }}>{detailText("loading")}</div>}
      {error && <div style={{ color: "var(--red)", fontSize: 11 }}>{error}</div>}

      {!loading && !error && (
        <>
          <div className="section-label" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
            <span>{archiveText("result")}</span>
            <span style={{ color: "var(--text-3)", fontFamily: "var(--font-mono)" }}>{filtered.length.toLocaleString()}</span>
          </div>

          {truncated && (
            <div style={{
              fontSize: 9, lineHeight: 1.5, color: "var(--elevated)",
              borderLeft: "2px solid var(--elevated)", paddingLeft: 6, marginBottom: 8,
            }}>
              {t("truncatedNote", { matched: filtered.length.toLocaleString(), shown: LIST_CAP })}
            </div>
          )}

          {list.length === 0 && (
            <div style={{ fontSize: 11, color: "var(--text-3)", lineHeight: 1.7, padding: "8px 2px" }}>
              {t("noMatches")}
            </div>
          )}

          <div>
            {list.map((c) => {
              const isExpanded = expanded === c.id;
              return (
                <div key={c.id} style={{ borderBottom: "1px solid var(--border-2)" }}>
                  <div onClick={() => open(c)} style={{
                    display: "flex", alignItems: "center", gap: 8, padding: "6px 2px", cursor: "pointer",
                  }}>
                    <span style={{
                      width: 7, height: 7, borderRadius: "50%", flexShrink: 0,
                      background: c.kind === "live" ? "var(--critical)" : "#30d0c0",
                    }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 11.5, color: "var(--text-1)", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {displayName(c)}
                      </div>
                      <div style={{ fontSize: 9, color: "var(--text-3)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {[c.city, c.source].filter(Boolean).join(" · ")}
                      </div>
                    </div>
                    {c.kind === "live" && (
                      <span style={{ fontSize: 8, fontWeight: 700, color: "var(--critical)", flexShrink: 0, letterSpacing: "0.04em" }}>LIVE</span>
                    )}
                  </div>

                  {isExpanded && (
                    <div style={{ padding: "0 2px 10px" }}>
                      {c.kind === "live" && c.video_id && YT_VIDEO_ID_RE.test(c.video_id) ? (
                        <iframe
                          src={`https://www.youtube.com/embed/${c.video_id}?autoplay=1&mute=1&modestbranding=1`}
                          title={displayName(c)}
                          style={{ width: "100%", height: 146, border: "1px solid var(--border)" }}
                          allow="autoplay; encrypted-media"
                          allowFullScreen
                          loading="lazy"
                        />
                      ) : c.kind === "snapshot" && safeImgSrc(c.feed_url) ? (
                        <img
                          src={safeImgSrc(c.feed_url)}
                          alt={displayName(c)}
                          referrerPolicy="no-referrer"
                          style={{ width: "100%", maxHeight: 150, objectFit: "cover", border: "1px solid var(--border)" }}
                        />
                      ) : (
                        <div style={{ fontSize: 10, color: "var(--text-3)" }}>{t("noFrame")}</div>
                      )}

                      <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 6 }}>
                        <button
                          aria-label={t("enlargeAria", { name: displayName(c) })}
                          style={actionBtn(true)}
                          onClick={() => openViewer(c)}
                        >
                          {c.kind === "live" ? featureText("playInWindow") : t("enlargeView")}
                        </button>
                        {c.kind === "snapshot" && safeImgSrc(c.feed_url) && (
                          // 走服务端代理：跨域直链加 download 会被浏览器忽略（变成跳转打开），
                          // 而多数快照 CDN 不发 CORS 头，浏览器内 fetch 取 blob 也做不到
                          <a
                            aria-label={t("downloadAria", { name: displayName(c) })}
                            href={`${API}/osint/cctv/snapshot?cam=${encodeURIComponent(c.id)}&url=${encodeURIComponent(c.feed_url as string)}&download=1`}
                            download
                            style={{ ...actionBtn(), textDecoration: "none", display: "inline-block" }}
                          >
                            {t("downloadCurrent")}
                          </a>
                        )}
                      </div>

                      {c.kind === "live" && (
                        <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 4 }}>
                          {featureText("liveSourceNote")}
                        </div>
                      )}
                      {c.kind === "snapshot" && (
                        <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 4, lineHeight: 1.5 }}>
                          {t("snapshotHistoryNote")}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 10, lineHeight: 1.6 }}>
        {t("sourceFooter")}
      </div>
    </div>
  );
}
