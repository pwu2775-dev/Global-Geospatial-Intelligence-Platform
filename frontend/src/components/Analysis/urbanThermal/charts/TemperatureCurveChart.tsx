/** 24 h 温度曲线：区域均值 / 最热格 / 最冷格 / 乡村基准 Ta（+ 选中格），昼夜底色带，悬停十字准线，点击写入小时。 */

import { useCatalog as usePanelCatalog } from "../../../../i18n/catalog";
import { P6B_URBAN_THERMAL_TEXT } from "../../../../i18n/catalogs/p6bAnalysisUrbanThermal";
import { TEMPERATURE_CURVE_CHART_TEXT } from "../../../../i18n/catalogs/temperatureCurveChartUi";
import { useMemo, useState } from "react";
import { daylightSpans, finiteExtent, formatHour, formatNumber, linearScale, niceTicks } from "../../../../utils/urbanThermal/chartScales";
import { HOURS, type ThermalResult } from "../../../../utils/urbanThermal/types";
import ChartFrame, { Tip, axisText, type LegendItem } from "./ChartFrame";

interface Props {
  result: ThermalResult;
  /** 24 项 shortwave（W/m²），用于推日出/日落；缺失则不画昼夜带 */
  shortwave?: ArrayLike<number> | null;
  hour: number;
  selectedCell: number | null;
  onHour: (h: number) => void;
}

const H = 190;
const M = { l: 40, r: 10, t: 8, b: 22 };

export default function TemperatureCurveChart({ result, shortwave, hour, selectedCell, onHour }: Props) {
  const tx = usePanelCatalog(TEMPERATURE_CURVE_CHART_TEXT, "temperatureCurveChartUi");
  const tu = usePanelCatalog(P6B_URBAN_THERMAL_TEXT, "p6bAnalysisUrbanThermal");
  const [hover, setHover] = useState<{ h: number; y: number } | null>(null);

  const series = useMemo(() => {
    const hottest: number[] = [], coolest: number[] = [], mean: number[] = [];
    for (let h = 0; h < HOURS; h++) {
      const t = result.temp[h];
      let lo = Infinity, hi = -Infinity, sum = 0;
      for (let i = 0; i < t.length; i++) { const v = t[i]; if (v < lo) lo = v; if (v > hi) hi = v; sum += v; }
      hottest.push(t.length ? hi : NaN);
      coolest.push(t.length ? lo : NaN);
      mean.push(t.length ? sum / t.length : NaN);
    }
    const sel = selectedCell != null && selectedCell >= 0 && selectedCell < result.nCells
      ? Array.from({ length: HOURS }, (_, h) => result.temp[h][selectedCell]) : null;
    return { hottest, coolest, mean, sel };
  }, [result, selectedCell]);

  const legend: LegendItem[] = [
    { label: tu("seriesAreaMean"), color: "var(--ut-s1)" },
    { label: tu("seriesHottestCell"), color: "var(--ut-s2)" },
    { label: tu("seriesCoolestCell"), color: "var(--ut-s3)", dash: "2 3" },
    { label: tu("seriesRuralBaselineTa"), color: "var(--ut-ink2)", dash: "7 3" },
    ...(series.sel ? [{ label: tu("seriesSelectedCell", { cell: String(selectedCell) }), color: "var(--ut-s4)", dash: "10 2 2 2" }] : []),
  ];

  const table = {
    head: [tu("tableTime"), tu("tableAreaMeanC"), tu("tableHottestCellC"), tu("tableCoolestCellC"), tu("tableBaselineTaC"), ...(series.sel ? [tu("tableSelectedCellC")] : [])],
    rows: Array.from({ length: HOURS }, (_, h) => [
      formatHour(h), formatNumber(series.mean[h]), formatNumber(series.hottest[h]), formatNumber(series.coolest[h]),
      formatNumber(result.ta[h]), ...(series.sel ? [formatNumber(series.sel[h])] : []),
    ]),
  };

  return (
    <ChartFrame title={tx("twentyFourHourTemperatureCurve")} subtitle={tu("tempCurveSubtitle")}
      legend={legend} table={table}
      footnote={tu("tempCurveFootnote")}>
      {(width) => {
        const W = Math.max(240, width);
        const all = [...series.mean, ...series.hottest, ...series.coolest, ...result.ta, ...(series.sel ?? [])];
        const ext = finiteExtent(all) ?? [0, 1];
        const { ticks, niceMin, niceMax } = niceTicks(ext[0], ext[1], 5);
        const x = linearScale([0, HOURS - 1], [M.l, W - M.r]);
        const y = linearScale([niceMin, niceMax], [H - M.b, M.t]);
        const line = (vals: ArrayLike<number>) => {
          let d = "", pen = false;
          for (let h = 0; h < HOURS; h++) {
            const v = vals[h];
            if (!Number.isFinite(v)) { pen = false; continue; }
            d += `${pen ? "L" : "M"}${x(h).toFixed(1)},${y(v).toFixed(1)}`;
            pen = true;
          }
          return d;
        };
        const nightBands: Array<[number, number]> = [];
        if (shortwave && shortwave.length >= HOURS) {
          const day = daylightSpans(shortwave);
          let cur = 0;
          for (const [s, e] of day) { if (s > cur) nightBands.push([cur, s]); cur = e; }
          if (cur < HOURS) nightBands.push([cur, HOURS]);
          if (!day.length) nightBands.splice(0, nightBands.length, [0, HOURS]);
        }
        const hx = (h: number) => Math.min(x(HOURS - 1), Math.max(x(0), x(h - 0.5)));
        const onMove = (e: React.PointerEvent<SVGRectElement>) => {
          const r = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - r.left) / r.width) * (W - M.l - M.r) + M.l;
          setHover({ h: Math.min(HOURS - 1, Math.max(0, Math.round(x.invert(px)))), y: e.clientY - r.top + M.t });
        };
        const drawn = [
          { key: "ta", vals: result.ta, color: "var(--ut-ink2)", dash: "7 3", label: tu("seriesBaselineTa") },
          { key: "mean", vals: series.mean, color: "var(--ut-s1)", label: tu("seriesAreaMean") },
          { key: "hot", vals: series.hottest, color: "var(--ut-s2)", label: tu("seriesHottestCell") },
          { key: "cool", vals: series.coolest, color: "var(--ut-s3)", dash: "2 3", label: tu("seriesCoolestCell") },
          ...(series.sel ? [{ key: "sel", vals: series.sel, color: "var(--ut-s4)", dash: "10 2 2 2", label: tu("seriesSelectedCell", { cell: String(selectedCell) }) }] : []),
        ];
        return (
          <div style={{ position: "relative" }}>
            <svg width={W} height={H} role="img" aria-label={tx("twentyFourHourRegionalAverage")} style={{ display: "block", touchAction: "none" }}>
              {nightBands.map(([s, e], i) => (
                <rect key={i} x={hx(s)} y={M.t} width={Math.max(0, hx(e) - hx(s))} height={H - M.t - M.b} fill="var(--ut-night)" />
              ))}
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={M.l} x2={W - M.r} y1={y(t)} y2={y(t)} stroke="var(--ut-grid)" strokeWidth="1" />
                  <text x={M.l - 5} y={y(t) + 3} textAnchor="end" style={axisText}>{formatNumber(t, t % 1 ? 1 : 0)}</text>
                </g>
              ))}
              <text x={4} y={M.t + 2} style={axisText}>°C</text>
              <line x1={M.l} x2={W - M.r} y1={H - M.b} y2={H - M.b} stroke="var(--ut-axis)" />
              {[0, 3, 6, 9, 12, 15, 18, 21, 23].map((h) => (
                <text key={h} x={x(h)} y={H - 6} textAnchor="middle" style={axisText}>{h}</text>
              ))}
              {drawn.map((s) => (
                <path key={s.key} d={line(s.vals)} fill="none" stroke={s.color} strokeWidth="2" strokeDasharray={s.dash}
                  strokeLinejoin="round" strokeLinecap="round" />
              ))}
              <line x1={x(hour)} x2={x(hour)} y1={M.t} y2={H - M.b} stroke="var(--ut-ink)" strokeWidth="1" strokeDasharray="3 3" opacity="0.75" />
              {hover && (
                <g pointerEvents="none">
                  <line x1={x(hover.h)} x2={x(hover.h)} y1={M.t} y2={H - M.b} stroke="var(--ut-ink2)" strokeWidth="1" />
                  {drawn.map((s) => Number.isFinite(s.vals[hover.h]) && (
                    <circle key={s.key} cx={x(hover.h)} cy={y(s.vals[hover.h])} r="4" fill={s.color} stroke="var(--ut-surface)" strokeWidth="2" />
                  ))}
                </g>
              )}
              {/* 命中区远大于标记：整个绘图区 */}
              <rect x={M.l} y={M.t} width={W - M.l - M.r} height={H - M.t - M.b} fill="transparent" style={{ cursor: "crosshair" }}
                onPointerMove={onMove} onPointerLeave={() => setHover(null)}
                onClick={() => hover && onHour(hover.h)} />
            </svg>
            {hover && (
              <Tip x={x(hover.h)} y={hover.y} width={W}>
                <div style={{ fontWeight: 700 }}>{formatHour(hover.h)}{hover.h === hour ? tx("mapCurrent") : ""}</div>
                {drawn.map((s) => (
                  <div key={s.key} style={{ display: "flex", gap: 8, justifyContent: "space-between" }}>
                    <span style={{ color: "var(--ut-ink2)" }}>{s.label}</span>
                    <span>{formatNumber(s.vals[hover.h])} °C</span>
                  </div>
                ))}
              </Tip>
            )}
          </div>
        );
      }}
    </ChartFrame>
  );
}
