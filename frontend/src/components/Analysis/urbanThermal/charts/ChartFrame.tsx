/**
 * 看板图表的共用外框：标题、「图表 / 数据表」切换、常驻图例、宽度测量。
 * 配色令牌见 Dashboard.tsx 的 THEME_CSS（.ut-dash 作用域内的 --ut-* 自定义属性）。
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useCatalog } from "../../../../i18n/catalog";
import { MACRO_CHART_TEXT } from "../../../../i18n/catalogs/macroCharts";

export interface LegendItem {
  label: string;
  /** CSS 颜色（通常 var(--ut-s1)） */
  color: string;
  /** SVG dasharray，与图内线型一致（第二编码，色弱友好） */
  dash?: string;
  kind?: "line" | "swatch";
}

export interface TableData {
  head: string[];
  rows: Array<Array<string | number>>;
}

/** 测量元素宽度（无 ResizeObserver 的环境回退到 fallback）。 */
export function useElementWidth<T extends HTMLElement>(fallback = 360): [React.RefObject<T>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => { const cw = el.clientWidth; if (cw > 0) setW(Math.floor(cw)); };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

export const prefersReducedMotion = () =>
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function LegendSwatch({ item }: { item: LegendItem }) {
  if (item.kind === "swatch") {
    return <i aria-hidden style={{ width: 10, height: 10, background: item.color, display: "inline-block", borderRadius: 1 }} />;
  }
  return (
    <svg aria-hidden width="20" height="8" style={{ flexShrink: 0 }}>
      <line x1="0" y1="4" x2="20" y2="4" stroke={item.color} strokeWidth="2" strokeDasharray={item.dash} />
    </svg>
  );
}

export function Legend({ items }: { items: LegendItem[] }) {
  if (items.length < 2) return null;
  return (
    <div style={{ display: "flex", gap: "3px 12px", flexWrap: "wrap", margin: "4px 0 2px" }}>
      {items.map((it) => (
        <span key={it.label} style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 10.5, color: "var(--ut-ink2)" }}>
          <LegendSwatch item={it} />{it.label}
        </span>
      ))}
    </div>
  );
}

export function DataTable({ data, caption }: { data: TableData; caption: string }) {
  return (
    <div style={{ maxHeight: 260, overflow: "auto", border: "1px solid var(--ut-grid)" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 10.5, fontVariantNumeric: "tabular-nums", color: "var(--ut-ink)" }}>
        <caption style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>{caption}</caption>
        <thead>
          <tr>
            {data.head.map((h) => (
              <th key={h} scope="col" style={{ position: "sticky", top: 0, background: "var(--ut-surface)", textAlign: "right", fontWeight: 600,
                color: "var(--ut-ink2)", padding: "3px 6px", borderBottom: "1px solid var(--ut-axis)", whiteSpace: "nowrap" }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((row, i) => (
            <tr key={i}>
              {row.map((c, j) => (
                <td key={j} style={{ textAlign: j === 0 ? "left" : "right", padding: "2px 6px", borderBottom: "1px solid var(--ut-grid)", whiteSpace: "nowrap" }}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface FrameProps {
  title: string;
  subtitle?: string;
  legend?: LegendItem[];
  table: TableData;
  /** 图表主体；width 为容器实测宽度（px），height 仅在 fill=true 时给出实测可用高度（px），否则为 null。 */
  children: (width: number, height: number | null) => ReactNode;
  footnote?: ReactNode;
  /**
   * 由外部容器（例如可拖动缩放的浮窗）撑满高度时打开——整块 <section> 变成 flex:1 的
   * 纵向弹性容器，内容区跟着量出真实可用高度并通过 children 的第二个参数交给图表本身，
   * 用来把 SVG 画得更高，而不是只把外层容器撑高、图表还是老的固定尺寸、下面空出一大块。
   * 默认 false：保持原有"高度由内容撑开"的行为，不影响任何既有调用方。
   */
  fill?: boolean;
}

export default function ChartFrame({ title, subtitle, legend = [], table, children, footnote, fill = false }: FrameProps) {
  const t = useCatalog(MACRO_CHART_TEXT, "macroCharts");
  const [view, setView] = useState<"chart" | "table">("chart");
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [height, setHeight] = useState<number | null>(null);
  useEffect(() => {
    if (!fill) { setHeight(null); return; }
    const el = ref.current;
    if (!el) return;
    const measure = () => { const h = el.clientHeight; if (h > 0) setHeight(h); };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fill, ref]);
  const btn = (v: "chart" | "table", label: string) => (
    <button type="button" aria-pressed={view === v} onClick={() => setView(v)}
      style={{
        padding: "1px 7px", fontSize: 10, cursor: "pointer", borderRadius: 2,
        border: "1px solid " + (view === v ? "var(--ut-ink2)" : "var(--ut-grid)"),
        background: view === v ? "var(--ut-grid)" : "transparent", color: view === v ? "var(--ut-ink)" : "var(--ut-ink2)",
      }}>{label}</button>
  );
  return (
    <section style={{
      border: "1px solid var(--ut-grid)", background: "var(--ut-surface)", padding: "8px 10px 7px", minWidth: 0,
      ...(fill ? { display: "flex", flexDirection: "column", flex: "1 1 auto", minHeight: 0 } : null),
    }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexShrink: 0 }}>
        <h3 style={{ flex: 1, minWidth: 0, margin: 0, fontSize: 12, fontWeight: 700, color: "var(--ut-ink)" }}>{title}</h3>
        <span style={{ display: "inline-flex", gap: 3 }}>{btn("chart", t("chart"))}{btn("table", t("table"))}</span>
      </div>
      {subtitle && <div style={{ fontSize: 10, color: "var(--ut-muted)", marginTop: 1, flexShrink: 0 }}>{subtitle}</div>}
      {view === "chart" && <Legend items={legend} />}
      <div ref={ref} style={fill ? { marginTop: 4, minWidth: 0, flex: 1, minHeight: 0 } : { marginTop: 4, minWidth: 0 }}>
        {view === "chart" ? children(width, height) : <DataTable data={table} caption={title} />}
      </div>
      {footnote && <div style={{ fontSize: 9.5, color: "var(--ut-muted)", marginTop: 4, lineHeight: 1.5, flexShrink: 0 }}>{footnote}</div>}
    </section>
  );
}

/** 悬停提示浮层（HTML，绝对定位在图表容器内）；x/y 为容器内像素。 */
export function Tip({ x, y, width, children }: { x: number; y: number; width: number; children: ReactNode }) {
  const flip = x > width * 0.6;
  return (
    <div role="tooltip" style={{
      position: "absolute", top: Math.max(0, y), pointerEvents: "none", zIndex: 5,
      left: flip ? undefined : x + 12, right: flip ? width - x + 12 : undefined,
      background: "var(--ut-tipbg)", border: "1px solid var(--ut-axis)", borderRadius: 3,
      padding: "5px 8px", fontSize: 10.5, lineHeight: 1.55, color: "var(--ut-ink)",
      whiteSpace: "nowrap", boxShadow: "0 2px 10px rgba(0,0,0,0.35)",
    }}>{children}</div>
  );
}

export const AXIS_FONT = 10;
export const axisText: React.CSSProperties = { fontSize: AXIS_FONT, fill: "var(--ut-muted)", fontVariantNumeric: "tabular-nums" };
