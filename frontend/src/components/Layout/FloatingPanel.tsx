/**
 * 通用可拖动/可调整大小的浮窗外壳（原本是 DetailPanel.tsx 里 MeteogramModal 专用的实现，
 * 现在「历史气象参考」也要用同一套浮窗，抽成共享组件，避免两份几乎一样的拖拽/缩放代码分叉）。
 *
 * 用 createPortal 传送到 document.body：面板容器自身多为 position:absolute + z-index 的
 * 定位元素，会给所有子孙建立新的层叠上下文——position:fixed 只是脱离文档流定位到视口，
 * 并不会脱离这个层叠上下文，浮窗写多高的 z-index 都只在容器内部生效，打不过地图工具栏等
 * 处于更高层叠上下文的兄弟节点。传送到 body 后就是顶层的普通兄弟节点，z-index 才真正按
 * 字面数值比较。
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useCatalog } from "../../i18n/catalog";
import { P6A_LAYOUT } from "../../i18n/catalogs/p6aLayout";
import { toCssPx, viewportW, viewportH } from "../../utils/pageZoom";

export interface PanelGeom { x: number | null; y: number; w: number; h: number }

/** 每个浮窗调用方自己维护一个模块级 geom 对象（不是 state）：关闭再打开时沿用上次拖动/缩放后的位置和大小。 */
export function makePanelGeom(w: number, h: number, y = 60): PanelGeom {
  return { x: null, y, w, h };
}

const clampNum = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 浮窗顶部通用的"采样地点/经纬度/数据时间"说明行——多个图表浮窗（48 小时气象图、
 * 历史气象参考…）共用同一种措辞。timeCaption 区分"数据生成时间"/"数据更新时间"等。 */
export function PanelSampleMeta({ placeName, lat, lon, timeLabel, timeCaption }: {
  placeName: string | null; lat: number; lon: number; timeLabel: string | null; timeCaption: string;
}) {
  const t = useCatalog(P6A_LAYOUT, "p6aLayout");
  return (
    <>
      <div>
        {t("commonSamplingLocation")}<span style={{ color: "var(--text-1)" }}>{placeName ?? t("commonUnknownLocation")}</span>
        {t("commonCoordinates")}<span style={{ fontFamily: "var(--font-mono)" }}>{Math.abs(lat).toFixed(3)}°{lat >= 0 ? "N" : "S"} {Math.abs(lon).toFixed(3)}°{lon >= 0 ? "E" : "W"}</span>
      </div>
      {timeLabel && <div>{timeCaption}：<span style={{ fontFamily: "var(--font-mono)" }}>{timeLabel}</span></div>}
    </>
  );
}

/** ISO 时间字符串 → 本地时间展示；解析失败原样返回。 */
export function localTimeLabel(iso: string | null): string | null {
  if (!iso) return null;
  try { return new Date(iso).toLocaleString(); } catch { return iso; }
}

export default function FloatingPanel({
  title, meta, onClose, ariaLabel, geom, minW = 460, minH = 360, zIndex = 500, children,
}: {
  title: string;
  /** 头部下方一行说明，例如采样地点/经纬度/数据时间。 */
  meta?: ReactNode;
  onClose: () => void;
  ariaLabel: string;
  geom: PanelGeom;
  minW?: number;
  minH?: number;
  zIndex?: number;
  /** 内容区；contentSize 是内容区实测的可用宽高（px），用于需要自己按容器尺寸拉伸的图表。 */
  children: (contentSize: { w: number; h: number } | null) => ReactNode;
}) {
  const t = useCatalog(P6A_LAYOUT, "p6aLayout");
  const [, force] = useState(0);
  const contentRef = useRef<HTMLDivElement>(null);
  const [contentSize, setContentSize] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const measure = () => { const w = el.clientWidth, h = el.clientHeight; if (w > 0 || h > 0) setContentSize({ w, h }); };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const vw = typeof window === "undefined" ? 1280 : viewportW();
  const vh = typeof window === "undefined" ? 800 : viewportH();
  const w = clampNum(geom.w, minW, Math.max(minW, vw));
  const h = clampNum(geom.h, minH, Math.max(minH, vh));
  if (geom.x == null) geom.x = Math.max(0, vw - w - 16);
  const x = clampNum(geom.x, 0, Math.max(0, vw - w));
  const y = clampNum(geom.y, 0, Math.max(0, vh - 60));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const startDrag = (e: React.MouseEvent) => {
    e.preventDefault();
    const sx = e.clientX, sy = e.clientY, ox = x, oy = y;
    const move = (ev: MouseEvent) => {
      geom.x = clampNum(ox + toCssPx(ev.clientX - sx), 0, Math.max(0, viewportW() - w));
      geom.y = clampNum(oy + toCssPx(ev.clientY - sy), 0, Math.max(0, viewportH() - 60));
      force((n) => n + 1);
    };
    const up = () => { window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up); };
    window.addEventListener("mousemove", move); window.addEventListener("mouseup", up);
  };
  const startResize = (e: React.MouseEvent) => {
    e.preventDefault(); e.stopPropagation();
    const sx = e.clientX, sy = e.clientY, ow = w, oh = h;
    const move = (ev: MouseEvent) => {
      geom.w = clampNum(ow + toCssPx(ev.clientX - sx), minW, Math.max(minW, viewportW() - x));
      geom.h = clampNum(oh + toCssPx(ev.clientY - sy), minH, Math.max(minH, viewportH() - y));
      force((n) => n + 1);
    };
    const up = () => { window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up); };
    window.addEventListener("mousemove", move); window.addEventListener("mouseup", up);
  };

  const panel = (
    <div role="dialog" aria-modal="false" aria-label={ariaLabel} style={{
      position: "fixed", left: x, top: y, width: w, height: h, zIndex,
      display: "flex", flexDirection: "column", background: "var(--bg-1)",
      border: "1px solid var(--border-strong)", boxShadow: "var(--shadow)", backdropFilter: "blur(20px)",
    }}>
      <div onMouseDown={startDrag} style={{
        display: "flex", alignItems: "center", gap: 6, padding: "7px 10px", borderBottom: "1px solid var(--border)",
        cursor: "move", userSelect: "none", flexShrink: 0,
      }}>
        <span style={{ flex: 1, minWidth: 0, fontSize: 11, fontWeight: 700, color: "var(--text-1)" }}>{title}</span>
        <button type="button" aria-label={t("commonCloseFloat")} title={t("commonCloseEsc")} onMouseDown={(e) => e.stopPropagation()} onClick={onClose} style={{
          width: 22, height: 22, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center",
          cursor: "pointer", background: "transparent", border: "1px solid var(--border-2)",
          borderRadius: 3, color: "var(--text-2)", padding: 0,
        }}>
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M3 3 L13 13 M13 3 L3 13" /></svg>
        </button>
      </div>
      {meta && (
        <div style={{ padding: "6px 10px", borderBottom: "1px solid var(--border)", fontSize: 10, color: "var(--text-2)", lineHeight: 1.6, flexShrink: 0 }}>
          {meta}
        </div>
      )}
      <div ref={contentRef} style={{ flex: 1, minHeight: 0, overflow: "auto", padding: "10px 12px 12px" }}>
        {children(contentSize)}
      </div>
      <div onMouseDown={startResize} title={t("commonResize")} style={{
        position: "absolute", right: 0, bottom: 0, width: 14, height: 14, cursor: "nwse-resize",
        background: "linear-gradient(135deg, transparent 50%, var(--border-strong) 50%)",
      }} />
    </div>
  );
  return createPortal(panel, document.body);
}
