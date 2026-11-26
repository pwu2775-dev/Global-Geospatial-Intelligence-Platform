import { useEffect, useState, type MouseEvent } from "react";
import { formatNumber, useI18n, type Language } from "../../i18n";
import { textOf, useCatalog } from "../../i18n/catalog";
import { MACRO_CHART_TEXT } from "../../i18n/catalogs/macroCharts";
import { P6B_POWER_MACRO_TEXT } from "../../i18n/catalogs/p6bPowerMacro";
import { currentLanguage } from "../../i18n/store";
import { timeAxisTicks } from "../../utils/timeAxis";
import ChartFrame, { Tip, axisText } from "../Analysis/urbanThermal/charts/ChartFrame";
import { linearScale, niceTicks } from "../../utils/urbanThermal/chartScales";

export interface MacroTrendChartProps {
  tickFormatter?: (period: string) => string;
  primaryName?: string;
  additionalSeries?: { code: string; name: string; values: (number | null)[]; color: string }[];
  times: string[];
  values: (number | null)[];
  label: string;
  unit: string;
  source: string;
  large?: boolean;
  /** 撑满父容器高度（可拖动缩放浮窗 / 等高卡片网格用）：SVG 高度取 ChartFrame
   *  实测内容高度，而不是固定 220/280。**只在父容器高度由外部固定时使用**——
   *  若容器高度随内容变化，测量会形成"撑高→再测量"的正反馈循环。
   *  缺省 false，既有调用方行为不变。 */
  fill?: boolean;
  /** 平滑曲线（Catmull-Rom 转三次贝塞尔）；缺省 false = 原始折线。 */
  smooth?: boolean;
  onSelectPeriod?: (period: string) => void;
  selectedPeriod?: string | null;
}
export interface MacroCompareChartProps {
  rows: { code: string; name: string; flag: string | null; value: number | null; period: string | null; status: string }[];
  label: string;
  unit: string;
  source: string;
  period: string | null;
  onSelectCountry?: (code: string) => void;
}
const at = (id: string) => textOf(currentLanguage(), P6B_POWER_MACRO_TEXT[id], "p6bPowerMacro", id);
const INDEX_UNIT = P6B_POWER_MACRO_TEXT.unitIndex["zh-CN"];
const valid = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);
const raw = (v: number | null | undefined, unit: string, language: Language) => valid(v) ? `${v !== 0 && Math.abs(v) < 1e-20 ? String(v) : v.toLocaleString(language, { maximumFractionDigits: 20 })} ${unit}` : MACRO_CHART_TEXT.noData[language];
const compact = (v: number, language: Language) => {
  if (language !== "zh-CN") return v.toLocaleString(language, { notation: "compact", maximumFractionDigits: 2 });
  const a = Math.abs(v);
  const [divisor, suffix] = a >= 1e12 ? [1e12, at("magnitudeTrillion")] : a >= 1e8 ? [1e8, at("magnitudeHundredMillion")] : a >= 1e4 ? [1e4, at("magnitudeTenThousand")] : [1, ""];
  return `${(v / Number(divisor)).toLocaleString("zh-CN", { maximumFractionDigits: 2 })}${suffix}`;
};
const STATUS_KEYS: Record<string, string> = { ok: "available", failed: "failed", missing: "missing" };
const controlStyle = { padding: "2px 8px", fontSize: "0.85em", border: "1px solid var(--ut-grid)", background: "transparent", color: "var(--ut-ink2)", cursor: "pointer" };

/** Catmull-Rom → 三次贝塞尔：视觉平滑且严格经过每个数据点；单段（缺失断开）各自成路径。 */
function buildPath(pts: { x: number; y: number }[], smooth: boolean): string {
  if (!pts.length) return "";
  if (!smooth || pts.length < 3) return pts.map((p, i) => `${i ? "L" : "M"}${p.x},${p.y}`).join(" ");
  let d = `M${pts[0].x},${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1x = p1.x + (p2.x - p0.x) / 6, c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6, c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C${c1x.toFixed(2)},${c1y.toFixed(2)} ${c2x.toFixed(2)},${c2y.toFixed(2)} ${p2.x},${p2.y}`;
  }
  return d;
}

/** Shared urbanThermal frame and scales; keep missing periods in the series to break paths. */
export function MacroTrendChart({ times, values, label, unit, source, large, fill, smooth, onSelectPeriod, selectedPeriod, primaryName, additionalSeries, tickFormatter }: MacroTrendChartProps) {
  const { language } = useI18n();
  const tx = useCatalog(MACRO_CHART_TEXT, "macroCharts");
  const [range, setRange] = useState<[number, number] | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const [brush, setBrush] = useState<{ start: number; end: number } | null>(null);
  useEffect(() => { setRange(null); setHover(null); setPinned(null); setBrush(null); }, [times, values, label]);
  const start = Math.min(range?.[0] ?? 0, Math.max(0, times.length - 1));
  const end = Math.min(range?.[1] ?? times.length - 1, times.length - 1);
  const indices = times.map((_, i) => i).slice(start, end + 1);
  const lines = [{ code: "primary", name: primaryName ?? label, values, color: "var(--ut-s1)" }, ...(additionalSeries ?? [])];
  const nums = lines.flatMap(line => indices.map(i => line.values[i])).filter(valid);
  const requested = selectedPeriod ?? pinned;
  const chosen = requested && times.includes(requested) ? requested : null;
  const pinnedIndex = chosen == null ? -1 : times.indexOf(chosen);
  const active = hover ?? (pinnedIndex >= start && pinnedIndex <= end ? pinnedIndex : null);
  const select = (i: number) => { setPinned(times[i]); onSelectPeriod?.(times[i]); };
  return <div className="macro-plot" style={fill ? { flex: "1 1 auto", minHeight: 0, display: "flex", flexDirection: "column" } : undefined}><ChartFrame fill={fill} title={`${label}（${unit}）`}
    subtitle={times.length ? tx("timeSpan", { first: times[start], last: times[end], observations: formatNumber(nums.length, language), periods: formatNumber(indices.length, language) }) : tx("emptySeries")}
    table={additionalSeries?.length ? { head: [tx("period"), ...lines.map(line => `${line.name}（${unit}）`)], rows: [...indices].reverse().map(i => [times[i], ...lines.map(line => raw(line.values[i], unit, language))]) } : { head: [tx("period"), `${unit === INDEX_UNIT ? tx("indexValue") : tx("rawValue")}（${unit}）`, tx("status")], rows: [...indices].reverse().map(i => [times[i], raw(values[i], unit, language), valid(values[i]) ? tx("observation") : tx("missing")]) }}
    footnote={<>{tx("trendNote", { source })}</>}>
    {(width, height) => {
      const W = Math.max(280, width);
      // fill 模式：SVG 吃掉内容区实测高度（扣除图例/范围控件约占 70px），既有模式高度不变。
      // 注意 fill 只能在"父容器高度由外部固定"的场景使用，否则测量会正反馈撑高（见 Props 注释）。
      const H = Math.max(180, Math.min(520, fill ? (height ?? 220) - 70 : large ? 280 : 220));
      const M = { l: 62, r: 16, t: 16, b: 32 }, plotW = W - M.l - M.r;
      const x = linearScale([start, end], [M.l, W - M.r]);
      const { ticks, niceMin, niceMax } = niceTicks(nums.length ? Math.min(...nums) : 0, nums.length ? Math.max(...nums) : 1, 4);
      const y = linearScale([niceMin, niceMax], [H - M.b, M.t]);
      // 缺失期断开成段，段内可平滑（平滑曲线仍严格经过每个数据点）
      const pathFor = (vals: (number | null)[]) => {
        const segs: { x: number; y: number }[][] = [];
        let cur: { x: number; y: number }[] = [];
        for (const i of indices) {
          const v = vals[i];
          if (valid(v)) cur.push({ x: x(i), y: y(v) });
          else if (cur.length) { segs.push(cur); cur = []; }
        }
        if (cur.length) segs.push(cur);
        return segs.map((s) => buildPath(s, !!smooth)).join(" ");
      };
      const path = pathFor(values);
      const timeTicks = timeAxisTicks(times, start, end, plotW, tickFormatter);
      const position = (e: MouseEvent<SVGRectElement>) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const px = M.l + Math.max(0, Math.min(1, (e.clientX - rect.left) / (rect.width || plotW))) * plotW;
        return Math.max(start, Math.min(end, Math.round(x.invert(px))));
      };
      const reset = (n?: number) => { setRange(n ? [Math.max(0, times.length - n), times.length - 1] : null); setHover(null); };
      return <div style={{ position: "relative" }}>
        {additionalSeries?.length ? <div aria-label={tx("legend")} style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 8 }}>{lines.map(line => <span key={line.code} style={{ color: "var(--ut-ink2)", fontSize: ".9em" }}><span style={{ display: "inline-block", width: 14, marginRight: 5, borderTop: `2px solid ${line.color}` }} />{line.name}</span>)}</div> : null}
        <div style={{ display: "flex", gap: 5, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
          <span style={{ color: "var(--ut-muted)", fontSize: "0.85em" }}>{tx("range")}</span>
          <button type="button" style={controlStyle} onClick={() => reset(10)}>{tx("ten")}</button>
          <button type="button" style={controlStyle} onClick={() => reset(30)}>{tx("thirty")}</button>
          <button type="button" style={controlStyle} onClick={() => reset()}>{tx("reset")}</button>
          {chosen && <span style={{ color: "var(--ut-ink2)", fontSize: "0.85em" }}>{tx("pinned", { period: chosen })}</span>}
        </div>
        {!times.length ? <div role="status">{tx("emptyHistory")}</div> : <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label={tx("trendAria", { label, unit })} style={{ display: "block", userSelect: "none" }}>
          {ticks.map(t => <g key={t}><line x1={M.l} x2={W - M.r} y1={y(t)} y2={y(t)} stroke="var(--ut-grid)" /><text x={M.l - 8} y={y(t) + 3} textAnchor="end" style={axisText}>{compact(t, language)}</text></g>)}
          <line x1={M.l} x2={W - M.r} y1={H - M.b} y2={H - M.b} stroke="var(--ut-axis)" />
          {timeTicks.map(t => <text key={t.index} data-testid="macro-time-tick" x={x(t.index)} y={H - 10} textAnchor={t.anchor} style={axisText} aria-label={times[t.index]}>{t.label}<title>{times[t.index]}</title></text>)}
          <path data-testid="macro-trend-path" d={path} fill="none" stroke="var(--ut-s1)" strokeWidth="2" strokeLinejoin="round" />
          {(additionalSeries ?? []).map((line, lineIndex) => <g key={line.code}><path data-testid={`macro-trend-path-${line.code}`} d={pathFor(line.values)} fill="none" stroke={line.color} strokeWidth={2} strokeDasharray={lineIndex % 2 ? "6 3" : undefined} />{indices.filter(i => valid(line.values[i])).map(i => <circle key={i} cx={x(i)} cy={y(line.values[i]!)} r={2.5} fill={line.color} />)}</g>)}
          {indices.filter(i => valid(values[i])).map(i => <circle key={i} data-testid="macro-trend-point" cx={x(i)} cy={y(values[i]!)} r={2.5} fill="var(--ut-s1)" />)}
          {brush && <rect x={Math.min(x(brush.start), x(brush.end))} y={M.t} width={Math.abs(x(brush.start) - x(brush.end))} height={H - M.t - M.b} fill="var(--ut-band)" />}
          {active != null && indices.includes(active) && <g pointerEvents="none"><line x1={x(active)} x2={x(active)} y1={M.t} y2={H - M.b} stroke="var(--ut-ink2)" strokeDasharray="3 3" />{valid(values[active]) && <circle cx={x(active)} cy={y(values[active]!)} r={5} fill="var(--ut-s2)" stroke="var(--ut-surface)" strokeWidth={2} />}</g>}
          <rect data-testid="macro-trend-hit" x={M.l} y={M.t} width={plotW} height={H - M.t - M.b} fill="transparent" tabIndex={0} role="slider"
            aria-label={tx("browse")} aria-valuemin={start} aria-valuemax={end} aria-valuenow={active ?? start} aria-valuetext={`${times[active ?? start]}：${raw(values[active ?? start], unit, language)}`}
            style={{ cursor: "crosshair" }} onFocus={() => setHover(active ?? start)}
            onKeyDown={e => { if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) { e.preventDefault(); setHover(e.key === "Home" ? start : e.key === "End" ? end : Math.max(start, Math.min(end, (active ?? start) + (e.key === "ArrowLeft" ? -1 : 1)))); } else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(active ?? start); } }}
            onMouseMove={e => { const i = position(e); setHover(i); if (brush) setBrush({ ...brush, end: i }); }}
            onMouseDown={e => { const i = position(e); setBrush({ start: i, end: i }); }}
            onMouseUp={e => { const i = position(e); if (brush && Math.abs(i - brush.start) > 1) { setRange([Math.min(i, brush.start), Math.max(i, brush.start)]); setHover(null); } else select(i); setBrush(null); }}
            onClick={e => { if (e.detail === 0) select(position(e)); }}
            onMouseLeave={() => { setHover(null); setBrush(null); }} onBlur={() => setHover(null)} />
        </svg>}
        {active != null && indices.includes(active) && !brush && <Tip x={x(active)} y={38} width={W}><strong>{times[active]}</strong>{lines.map(line => <div key={line.code}><span style={{ color: line.color }}>{line.name}</span>：{raw(line.values[active], unit, language)}</div>)}<div>{tx("missingNote")}</div></Tip>}
        {!!times.length && !nums.length && <div role="status" style={{ color: "var(--ut-muted)" }}>{tx("noObservations")}</div>}
      </div>;
    }}
  </ChartFrame></div>;
}

export function MacroCompareChart({ rows, label, unit, source, period, onSelectCountry }: MacroCompareChartProps) {
  const { language } = useI18n();
  const tx = useCatalog(MACRO_CHART_TEXT, "macroCharts");
  const statusLabel = (status: string) => STATUS_KEYS[status] ? tx(STATUS_KEYS[status]) : status;
  const [hover, setHover] = useState<string | null>(null);
  const vals = rows.map(r => r.value).filter(valid);
  const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
  const scale = linearScale([lo, hi || (lo === 0 ? 1 : 0)], [0, 100]);
  const zero = scale(0);
  return <div className="macro-plot"><ChartFrame title={`${label}（${unit}）`} subtitle={tx("count", { period: period ?? tx("unknownPeriod"), count: formatNumber(rows.length, language) })}
    table={{ head: [tx("economy"), tx("period"), `${tx("rawValue")}（${unit}）`, tx("status")], rows: rows.map(r => [r.name, r.period ?? "—", raw(r.value, unit, language), statusLabel(r.status)]) }}
    footnote={<>{tx("compareNote", { source })}</>}>
    {width => <div role="list" aria-label={tx("compareAria", { label })}>
      <div style={{ display: "flex", justifyContent: "space-between", color: "var(--ut-muted)", fontSize: "0.85em", padding: "0 2px 7px" }}><span>{tx("economyPeriod")}</span><span>{unit}</span></div>
      {rows.map(row => <div key={row.code} role="listitem" style={{ position: "relative" }}>
        <div data-testid={`macro-compare-row-${row.code}`} role={onSelectCountry ? "button" : undefined} tabIndex={0}
          aria-label={`${row.name} ${row.period ?? tx("unknownPeriod")} ${raw(row.value, unit, language)} ${statusLabel(row.status)}`}
          onMouseEnter={() => setHover(row.code)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(row.code)} onBlur={() => setHover(null)}
          onClick={() => onSelectCountry?.(row.code)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelectCountry?.(row.code); } }}
          style={{ display: "grid", gridTemplateColumns: "minmax(90px, 1.1fr) minmax(40px, 1.5fr) minmax(70px, .9fr)", gap: 10, alignItems: "center", minHeight: 42, padding: "4px 2px", borderBottom: "1px solid var(--ut-grid)", cursor: onSelectCountry ? "pointer" : "default", background: hover === row.code ? "var(--ut-grid)" : "transparent" }}>
          <span style={{ minWidth: 0, display: "flex", alignItems: "center", gap: 6 }}>
            {row.flag && <img src={`/media/macro/flag-${row.flag}.svg`} alt={tx("flag", { country: row.name })} style={{ width: 22, height: 15, objectFit: "contain", flexShrink: 0 }} />}
            <span style={{ minWidth: 0 }}><span style={{ display: "block", color: "var(--ut-ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{row.name}</span><span style={{ color: "var(--ut-muted)", fontSize: ".8em" }}>{row.period ?? "—"}</span></span>
          </span>
          <span style={{ position: "relative", height: 16, background: "var(--ut-night)" }}>
            <span data-testid={`macro-zero-${row.code}`} style={{ position: "absolute", left: `${zero}%`, top: -3, bottom: -3, borderLeft: "1px solid var(--ut-axis)" }} />
            {valid(row.value) && (row.value === 0 ? <span data-testid={`macro-bar-${row.code}`} style={{ position: "absolute", left: `${zero}%`, top: 4, width: 3, height: 8, background: "var(--ut-s1)" }} /> : <span data-testid={`macro-bar-${row.code}`} style={{ position: "absolute", left: `${Math.min(zero, scale(row.value))}%`, width: `${Math.abs(scale(row.value) - zero)}%`, top: 3, height: 10, background: row.value < 0 ? "var(--ut-s2)" : "var(--ut-s1)" }} />)}
          </span>
          <span style={{ textAlign: "right", color: "var(--ut-ink2)", fontVariantNumeric: "tabular-nums", fontSize: ".9em" }}>{valid(row.value) ? compact(row.value, language) : tx("missing")}</span>
        </div>
        {hover === row.code && <Tip x={width * .48} y={22} width={width}><strong>{row.name} · {row.period ?? tx("unknownPeriod")}</strong><div>{label}：{raw(row.value, unit, language)}</div><div>{tx("status")}：{statusLabel(row.status)}</div></Tip>}
      </div>)}
      {!rows.length && <div role="status">{tx("emptyCompare")}</div>}
    </div>}
  </ChartFrame></div>;
}
