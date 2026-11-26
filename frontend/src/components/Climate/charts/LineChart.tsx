/**
 * 月/年序列折线图：时间范围预设（近 10 年 / 30 年 / 全部）+ 拖拽刷选、悬停十字线读数、
 * 线性趋势叠加、数据表视图。单序列，不做双 Y 轴。
 * 界面文案走 climateTrendsUi 三语目录；数字随语言走 Intl。
 */

import { useMemo, useState } from "react";
import ChartFrame, { Tip, axisText } from "../../Analysis/urbanThermal/charts/ChartFrame";
import { linearScale, niceTicks } from "../../../utils/urbanThermal/chartScales";
import { decimalYear, type TrendWindow } from "../../../utils/globalClimate/analysis";
import { useCatalog } from "../../../i18n/catalog";
import { useLanguage } from "../../../i18n";
import { CLIMATE_TRENDS_UI } from "../../../i18n/catalogs/climateTrendsUi";
import { SourceNote, fmtNum } from "./common";

export interface LineChartProps {
  title: string;
  unit: string;
  points: { t: string; v: number | null }[];
  source: { name: string; url?: string | null; fetchedAt: string | null };
  trend?: TrendWindow | null;
  trendLabel?: string;
  digits?: number;
  note?: string | null;
}

const H = 200;
const M = { l: 46, r: 10, t: 8, b: 24 };
type Preset = "10" | "30" | "all" | "custom";

export default function LineChart({ title, unit, points, source, trend, trendLabel, digits = 2, note }: LineChartProps) {
  const tx = useCatalog(CLIMATE_TRENDS_UI, "climateTrends");
  const lang = useLanguage();
  const label = trendLabel ?? tx("trendLinear");
  const [preset, setPreset] = useState<Preset>("all");
  const [custom, setCustom] = useState<[number, number] | null>(null);
  const [hover, setHover] = useState<{ i: number; y: number } | null>(null);
  const [brush, setBrush] = useState<{ a: number; b: number } | null>(null);

  const data = useMemo(() => points
    .map((p) => ({ t: p.t, x: decimalYear(p.t), v: p.v }))
    .filter((p): p is { t: string; x: number; v: number } => Number.isFinite(p.x) && p.v != null && Number.isFinite(p.v)), [points]);

  const full: [number, number] = data.length ? [data[0].x, data[data.length - 1].x] : [0, 1];
  const view: [number, number] = preset === "custom" && custom ? custom
    : preset === "all" || !data.length ? full : [Math.max(full[0], full[1] - Number(preset)), full[1]];
  const vis = useMemo(() => data.filter((p) => p.x >= view[0] - 1e-9 && p.x <= view[1] + 1e-9), [data, view[0], view[1]]); // eslint-disable-line react-hooks/exhaustive-deps

  const presetBtn = (p: Preset, label: string) => (
    <button key={p} type="button" aria-pressed={preset === p} onClick={() => { setPreset(p); setHover(null); }}
      style={{
        padding: "1px 7px", fontSize: 10, cursor: "pointer", borderRadius: 2,
        border: "1px solid " + (preset === p ? "var(--ut-ink2)" : "var(--ut-grid)"),
        background: preset === p ? "var(--ut-grid)" : "transparent", color: preset === p ? "var(--ut-ink)" : "var(--ut-ink2)",
      }}>{label}</button>
  );

  const table = {
    head: [tx("colTime"), tx("colValue", { unit })],
    rows: [...vis].reverse().map((p) => [p.t, fmtNum(p.v, digits, lang)]),
  };

  return (
    <ChartFrame title={tx("lineTitleWithUnit", { title, unit })}
      subtitle={data.length
        ? tx("lineSubtitle", { from: data[0].t, to: data[data.length - 1].t, n: data.length })
        : tx("noValidData")}
      legend={trend ? [{ label: title, color: "var(--ut-s1)" }, { label, color: "var(--ut-s2)", dash: "6 3" }] : []}
      table={table}
      footnote={<SourceNote name={source.name} url={source.url} fetchedAt={source.fetchedAt} extra={note} />}>
      {(width) => {
        const W = Math.max(240, width);
        const plotW = W - M.l - M.r;
        const presets = (
          <div style={{ display: "flex", gap: 4, alignItems: "center", flexWrap: "wrap", margin: "0 0 4px" }}>
            <span style={{ fontSize: 10, color: "var(--ut-muted)" }}>{tx("rangeLabel")}</span>
            {presetBtn("10", tx("preset10"))}{presetBtn("30", tx("preset30"))}{presetBtn("all", tx("presetAll"))}
            {preset === "custom" && <span style={{ fontSize: 10, color: "var(--ut-ink2)" }}>{tx("brushed", { from: view[0].toFixed(1), to: view[1].toFixed(1) })}</span>}
            <span style={{ fontSize: 9.5, color: "var(--ut-muted)", marginLeft: "auto" }}>{tx("dragHint")}</span>
          </div>
        );
        if (vis.length < 2) {
          return <>{presets}<div role="status" style={{ fontSize: 11, color: "var(--ut-muted)", padding: "24px 0", textAlign: "center" }}>{tx("insufficientInRange")}</div></>;
        }
        let lo = Infinity, hi = -Infinity;
        for (const p of vis) { if (p.v < lo) lo = p.v; if (p.v > hi) hi = p.v; }
        const { ticks, niceMin, niceMax } = niceTicks(lo, hi, 5);
        const x = linearScale(view, [M.l, W - M.r]);
        const y = linearScale([niceMin, niceMax], [H - M.b, M.t]);
        const d = vis.map((p, i) => `${i ? "L" : "M"}${x(p.x).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
        const span = view[1] - view[0];
        const xStep = span > 60 ? 10 : span > 25 ? 5 : span > 12 ? 2 : 1;
        const xTicks: number[] = [];
        for (let yr = Math.ceil(view[0] / xStep) * xStep; yr <= view[1]; yr += xStep) xTicks.push(yr);

        let trendPath = "";
        if (trend) {
          const a = Math.max(trend.x0, view[0]), b = Math.min(trend.x1, view[1]);
          if (b > a) {
            const f = (xx: number) => trend.intercept + trend.slopePerYear * xx;
            const clampY = (v: number) => Math.min(H - M.b, Math.max(M.t, y(v)));
            trendPath = `M${x(a).toFixed(1)},${clampY(f(a)).toFixed(1)}L${x(b).toFixed(1)},${clampY(f(b)).toFixed(1)}`;
          }
        }
        const rel = (e: React.MouseEvent<SVGRectElement>) => {
          const r = e.currentTarget.getBoundingClientRect();
          return M.l + ((e.clientX - r.left) / (r.width || plotW)) * plotW;
        };
        const nearest = (px: number) => {
          const xv = x.invert(px);
          let best = 0, bd = Infinity;
          for (let i = 0; i < vis.length; i++) { const dd = Math.abs(vis[i].x - xv); if (dd < bd) { bd = dd; best = i; } }
          return best;
        };
        const onMove = (e: React.MouseEvent<SVGRectElement>) => {
          const px = rel(e);
          if (brush) setBrush({ a: brush.a, b: px });
          setHover({ i: nearest(px), y: e.clientY - e.currentTarget.getBoundingClientRect().top + M.t });
        };
        const endBrush = (e: React.MouseEvent<SVGRectElement>) => {
          if (!brush) return;
          const px = rel(e);
          const a = Math.min(brush.a, px), b = Math.max(brush.a, px);
          setBrush(null);
          if (b - a > 8) { setCustom([x.invert(a), x.invert(b)]); setPreset("custom"); setHover(null); }
        };
        const hv = hover ? vis[Math.min(hover.i, vis.length - 1)] : null;
        return (
          <div style={{ position: "relative" }}>
            {presets}
            <svg width={W} height={H} role="img" aria-label={tx("lineChartAria", { title, unit })} style={{ display: "block", userSelect: "none" }}>
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={M.l} x2={W - M.r} y1={y(t)} y2={y(t)} stroke="var(--ut-grid)" />
                  <text x={M.l - 5} y={y(t) + 3} textAnchor="end" style={axisText}>{fmtNum(t, t % 1 ? (Math.abs(t) < 10 ? 2 : 1) : 0, lang)}</text>
                </g>
              ))}
              <text x={4} y={M.t + 2} style={axisText}>{unit}</text>
              <line x1={M.l} x2={W - M.r} y1={H - M.b} y2={H - M.b} stroke="var(--ut-axis)" />
              {xTicks.map((t) => (
                <text key={t} x={x(t)} y={H - 8} textAnchor="middle" style={axisText}>{t}</text>
              ))}
              <path d={d} fill="none" stroke="var(--ut-s1)" strokeWidth="1.8" strokeLinejoin="round" />
              {trendPath && <path d={trendPath} fill="none" stroke="var(--ut-s2)" strokeWidth="2" strokeDasharray="6 3" />}
              {brush && <rect x={Math.min(brush.a, brush.b)} y={M.t} width={Math.abs(brush.b - brush.a)} height={H - M.t - M.b} fill="var(--ut-band)" pointerEvents="none" />}
              {hv && !brush && (
                <g pointerEvents="none">
                  <line x1={x(hv.x)} x2={x(hv.x)} y1={M.t} y2={H - M.b} stroke="var(--ut-ink2)" />
                  <circle cx={x(hv.x)} cy={y(hv.v)} r="4" fill="var(--ut-s1)" stroke="var(--ut-surface)" strokeWidth="2" />
                </g>
              )}
              <rect data-testid="line-hit" x={M.l} y={M.t} width={plotW} height={H - M.t - M.b} fill="transparent" style={{ cursor: "crosshair" }}
                onMouseDown={(e) => { const px = rel(e); setBrush({ a: px, b: px }); }}
                onMouseMove={onMove} onMouseUp={endBrush}
                onMouseLeave={() => { setHover(null); setBrush(null); }} />
            </svg>
            {hv && hover && !brush && (
              <Tip x={x(hv.x)} y={hover.y} width={W}>
                <div style={{ fontWeight: 700 }}>{hv.t}</div>
                <div>{fmtNum(hv.v, digits, lang)} {unit}</div>
              </Tip>
            )}
            {trend && (
              <div style={{ fontSize: 10.5, color: "var(--ut-ink2)", marginTop: 3, lineHeight: 1.5 }}>
                {tx("trendNote", { label, from: trend.fromLabel, to: trend.toLabel, n: trend.n, r2: fmtNum(trend.r2, 3, lang) })}
              </div>
            )}
          </div>
        );
      }}
    </ChartFrame>
  );
}
