/**
 * 多年份叠加图（daily_by_year：ERA5 气温 / OISST 海温 / 北极海冰）。
 * 默认高亮最近一年，灰色画 1991-2020 均值线与逐日极值包络带，标注「今天」同日的历史最高/最低年；
 * 图例可点击隐藏/显示某年，下拉框可再叠加任意年份；悬停十字线读数；数据表视图。
 * 界面文案走 climateTrendsUi 三语目录；日期、数字随语言走 Intl。
 */

import { useMemo, useState } from "react";
import ChartFrame, { Tip, axisText } from "../../Analysis/urbanThermal/charts/ChartFrame";
import { linearScale, niceTicks } from "../../../utils/urbanThermal/chartScales";
import { baselineByDay, summarizeToday, type YearSeries } from "../../../utils/globalClimate/analysis";
import { useCatalog } from "../../../i18n/catalog";
import { useLanguage } from "../../../i18n";
import { CLIMATE_TRENDS_UI } from "../../../i18n/catalogs/climateTrendsUi";
import { SourceNote, YEAR_COLORS, fmtDay, fmtNum, fmtSigned } from "./common";

export interface YearOverlayProps {
  title: string;
  unit: string;
  years: YearSeries[];
  source: { name: string; url?: string | null; fetchedAt: string | null };
  note?: string | null;
  digits?: number;
  baseFrom?: number;
  baseTo?: number;
  /** 由外部容器（可拖动缩放的浮窗）撑满高度时打开，透传给 ChartFrame——参见其 fill 说明。 */
  fill?: boolean;
}

const H_DEFAULT = 210;
const H_MIN = 160;
// SVG 上下的控件行/横轴说明/统计小结所占的估算高度：fill 模式下从容器实测高度里减掉
// 这部分，剩下的才是 SVG 真正能画多高。是估算不是像素精确——宁可略保守留一点余量，
// 也不要让文字被挤出可视区域。
const CHROME_H = 130;
const M = { l: 42, r: 10, t: 8, b: 24 };
const MONTH_START = [0, 31, 60, 91, 121, 152, 182, 213, 244, 274, 305, 335];
const DAYS = 366;

interface Shown { year: number; color: string; hidden: boolean }

function pathOf(values: (number | null)[], x: (d: number) => number, y: (v: number) => number): string {
  let d = "", pen = false;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v == null || !Number.isFinite(v)) { pen = false; continue; }
    d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    pen = true;
  }
  return d;
}

export default function YearOverlayChart({ title, unit, years, source, note, digits = 2, baseFrom = 1991, baseTo = 2020, fill = false }: YearOverlayProps) {
  const tx = useCatalog(CLIMATE_TRENDS_UI, "climateTrends");
  const lang = useLanguage();
  const sorted = useMemo(() => [...years].sort((a, b) => a.year - b.year), [years]);
  const summary = useMemo(() => summarizeToday(sorted, baseFrom, baseTo), [sorted, baseFrom, baseTo]);
  const baseline = useMemo(() => baselineByDay(sorted, baseFrom, baseTo, DAYS), [sorted, baseFrom, baseTo]);

  const [shown, setShown] = useState<Shown[]>(() => {
    const ys: number[] = [];
    if (summary) {
      ys.push(summary.year);
      if (summary.highest && !ys.includes(summary.highest.year)) ys.push(summary.highest.year);
      if (summary.lowest && !ys.includes(summary.lowest.year)) ys.push(summary.lowest.year);
    }
    return ys.map((year, i) => ({ year, color: YEAR_COLORS[i], hidden: false }));
  });
  const [hover, setHover] = useState<{ d: number; y: number } | null>(null);

  const byYear = useMemo(() => new Map(sorted.map((s) => [s.year, s.values])), [sorted]);
  const visibleYears = shown.filter((s) => !s.hidden && byYear.has(s.year));

  /** 图例上的角色键（最近年 / 同日最高 / 同日最低）；显示时再查目录。 */
  const roleKey = (year: number): "" | "roleLatest" | "roleHighest" | "roleLowest" =>
    summary && year === summary.year ? "roleLatest"
      : summary?.highest?.year === year ? "roleHighest" : summary?.lowest?.year === year ? "roleLowest" : "";

  const addable = sorted.map((s) => s.year).filter((yr) => !shown.some((s) => s.year === yr)).reverse();
  const addYear = (yr: number) => {
    const used = new Set(shown.map((s) => s.color));
    const color = YEAR_COLORS.find((c) => !used.has(c));
    if (!color) return; // 颜色用尽：请先隐藏/移除一个
    setShown([...shown, { year: yr, color, hidden: false }]);
  };
  const removeYear = (yr: number) => setShown(shown.filter((s) => s.year !== yr));
  const toggle = (yr: number) => setShown(shown.map((s) => (s.year === yr ? { ...s, hidden: !s.hidden } : s)));

  const table = {
    head: [tx("colDate"), tx("baselineMean", { from: baseFrom, to: baseTo }), ...visibleYears.map((s) => String(s.year))],
    rows: Array.from({ length: DAYS }, (_, d) => [
      fmtDay(d, lang, tx), fmtNum(baseline.mean[d], digits, lang), ...visibleYears.map((s) => fmtNum(byYear.get(s.year)![d], digits, lang)),
    ]),
  };

  const bgYears = useMemo(() => sorted.filter((s) => !shown.some((sh) => sh.year === s.year)), [sorted, shown]);

  return (
    <ChartFrame title={tx("overlayTitle", { title, unit })}
      subtitle={sorted.length
        ? tx("overlaySubtitle", {
            from: sorted[0].year, to: sorted[sorted.length - 1].year, n: sorted.length,
            bfrom: baseFrom, bto: baseTo,
          })
        : tx("noData")}
      table={table} fill={fill}
      footnote={<SourceNote name={source.name} url={source.url} fetchedAt={source.fetchedAt} extra={note} />}>
      {(width, availH) => {
        const W = Math.max(240, width);
        const H = fill && availH ? Math.max(H_MIN, availH - CHROME_H) : H_DEFAULT;
        const plotW = W - M.l - M.r;
        let lo = Infinity, hi = -Infinity;
        const eat = (v: number | null | undefined) => { if (v != null && Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } };
        for (const s of visibleYears) byYear.get(s.year)!.forEach(eat);
        baseline.min.forEach(eat); baseline.max.forEach(eat);
        if (!Number.isFinite(lo)) { lo = 0; hi = 1; }
        const { ticks, niceMin, niceMax } = niceTicks(lo, hi, 5);
        const x = linearScale([0, DAYS - 1], [M.l, W - M.r]);
        const y = linearScale([niceMin, niceMax], [H - M.b, M.t]);

        let band = "";
        {
          const up: string[] = [], down: string[] = [];
          for (let d = 0; d < DAYS; d++) {
            const a = baseline.max[d], b = baseline.min[d];
            if (a == null || b == null) continue;
            up.push(`${x(d).toFixed(1)},${y(a).toFixed(1)}`);
            down.unshift(`${x(d).toFixed(1)},${y(b).toFixed(1)}`);
          }
          if (up.length > 1) band = `M${up.join("L")}L${down.join("L")}Z`;
        }
        const onMove = (e: React.MouseEvent<SVGRectElement>) => {
          const r = e.currentTarget.getBoundingClientRect();
          const px = M.l + ((e.clientX - r.left) / (r.width || plotW)) * plotW;
          setHover({ d: Math.min(DAYS - 1, Math.max(0, Math.round(x.invert(px)))), y: e.clientY - r.top + M.t });
        };
        const cur = summary ? byYear.get(summary.year) : null;
        return (
          <div style={{ position: "relative" }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "3px 10px", margin: "0 0 4px", alignItems: "center" }}>
              {shown.map((s) => (
                <span key={s.year} style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                  <button type="button" aria-pressed={!s.hidden}
                    aria-label={tx("legendToggleAria", { action: s.hidden ? tx("show") : tx("hide"), year: s.year })}
                    onClick={() => toggle(s.year)}
                    style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 10.5, cursor: "pointer", padding: "1px 4px",
                      background: "transparent", border: "1px solid var(--ut-grid)", borderRadius: 2,
                      color: s.hidden ? "var(--ut-muted)" : "var(--ut-ink)", textDecoration: s.hidden ? "line-through" : "none" }}>
                    <svg aria-hidden width="16" height="6"><line x1="0" y1="3" x2="16" y2="3" stroke={s.color} strokeWidth="2.2" opacity={s.hidden ? 0.3 : 1} /></svg>
                    {roleKey(s.year) ? tx("yearRole", { year: s.year, role: tx(roleKey(s.year)) }) : String(s.year)}
                  </button>
                  {roleKey(s.year) === "" && (
                    <button type="button" aria-label={tx("removeYearAria", { year: s.year })} onClick={() => removeYear(s.year)}
                      style={{ border: 0, background: "transparent", color: "var(--ut-muted)", cursor: "pointer", fontSize: 12, padding: 0 }}>×</button>
                  )}
                </span>
              ))}
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 10.5, color: "var(--ut-ink2)" }}>
                <svg aria-hidden width="16" height="8"><rect x="0" y="0" width="16" height="8" fill="var(--ut-band)" /><line x1="0" y1="4" x2="16" y2="4" stroke="var(--ut-muted)" strokeWidth="1.5" /></svg>
                {baseFrom}–{baseTo}
              </span>
              <select aria-label={tx("overlayYearAria")} value="" onChange={(e) => e.target.value && addYear(Number(e.target.value))}
                style={{ fontSize: 10.5, background: "var(--ut-surface)", color: "var(--ut-ink2)", border: "1px solid var(--ut-grid)", maxWidth: 90 }}>
                <option value="">{tx("overlayYearPlaceholder")}</option>
                {addable.map((yr) => <option key={yr} value={yr}>{yr}</option>)}
              </select>
            </div>
            <svg width={W} height={H} role="img" aria-label={tx("overlayAria", { title, unit })} style={{ display: "block", userSelect: "none" }}>
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={M.l} x2={W - M.r} y1={y(t)} y2={y(t)} stroke="var(--ut-grid)" />
                  <text x={M.l - 5} y={y(t) + 3} textAnchor="end" style={axisText}>{fmtNum(t, t % 1 ? 1 : 0, lang)}</text>
                </g>
              ))}
              <text x={4} y={M.t + 2} style={axisText}>{unit}</text>
              <line x1={M.l} x2={W - M.r} y1={H - M.b} y2={H - M.b} stroke="var(--ut-axis)" />
              {MONTH_START.map((d, i) => (
                <text key={d} x={x(d + 14)} y={H - 8} textAnchor="middle" style={axisText}>{i + 1}</text>
              ))}
              {bgYears.map((s) => (
                <path key={s.year} d={pathOf(s.values, x, y)} fill="none" stroke="var(--ut-muted)" strokeWidth="0.6" opacity="0.18" />
              ))}
              {band && <path d={band} fill="var(--ut-band)" stroke="none" />}
              <path d={pathOf(baseline.mean, x, y)} fill="none" stroke="var(--ut-muted)" strokeWidth="1.3" />
              {visibleYears.map((s, i) => (
                <path key={s.year} d={pathOf(byYear.get(s.year)!, x, y)} fill="none" stroke={s.color}
                  strokeWidth={roleKey(s.year) === "roleLatest" ? 2.2 : 1.6} strokeLinejoin="round" strokeDasharray={i > 2 ? "5 2" : undefined} />
              ))}
              {summary && cur && !visibleYears.every((s) => s.year !== summary.year) && (
                <circle cx={x(summary.dayIndex)} cy={y(summary.value)} r="3.5" fill={shown.find((s) => s.year === summary.year)!.color} stroke="var(--ut-surface)" strokeWidth="1.5" />
              )}
              {hover && (
                <g pointerEvents="none">
                  <line x1={x(hover.d)} x2={x(hover.d)} y1={M.t} y2={H - M.b} stroke="var(--ut-ink2)" />
                  {visibleYears.map((s) => {
                    const v = byYear.get(s.year)![hover.d];
                    return v != null && Number.isFinite(v) ? <circle key={s.year} cx={x(hover.d)} cy={y(v)} r="3.5" fill={s.color} stroke="var(--ut-surface)" strokeWidth="1.5" /> : null;
                  })}
                </g>
              )}
              <rect data-testid="overlay-hit" x={M.l} y={M.t} width={plotW} height={H - M.t - M.b} fill="transparent" style={{ cursor: "crosshair" }}
                onMouseMove={onMove} onMouseLeave={() => setHover(null)} />
            </svg>
            <div style={{ fontSize: 9.5, color: "var(--ut-muted)", textAlign: "right" }}>{tx("xAxisMonths")}</div>
            {hover && (
              <Tip x={x(hover.d)} y={hover.y} width={W}>
                <div style={{ fontWeight: 700 }}>{fmtDay(hover.d, lang, tx)}</div>
                {visibleYears.map((s) => (
                  <div key={s.year} style={{ display: "flex", gap: 8, justifyContent: "space-between" }}>
                    <span style={{ color: s.color }}>{s.year}</span>
                    <span>{fmtNum(byYear.get(s.year)![hover.d], digits, lang)} {unit}</span>
                  </div>
                ))}
                <div style={{ display: "flex", gap: 8, justifyContent: "space-between", color: "var(--ut-ink2)" }}>
                  <span>{tx("baselineMean", { from: baseFrom, to: baseTo })}</span><span>{fmtNum(baseline.mean[hover.d], digits, lang)} {unit}</span>
                </div>
              </Tip>
            )}
            {summary ? (
              <div data-testid="today-summary" style={{ fontSize: 10.5, color: "var(--ut-ink2)", marginTop: 4, lineHeight: 1.6 }}>
                <b style={{ color: "var(--ut-ink)" }}>{tx("summaryDate", { year: summary.year, day: fmtDay(summary.dayIndex, lang, tx) })}</b>
                {tx("summaryValue", { value: fmtNum(summary.value, digits, lang), unit })}
                {summary.rank
                  ? tx("rankLine", {
                      n: summary.compared + 1, high: summary.rank.rankHigh, low: summary.rank.rankLow,
                      pct: fmtNum(summary.rank.percentile, 0, lang),
                    })
                  : tx("rankNA")}
                {summary.deviation != null
                  ? tx("deviationLine", {
                      from: baseFrom, to: baseTo, dev: fmtSigned(summary.deviation, digits, lang),
                      unit, base: fmtNum(summary.baseline, digits, lang),
                    })
                  : tx("deviationNA")}
                {summary.highest && summary.lowest && tx("extremesLine", {
                  hy: summary.highest.year, hv: fmtNum(summary.highest.value, digits, lang),
                  ly: summary.lowest.year, lv: fmtNum(summary.lowest.value, digits, lang),
                })}
              </div>
            ) : <div role="status" style={{ fontSize: 10.5, color: "var(--ut-muted)", marginTop: 4 }}>{tx("noRankValues")}</div>}
          </div>
        );
      }}
    </ChartFrame>
  );
}
