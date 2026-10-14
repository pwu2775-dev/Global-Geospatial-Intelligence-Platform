import { useEffect, useState, type MouseEvent } from "react";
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
const valid = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);
const raw = (v: number | null | undefined, unit: string) => valid(v) ? `${v !== 0 && Math.abs(v) < 1e-20 ? String(v) : v.toLocaleString("zh-CN", { maximumFractionDigits: 20 })} ${unit}` : "缺失数据";
const compact = (v: number) => {
  const a = Math.abs(v);
  const [divisor, suffix] = a >= 1e12 ? [1e12, "万亿"] : a >= 1e8 ? [1e8, "亿"] : a >= 1e4 ? [1e4, "万"] : [1, ""];
  return `${(v / Number(divisor)).toLocaleString("zh-CN", { maximumFractionDigits: 2 })}${suffix}`;
};
const statusLabel = (status: string) => status === "ok" ? "可用" : status === "failed" ? "请求失败" : status === "missing" ? "缺失" : status;
const controlStyle = { padding: "2px 8px", fontSize: "0.85em", border: "1px solid var(--ut-grid)", background: "transparent", color: "var(--ut-ink2)", cursor: "pointer" };

/** Shared urbanThermal frame and scales; keep missing periods in the series to break paths. */
export function MacroTrendChart({ times, values, label, unit, source, large, onSelectPeriod, selectedPeriod, primaryName, additionalSeries, tickFormatter }: MacroTrendChartProps) {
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
  return <div className="macro-plot"><ChartFrame title={`${label}（${unit}）`}
    subtitle={times.length ? `${times[start]} – ${times[end]} · ${nums.length} 个有效观测 / ${indices.length} 个报告期` : "暂无序列"}
    table={additionalSeries?.length ? { head: ["报告期", ...lines.map(line => `${line.name}（${unit}）`)], rows: [...indices].reverse().map(i => [times[i], ...lines.map(line => raw(line.values[i], unit))]) } : { head: ["报告期", `${unit === "指数" ? "指数值" : "原始值"}（${unit}）`, "状态"], rows: [...indices].reverse().map(i => [times[i], raw(values[i], unit), valid(values[i]) ? "有效观测" : "缺失"]) }}
    footnote={<>来源：{source} · 悬停读数，点击固定报告期；方向键浏览，Enter 选定；拖拽缩小范围。</>}>
    {width => {
      const W = Math.max(280, width), H = large ? 280 : 220;
      const M = { l: 62, r: 16, t: 16, b: 32 }, plotW = W - M.l - M.r;
      const x = linearScale([start, end], [M.l, W - M.r]);
      const { ticks, niceMin, niceMax } = niceTicks(nums.length ? Math.min(...nums) : 0, nums.length ? Math.max(...nums) : 1, 4);
      const y = linearScale([niceMin, niceMax], [H - M.b, M.t]);
      let connected = false;
      const path = indices.map(i => {
        if (!valid(values[i])) { connected = false; return ""; }
        const segment = `${connected ? "L" : "M"}${x(i)},${y(values[i]!)}`;
        connected = true; return segment;
      }).join(" ");
      const tickIndices = indices.filter((_, i) => i === 0 || i === indices.length - 1 || i % Math.max(1, Math.ceil(indices.length / Math.max(2, Math.floor(plotW / 70)))) === 0);
      const position = (e: MouseEvent<SVGRectElement>) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const px = M.l + Math.max(0, Math.min(1, (e.clientX - rect.left) / (rect.width || plotW))) * plotW;
        return Math.max(start, Math.min(end, Math.round(x.invert(px))));
      };
      const reset = (n?: number) => { setRange(n ? [Math.max(0, times.length - n), times.length - 1] : null); setHover(null); };
      return <div style={{ position: "relative" }}>
        {additionalSeries?.length ? <div aria-label="趋势图例" style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 8 }}>{lines.map(line => <span key={line.code} style={{ color: "var(--ut-ink2)", fontSize: ".9em" }}><span style={{ display: "inline-block", width: 14, marginRight: 5, borderTop: `2px solid ${line.color}` }} />{line.name}</span>)}</div> : null}
        <div style={{ display: "flex", gap: 5, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
          <span style={{ color: "var(--ut-muted)", fontSize: "0.85em" }}>范围</span>
          <button type="button" style={controlStyle} onClick={() => reset(10)}>近 10 期</button>
          <button type="button" style={controlStyle} onClick={() => reset(30)}>近 30 期</button>
          <button type="button" style={controlStyle} onClick={() => reset()}>全部 / 重置</button>
          {chosen && <span style={{ color: "var(--ut-ink2)", fontSize: "0.85em" }}>已固定 {chosen}</span>}
        </div>
        {!times.length ? <div role="status">暂无历史数据</div> : <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label={`${label}历史趋势，单位 ${unit}`} style={{ display: "block", userSelect: "none" }}>
          {ticks.map(t => <g key={t}><line x1={M.l} x2={W - M.r} y1={y(t)} y2={y(t)} stroke="var(--ut-grid)" /><text x={M.l - 8} y={y(t) + 3} textAnchor="end" style={axisText}>{compact(t)}</text></g>)}
          <line x1={M.l} x2={W - M.r} y1={H - M.b} y2={H - M.b} stroke="var(--ut-axis)" />
          {tickIndices.map(i => <text key={i} x={x(i)} y={H - 10} textAnchor={i === start ? "start" : i === end ? "end" : "middle"} style={axisText}>{tickFormatter ? tickFormatter(times[i]) : times[i]}</text>)}
          <path data-testid="macro-trend-path" d={path} fill="none" stroke="var(--ut-s1)" strokeWidth="2" strokeLinejoin="round" />
          {(additionalSeries ?? []).map((line, lineIndex) => { let linked = false; const d = indices.map(i => { const v = line.values[i]; if (!valid(v)) { linked = false; return ""; } const part = `${linked ? "L" : "M"}${x(i)},${y(v)}`; linked = true; return part; }).join(" "); return <g key={line.code}><path data-testid={`macro-trend-path-${line.code}`} d={d} fill="none" stroke={line.color} strokeWidth={2} strokeDasharray={lineIndex % 2 ? "6 3" : undefined} />{indices.filter(i => valid(line.values[i])).map(i => <circle key={i} cx={x(i)} cy={y(line.values[i]!)} r={2.5} fill={line.color} />)}</g>; })}
          {indices.filter(i => valid(values[i])).map(i => <circle key={i} data-testid="macro-trend-point" cx={x(i)} cy={y(values[i]!)} r={2.5} fill="var(--ut-s1)" />)}
          {brush && <rect x={Math.min(x(brush.start), x(brush.end))} y={M.t} width={Math.abs(x(brush.start) - x(brush.end))} height={H - M.t - M.b} fill="var(--ut-band)" />}
          {active != null && indices.includes(active) && <g pointerEvents="none"><line x1={x(active)} x2={x(active)} y1={M.t} y2={H - M.b} stroke="var(--ut-ink2)" strokeDasharray="3 3" />{valid(values[active]) && <circle cx={x(active)} cy={y(values[active]!)} r={5} fill="var(--ut-s2)" stroke="var(--ut-surface)" strokeWidth={2} />}</g>}
          <rect data-testid="macro-trend-hit" x={M.l} y={M.t} width={plotW} height={H - M.t - M.b} fill="transparent" tabIndex={0} role="slider"
            aria-label="浏览报告期" aria-valuemin={start} aria-valuemax={end} aria-valuenow={active ?? start} aria-valuetext={`${times[active ?? start]}：${raw(values[active ?? start], unit)}`}
            style={{ cursor: "crosshair" }} onFocus={() => setHover(active ?? start)}
            onKeyDown={e => { if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) { e.preventDefault(); setHover(e.key === "Home" ? start : e.key === "End" ? end : Math.max(start, Math.min(end, (active ?? start) + (e.key === "ArrowLeft" ? -1 : 1)))); } else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(active ?? start); } }}
            onMouseMove={e => { const i = position(e); setHover(i); if (brush) setBrush({ ...brush, end: i }); }}
            onMouseDown={e => { const i = position(e); setBrush({ start: i, end: i }); }}
            onMouseUp={e => { const i = position(e); if (brush && Math.abs(i - brush.start) > 1) { setRange([Math.min(i, brush.start), Math.max(i, brush.start)]); setHover(null); } else select(i); setBrush(null); }}
            onClick={e => { if (e.detail === 0) select(position(e)); }}
            onMouseLeave={() => { setHover(null); setBrush(null); }} onBlur={() => setHover(null)} />
        </svg>}
        {active != null && indices.includes(active) && !brush && <Tip x={x(active)} y={38} width={W}><strong>{times[active]}</strong>{lines.map(line => <div key={line.code}><span style={{ color: line.color }}>{line.name}</span>：{raw(line.values[active], unit)}</div>)}<div>缺失期保留为空，不按零绘制</div></Tip>}
        {!!times.length && !nums.length && <div role="status" style={{ color: "var(--ut-muted)" }}>所选范围没有有效观测</div>}
      </div>;
    }}
  </ChartFrame></div>;
}

export function MacroCompareChart({ rows, label, unit, source, period, onSelectCountry }: MacroCompareChartProps) {
  const [hover, setHover] = useState<string | null>(null);
  const vals = rows.map(r => r.value).filter(valid);
  const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
  const scale = linearScale([lo, hi || (lo === 0 ? 1 : 0)], [0, 100]);
  const zero = scale(0);
  return <div className="macro-plot"><ChartFrame title={`${label}（${unit}）`} subtitle={`${period ?? "报告期未知"} · ${rows.length} 个经济体 · 点击国家查看画像`}
    table={{ head: ["经济体", "报告期", `原始值（${unit}）`, "状态"], rows: rows.map(r => [r.name, r.period ?? "—", raw(r.value, unit), statusLabel(r.status)]) }}
    footnote={<>来源：{source} · 同期原始值；缺失数据保留为空，零值在基线上标记。</>}>
    {width => <div role="list" aria-label={`${label}国家比较`}>
      <div style={{ display: "flex", justifyContent: "space-between", color: "var(--ut-muted)", fontSize: "0.85em", padding: "0 2px 7px" }}><span>经济体 / 报告期</span><span>{unit}</span></div>
      {rows.map(row => <div key={row.code} role="listitem" style={{ position: "relative" }}>
        <div data-testid={`macro-compare-row-${row.code}`} role={onSelectCountry ? "button" : undefined} tabIndex={0}
          aria-label={`${row.name} ${row.period ?? "报告期未知"} ${raw(row.value, unit)} ${statusLabel(row.status)}`}
          onMouseEnter={() => setHover(row.code)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(row.code)} onBlur={() => setHover(null)}
          onClick={() => onSelectCountry?.(row.code)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelectCountry?.(row.code); } }}
          style={{ display: "grid", gridTemplateColumns: "minmax(90px, 1.1fr) minmax(40px, 1.5fr) minmax(70px, .9fr)", gap: 10, alignItems: "center", minHeight: 42, padding: "4px 2px", borderBottom: "1px solid var(--ut-grid)", cursor: onSelectCountry ? "pointer" : "default", background: hover === row.code ? "var(--ut-grid)" : "transparent" }}>
          <span style={{ minWidth: 0, display: "flex", alignItems: "center", gap: 6 }}>
            {row.flag && <img src={`/media/macro/flag-${row.flag}.svg`} alt={`${row.name}国旗`} style={{ width: 22, height: 15, objectFit: "contain", flexShrink: 0 }} />}
            <span style={{ minWidth: 0 }}><span style={{ display: "block", color: "var(--ut-ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{row.name}</span><span style={{ color: "var(--ut-muted)", fontSize: ".8em" }}>{row.period ?? "—"}</span></span>
          </span>
          <span style={{ position: "relative", height: 16, background: "var(--ut-night)" }}>
            <span data-testid={`macro-zero-${row.code}`} style={{ position: "absolute", left: `${zero}%`, top: -3, bottom: -3, borderLeft: "1px solid var(--ut-axis)" }} />
            {valid(row.value) && (row.value === 0 ? <span data-testid={`macro-bar-${row.code}`} style={{ position: "absolute", left: `${zero}%`, top: 4, width: 3, height: 8, background: "var(--ut-s1)" }} /> : <span data-testid={`macro-bar-${row.code}`} style={{ position: "absolute", left: `${Math.min(zero, scale(row.value))}%`, width: `${Math.abs(scale(row.value) - zero)}%`, top: 3, height: 10, background: row.value < 0 ? "var(--ut-s2)" : "var(--ut-s1)" }} />)}
          </span>
          <span style={{ textAlign: "right", color: "var(--ut-ink2)", fontVariantNumeric: "tabular-nums", fontSize: ".9em" }}>{valid(row.value) ? compact(row.value) : "缺失"}</span>
        </div>
        {hover === row.code && <Tip x={width * .48} y={22} width={width}><strong>{row.name} · {row.period ?? "报告期未知"}</strong><div>{label}：{raw(row.value, unit)}</div><div>状态：{statusLabel(row.status)}</div></Tip>}
      </div>)}
      {!rows.length && <div role="status">暂无比较数据</div>}
    </div>}
  </ChartFrame></div>;
}
