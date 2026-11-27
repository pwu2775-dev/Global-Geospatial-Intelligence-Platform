/** Lazily loaded MapillaryJS viewer, kept separate from the coverage-layer lifecycle. */

import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import type { Viewer as MapillaryViewer, ViewerImageEvent } from "mapillary-js";
import { useMap } from "./MapView";
import {
  useStreetviewStore, PANEL_MIN_W, PANEL_MIN_H, PANEL_MAX_W, PANEL_MAX_H,
} from "../../store/streetviewStore";
import { activeMapillaryKey } from "../../utils/mapillaryKeys";
import { resolveUnlessCancelled } from "../../utils/asyncCancellation";
import { useI18n } from "../../i18n/createI18n";
import { useCatalog } from "../../i18n/catalog";
import { STREETVIEW_UI } from "../../i18n/catalogs/streetviewUi";
import { toCssPx, viewportW, viewportH } from "../../utils/pageZoom";

const ACTIVE_IMAGE = "ggip-mapillary-image-active";
// 免密钥的 CARTO 暗色底图——小地图只是给用户一个"我现在在哪片区域"的粗略
// 参照，不需要跟主地图一样的高质量底图/密钥管理，独立用这一份零依赖样式。
const MINIMAP_STYLE = "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function clearActiveImage(map: maplibregl.Map | null) {
  if (map?.getLayer(ACTIVE_IMAGE)) map.setFilter(ACTIVE_IMAGE, ["==", "id", ""]);
}

// 方向锥形指示当前朝向，中心的黄色圆点+呼吸光环才是"当前正在看哪个点"的
// 高亮标记——圆点是独立 DOM Marker，直接按经纬度绘制，不依赖矢量瓦片里
// 是否恰好加载/命中同一个 id 的要素（那种过滤器方式在瓦片未及时加载或
// id 字段不匹配时会静默失效，用户会完全看不到高亮，这里改成必现的方案）。
function createFieldOfViewMarker() {
  const el = document.createElement("div");
  const r = 36;
  const half = 40 * Math.PI / 180;
  const x1 = Math.sin(-half) * r;
  const y1 = -Math.cos(half) * r;
  const x2 = Math.sin(half) * r;
  const y2 = -Math.cos(half) * r;
  el.innerHTML = `
    <svg xmlns="http://www.w3.org/2000/svg" width="60" height="60" viewBox="-30 -30 60 60"
         style="overflow:visible;position:absolute;left:-30px;top:-30px">
      <path d="M0,0 L${x1.toFixed(2)},${y1.toFixed(2)} A${r},${r} 0 0,1 ${x2.toFixed(2)},${y2.toFixed(2)} Z"
            fill="#4a9eff" opacity="0.60"/>
      <circle cx="0" cy="0" r="9" fill="none" stroke="#ffd24d" stroke-width="2" opacity="0.65">
        <animate attributeName="r" values="9;17;9" dur="1.6s" repeatCount="indefinite"/>
        <animate attributeName="opacity" values="0.65;0;0.65" dur="1.6s" repeatCount="indefinite"/>
      </circle>
      <circle cx="0" cy="0" r="6" fill="#ffd24d" stroke="#fff" stroke-width="1.5"/>
    </svg>`;
  return new maplibregl.Marker({ element: el, anchor: "top-left", rotationAlignment: "map" });
}

function createMinimapMarker() {
  const el = document.createElement("div");
  el.innerHTML = `
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="-8 -8 16 16">
      <circle cx="0" cy="0" r="5" fill="#ffd24d" stroke="#fff" stroke-width="1.5"/>
    </svg>`;
  return new maplibregl.Marker({ element: el, anchor: "center" });
}

interface ImageMeta {
  capturedAt?: number;
  creatorUsername?: string;
  width?: number;
  height?: number;
}

interface DateVariant {
  id: string;
  capturedAt: number;
}

// 极小范围内两点的近似平面距离（米）——只用于在几十米半径内判断"是不是同一个
// 拍摄地点"，不追求大地测量精度。
function approxMeters(lng1: number, lat1: number, lng2: number, lat2: number) {
  const dLat = (lat2 - lat1) * 111320;
  const dLng = (lng2 - lng1) * 111320 * Math.cos((lat1 * Math.PI) / 180);
  return Math.sqrt(dLat * dLat + dLng * dLng);
}

const VARIANT_RADIUS_M = 20;
const VARIANT_BBOX_DEG = 0.00016; // ~ 18m，略大于半径以保证网格边界不漏查

async function fetchImageMeta(imageId: string): Promise<ImageMeta | null> {
  const token = activeMapillaryKey();
  const r = await fetch(
    `https://graph.mapillary.com/${imageId}?access_token=${encodeURIComponent(token)}&fields=captured_at,creator,width,height`,
  );
  if (!r.ok) return null;
  const d = await r.json();
  return {
    capturedAt: typeof d.captured_at === "number" ? d.captured_at : undefined,
    creatorUsername: d.creator?.username,
    width: d.width, height: d.height,
  };
}

// 同一地点的不同拍摄日期：Mapillary 没有直接的"按地点查历史版本"端点，用
// bbox 检索附近影像 + 客户端按距离过滤 + 按 sequence 聚合(同一次拍摄批次
// 只保留离目标点最近的一张)来还原"这个位置被拍过几次、分别是什么时候"。
async function fetchDateVariants(lng: number, lat: number): Promise<DateVariant[]> {
  const token = activeMapillaryKey();
  const bbox = [lng - VARIANT_BBOX_DEG, lat - VARIANT_BBOX_DEG, lng + VARIANT_BBOX_DEG, lat + VARIANT_BBOX_DEG].join(",");
  const r = await fetch(
    `https://graph.mapillary.com/images?access_token=${encodeURIComponent(token)}&fields=id,captured_at,sequence,geometry&bbox=${bbox}&limit=50`,
  );
  if (!r.ok) return [];
  const d = await r.json();
  const items: any[] = Array.isArray(d.data) ? d.data : [];
  const bySequence = new Map<string, { id: string; capturedAt: number; dist: number }>();
  for (const it of items) {
    const coords = it.geometry?.coordinates;
    if (!Array.isArray(coords) || typeof it.captured_at !== "number") continue;
    const dist = approxMeters(lng, lat, coords[0], coords[1]);
    if (dist > VARIANT_RADIUS_M) continue;
    const key = typeof it.sequence === "string" ? it.sequence : it.id;
    const existing = bySequence.get(key);
    if (!existing || dist < existing.dist) bySequence.set(key, { id: it.id, capturedAt: it.captured_at, dist });
  }
  return Array.from(bySequence.values())
    .map(({ id, capturedAt }) => ({ id, capturedAt }))
    .sort((a, b) => b.capturedAt - a.capturedAt);
}

export default function StreetviewPanel() {
  const map = useMap();
  const { language } = useI18n();
  const t = useCatalog(STREETVIEW_UI, "streetview");
  const locale = language === "en" ? "en" : language === "ja" ? "ja-JP" : "zh-CN";
  const dtf = new Intl.DateTimeFormat(locale);
  const nf = new Intl.NumberFormat(locale);
  const fmtDate = (ms: number) => new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(ms);
  const openImageId = useStreetviewStore((s) => s.openImageId);
  const { panelX, panelY, panelW, panelH } = useStreetviewStore();
  const setPanelPos = useStreetviewStore((s) => s.setPanelPos);
  const setPanelSize = useStreetviewStore((s) => s.setPanelSize);
  const showMinimap = useStreetviewStore((s) => s.showMinimap);
  const setShowMinimap = useStreetviewStore((s) => s.setShowMinimap);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<MapillaryViewer | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const suppressFlyToRef = useRef(false);
  const minimapElRef = useRef<HTMLDivElement | null>(null);
  const minimapRef = useRef<maplibregl.Map | null>(null);
  const minimapMarkerRef = useRef<maplibregl.Marker | null>(null);
  const lastLngLatRef = useRef<{ lng: number; lat: number } | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [downloadState, setDownloadState] = useState<"idle" | "loading" | "error">("idle");
  const [showInfo, setShowInfo] = useState(false);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [meta, setMeta] = useState<ImageMeta | null>(null);
  const [variants, setVariants] = useState<DateVariant[] | null>(null);
  const metaCacheRef = useRef<Map<string, ImageMeta>>(new Map());
  const requestSeqRef = useRef(0);

  useEffect(() => {
    if (openImageId !== null) return;
    viewerRef.current?.remove();
    viewerRef.current = null;
    markerRef.current?.remove();
    markerRef.current = null;
    clearActiveImage(map);
    setFullscreen(false);
    setShowInfo(false);
    setCurrentId(null);
    setMeta(null);
    setVariants(null);
  }, [map, openImageId]);

  useEffect(() => {
    if (!openImageId || !map) return;
    let cancelled = false;
    const imageId = openImageId;

    const syncImage = (event: ViewerImageEvent) => {
      const { image } = event;
      const { lng, lat } = image.lngLat;
      lastLngLatRef.current = { lng, lat };
      setCurrentId(image.id);
      if (map.getLayer(ACTIVE_IMAGE)) map.setFilter(ACTIVE_IMAGE, ["==", "id", image.id]);
      // maplibre-gl 的 Marker.addTo() 内部会同步调用 _update()，其中直接读
      // this._lngLat.lng——构造时不带初始坐标就先 addTo() 会在这里崩溃
      // （官方所有示例都是 .setLngLat(...).addTo(map) 这个顺序，不能反过来）。
      const marker = markerRef.current ?? createFieldOfViewMarker().setLngLat([lng, lat]).addTo(map);
      markerRef.current = marker;
      marker.setLngLat([lng, lat]).setRotation(image.compassAngle ?? 0);
      if (minimapRef.current) {
        minimapMarkerRef.current?.setLngLat([lng, lat]);
        minimapRef.current.jumpTo({ center: [lng, lat], zoom: 16 });
      }
      if (suppressFlyToRef.current) {
        suppressFlyToRef.current = false;
        // 首次打开不做平滑飞行动画（用户就是在这附近点开的），但仍需立即把
        // 缩放级别提到能渲染高亮点的层级（image/active-image 图层
        // minzoom:14）——否则从低缩放级别的 overview/sequence 点开街景时，
        // 地图上永远不会出现"当前正在看哪个点"的高亮，用户无法定位。
        map.jumpTo({ center: [lng, lat], zoom: Math.max(map.getZoom(), 17) });
        return;
      }
      map.flyTo({ center: [lng, lat], zoom: Math.max(map.getZoom(), 17), duration: 600 });
    };

    const initialise = async () => {
      if (viewerRef.current) {
        viewerRef.current.moveTo(imageId).catch(() => {
          // A rapid second click can cancel the previous navigation; leave the current image visible.
        });
        return;
      }
      suppressFlyToRef.current = true;
      await resolveUnlessCancelled(import("mapillary-js/dist/mapillary.css"), () => cancelled);
      const module = await resolveUnlessCancelled(import("mapillary-js"), () => cancelled);
      if (!module || !containerRef.current) return;
      const viewer = new module.Viewer({
        accessToken: activeMapillaryKey(),
        container: containerRef.current,
        imageId,
        component: { cover: false, sequence: { visible: true } },
      });
      if (cancelled) {
        viewer.remove();
        return;
      }
      viewerRef.current = viewer;
      viewer.on("image", syncImage);
    };

    void initialise();
    return () => { cancelled = true; };
  }, [map, openImageId]);

  useEffect(() => () => {
    viewerRef.current?.remove();
    viewerRef.current = null;
    markerRef.current?.remove();
    markerRef.current = null;
    clearActiveImage(map);
  }, [map]);

  // 右下角当前位置小地图：独立于主地图和查看器的一个轻量 MapLibre 实例，
  // 只读展示、禁用所有交互，随影像切换重新定位。
  useEffect(() => {
    if (!openImageId || !showMinimap || !minimapElRef.current) return;
    const mm = new maplibregl.Map({
      container: minimapElRef.current,
      style: MINIMAP_STYLE,
      center: lastLngLatRef.current ? [lastLngLatRef.current.lng, lastLngLatRef.current.lat] : [0, 0],
      zoom: 16,
      interactive: false,
      attributionControl: false,
    });
    minimapRef.current = mm;
    // 同上：必须先 setLngLat 再 addTo，否则 addTo 内部同步的 _update() 会在
    // this._lngLat 还是 undefined 时崩溃。
    const initialLngLat: [number, number] = lastLngLatRef.current
      ? [lastLngLatRef.current.lng, lastLngLatRef.current.lat] : [0, 0];
    minimapMarkerRef.current = createMinimapMarker().setLngLat(initialLngLat).addTo(mm);
    return () => {
      minimapMarkerRef.current?.remove();
      minimapMarkerRef.current = null;
      mm.remove();
      minimapRef.current = null;
    };
  }, [openImageId, showMinimap]);

  // 拍摄者/拍摄时间 + 同一地点不同日期版本：只在真正切换到一张新影像时才
  // 重新请求（不随查看器内部的其他事件重复触发），按 imageId 做内存缓存
  // 避免在几张图之间来回切换时重复打请求。
  useEffect(() => {
    if (!currentId || !lastLngLatRef.current) return;
    const { lng, lat } = lastLngLatRef.current;
    const seq = ++requestSeqRef.current;
    const cached = metaCacheRef.current.get(currentId);
    setMeta(cached ?? null);
    setVariants(null);

    (async () => {
      try {
        const [m, v] = await Promise.all([
          cached ? Promise.resolve(cached) : fetchImageMeta(currentId),
          fetchDateVariants(lng, lat),
        ]);
        if (seq !== requestSeqRef.current) return;
        if (m) { metaCacheRef.current.set(currentId, m); setMeta(m); }
        setVariants(v.length > 1 ? v : null);
      } catch {
        if (seq === requestSeqRef.current) setVariants(null);
      }
    })();
  }, [currentId]);

  if (!openImageId) return null;

  const w = clamp(panelW, PANEL_MIN_W, PANEL_MAX_W);
  const h = clamp(panelH, PANEL_MIN_H, PANEL_MAX_H);
  const vw = typeof window !== "undefined" ? viewportW() : 1280;
  const vh = typeof window !== "undefined" ? viewportH() : 720;
  const defaultX = vw - w - 14;
  const defaultY = vh - h - 46;
  const x = clamp(panelX ?? defaultX, 0, Math.max(0, vw - w));
  const y = clamp(panelY ?? defaultY, 0, Math.max(0, vh - h));

  const resizeInnerMaps = () => {
    // CSS 驱动的容器尺寸变化（全屏切换/拖拽改变大小）不一定触发 mapillary-js/
    // MapLibre 各自的自动尺寸探测，手动补一次 resize() 保证画面不被拉伸/裁切。
    requestAnimationFrame(() => {
      viewerRef.current?.resize();
      minimapRef.current?.resize();
    });
  };

  const startDrag = (e: React.MouseEvent) => {
    if (fullscreen) return;
    e.preventDefault();
    const sx = e.clientX, sy = e.clientY, ox = x, oy = y;
    const move = (ev: MouseEvent) => {
      setPanelPos(
        clamp(ox + toCssPx(ev.clientX - sx), 0, Math.max(0, viewportW() - w)),
        clamp(oy + toCssPx(ev.clientY - sy), 0, Math.max(0, viewportH() - h)),
      );
    };
    const up = () => { window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up); };
    window.addEventListener("mousemove", move); window.addEventListener("mouseup", up);
  };

  const startResize = (e: React.MouseEvent) => {
    if (fullscreen) return;
    e.preventDefault(); e.stopPropagation();
    const sx = e.clientX, sy = e.clientY, ow = w, oh = h;
    const move = (ev: MouseEvent) => {
      const maxW = Math.min(PANEL_MAX_W, viewportW() - x);
      const maxH = Math.min(PANEL_MAX_H, viewportH() - y);
      setPanelSize(
        clamp(ow + toCssPx(ev.clientX - sx), PANEL_MIN_W, maxW),
        clamp(oh + toCssPx(ev.clientY - sy), PANEL_MIN_H, maxH),
      );
      resizeInnerMaps();
    };
    const up = () => { window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up); };
    window.addEventListener("mousemove", move); window.addEventListener("mouseup", up);
  };

  const toggleFullscreen = () => {
    setFullscreen((f) => !f);
    resizeInnerMaps();
  };

  const handleDownload = async () => {
    if (downloadState === "loading") return;
    const imageId = openImageId;
    setDownloadState("loading");
    try {
      const token = activeMapillaryKey();
      const meta = await fetch(
        `https://graph.mapillary.com/${imageId}?access_token=${encodeURIComponent(token)}&fields=thumb_2048_url,thumb_original_url`,
      );
      if (!meta.ok) throw new Error(String(meta.status));
      const data = await meta.json();
      const url: string | undefined = data.thumb_original_url || data.thumb_2048_url;
      if (!url) throw new Error("no-url");
      const imgRes = await fetch(url);
      if (!imgRes.ok) throw new Error(String(imgRes.status));
      const blob = await imgRes.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objectUrl;
      a.download = `mapillary-${imageId}.jpg`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objectUrl);
      setDownloadState("idle");
    } catch {
      setDownloadState("error");
      setTimeout(() => setDownloadState("idle"), 2500);
    }
  };

  const headerBtn: React.CSSProperties = {
    flexShrink: 0, width: 22, height: 22, display: "flex", alignItems: "center", justifyContent: "center",
    cursor: "pointer", background: "transparent", border: "1px solid var(--border-2, var(--border))",
    borderRadius: 3, color: "var(--text-2)", padding: 0,
  };

  // 独立的底部窄条承载缩放手柄——不与 mapillary-js 自己的内部 UI
  // （序列播放条/版权链接等，会盖在查看器容器右下角吞掉鼠标事件）
  // 共用同一块区域，保证拖拽缩放在任何情况下都能生效。全屏时不需要
  // 手动改尺寸，隐藏该条。
  return (
    <div style={{
      position: fullscreen ? "fixed" : "absolute",
      left: fullscreen ? 0 : x, top: fullscreen ? 0 : y,
      right: fullscreen ? 0 : undefined, bottom: fullscreen ? 0 : undefined,
      zIndex: fullscreen ? 90 : 24,
      width: fullscreen ? "100%" : w, height: fullscreen ? "100%" : h,
      display: "flex", flexDirection: "column",
      background: "var(--bg-1)", border: fullscreen ? "none" : "1px solid var(--border-strong)",
      backdropFilter: "blur(20px)", boxShadow: fullscreen ? "none" : "var(--shadow)",
    }}>
      <div
        onMouseDown={startDrag}
        style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 10px",
          borderBottom: "1px solid var(--border)", cursor: fullscreen ? "default" : "move", userSelect: "none" }}
      >
        <span style={{ flex: 1, minWidth: 0, fontSize: 11, fontWeight: 700, color: "var(--text-1)" }}>{t("title")}</span>
        <button type="button" aria-label={showInfo ? t("hideInfo") : t("showInfo")}
          title={showInfo ? t("hideInfo") : t("showInfoTitle")}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={() => setShowInfo((v) => !v)}
          style={{ ...headerBtn, color: showInfo ? "var(--live, #44ff88)" : "var(--text-2)",
            borderColor: showInfo ? "var(--live, #44ff88)" : "var(--border-2, var(--border))" }}>
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
            <circle cx="8" cy="8" r="6.2" />
            <path d="M8 7.2 V11.2" strokeLinecap="round" />
            <circle cx="8" cy="4.9" r="0.9" fill="currentColor" stroke="none" />
          </svg>
        </button>
        <button type="button" aria-label={showMinimap ? t("hideMinimap") : t("showMinimap")}
          title={showMinimap ? t("hideMinimap") : t("showMinimap")}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={() => setShowMinimap(!showMinimap)}
          style={{ ...headerBtn, color: showMinimap ? "var(--live, #44ff88)" : "var(--text-2)",
            borderColor: showMinimap ? "var(--live, #44ff88)" : "var(--border-2, var(--border))" }}>
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3">
            <path d="M2 4 L6 2.5 L10 4 L14 2.5 V12 L10 13.5 L6 12 L2 13.5 Z" />
            <path d="M6 2.5 L6 12 M10 4 L10 13.5" />
          </svg>
        </button>
        <button type="button" aria-label={downloadState === "error" ? t("downloadFailedRetry") : t("downloadImage")}
          title={downloadState === "error" ? t("downloadFailedRetry") : t("downloadImage")}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={handleDownload}
          disabled={downloadState === "loading"}
          style={{ ...headerBtn, color: downloadState === "error" ? "var(--red, #ff5a5a)" : "var(--text-2)",
            opacity: downloadState === "loading" ? 0.5 : 1, cursor: downloadState === "loading" ? "default" : "pointer" }}>
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
            <path d="M8 2 V10 M4.5 6.5 L8 10 L11.5 6.5 M3 13 H13" />
          </svg>
        </button>
        <button type="button" aria-label={fullscreen ? t("exitFullscreen") : t("enterFullscreen")} title={fullscreen ? t("exitFullscreen") : t("enterFullscreen")}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={toggleFullscreen}
          style={headerBtn}>
          {fullscreen
            ? <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M6 2 V6 H2 M10 2 V6 H14 M6 14 V10 H2 M10 14 V10 H14" /></svg>
            : <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M2 6 V2 H6 M10 2 H14 V6 M14 10 V14 H10 M6 14 H2 V10" /></svg>}
        </button>
        <button type="button" aria-label={t("closeViewer")} onMouseDown={(e) => e.stopPropagation()} onClick={() => useStreetviewStore.getState().close()} style={{ padding: 0, border: 0, background: "transparent", color: "var(--text-dim)", fontSize: 18, lineHeight: 1, cursor: "pointer" }}>×</button>
      </div>
      <div style={{ flex: 1, minHeight: 0, minWidth: 0, position: "relative" }}>
        <div ref={containerRef} style={{ position: "absolute", inset: 0 }} />
        {showMinimap && (
          <div
            ref={minimapElRef}
            style={{ position: "absolute", right: 10, bottom: 10, width: 130, height: 130, zIndex: 2,
              border: "1px solid var(--border-strong)", borderRadius: 3, overflow: "hidden", boxShadow: "0 2px 10px rgba(0,0,0,0.5)" }}
          />
        )}
        {showInfo && (
          <div style={{
            position: "absolute", left: 10, top: 10, zIndex: 3, maxWidth: 260,
            background: "var(--bg-1)", border: "1px solid var(--border-strong)", borderRadius: 3,
            padding: "8px 10px", fontSize: 10.5, color: "var(--text-1)", backdropFilter: "blur(10px)",
            pointerEvents: "auto",
          }}>
            {!meta ? (
              <div style={{ color: "var(--text-3)" }}>{t("loadingInfo")}</div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                <div>{t("creator")}<span style={{ color: "var(--text-1)", fontWeight: 600 }}>{meta.creatorUsername || t("unknown")}</span></div>
                <div>{t("capturedAt")}<span style={{ color: "var(--text-1)", fontWeight: 600 }}>
                  {meta.capturedAt ? dtf.format(meta.capturedAt) : t("unknown")}
                </span></div>
                {meta.width && meta.height && (
                  <div>{t("resolution")}<span style={{ color: "var(--text-1)", fontWeight: 600 }}>{nf.format(meta.width)}×{nf.format(meta.height)}</span></div>
                )}
                <div style={{ color: "var(--text-3)", fontSize: 9, fontFamily: "var(--font-mono)" }}>{currentId}</div>
              </div>
            )}
            {variants && variants.length > 1 && (
              <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px solid var(--border)" }}>
                <div style={{ color: "var(--text-3)", marginBottom: 5 }}>{t("dateVariants", { n: variants.length })}</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                  {variants.map((v) => {
                    const active = v.id === currentId;
                    return (
                      <button key={v.id} type="button"
                        disabled={active}
                        onClick={() => useStreetviewStore.getState().open(v.id)}
                        title={fmtDate(v.capturedAt)}
                        style={{
                          padding: "3px 6px", fontSize: 9.5, fontFamily: "var(--font-mono)",
                          border: `1px solid ${active ? "var(--live, #44ff88)" : "var(--border-2, var(--border))"}`,
                          background: active ? "var(--accent-dim)" : "transparent",
                          color: active ? "var(--live, #44ff88)" : "var(--text-2)",
                          cursor: active ? "default" : "pointer",
                        }}>
                        {new Date(v.capturedAt).toISOString().slice(0, 10)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      {!fullscreen && (
        <div
          onMouseDown={startResize}
          title={t("dragResize")}
          style={{ flexShrink: 0, height: 13, display: "flex", alignItems: "center", justifyContent: "flex-end",
            padding: "0 3px", borderTop: "1px solid var(--border)", cursor: "nwse-resize" }}
        >
          <svg width="13" height="13" viewBox="0 0 13 13" style={{ opacity: 0.6 }}>
            <path d="M11 2 L2 11 M11 6.5 L6.5 11 M11 11 L11 11" stroke="var(--text-2)" strokeWidth="1.4" />
          </svg>
        </div>
      )}
    </div>
  );
}
