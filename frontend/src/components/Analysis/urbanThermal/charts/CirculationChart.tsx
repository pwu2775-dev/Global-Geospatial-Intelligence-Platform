/** 局地环流：上图环流风速（m/s）、下图最大上升速度（cm/s），共享横轴（不做双 Y 轴）。 */

import { useCatalog as usePanelCatalog } from "../../../../i18n/catalog";
import { CIRCULATION_CHART_TEXT } from "../../../../i18n/catalogs/circulationChartUi";
import { P6B_URBAN_THERMAL_TEXT } from "../../../../i18n/catalogs/p6bAnalysisUrbanThermal";
import { useState } from "react";
import { finiteExtent, formatHour, formatNumber, linearScale, niceTicks } from "../../../../utils/urbanThermal/chartScales";
import { HOURS, type ThermalResult } from "../../../../utils/urbanThermal/types";
import ChartFrame, { Tip, axisText, type LegendItem } from "./ChartFrame";

interface Props { result: ThermalResult; hour: number; onHour: (h: number) => void }

const M = { l: 40, r: 10, t: 6, b: 20 };
const PH = 72; // 每个子图绘图高度
const GAP = 16;

export default function CirculationChart({ result, hour, onHour }: Props) {
  const tx = usePanelCatalog(CIRCULATION_CHART_TEXT, "circulationChartUi");
  const tu = usePanelCatalog(P6B_URBAN_THERMAL_TEXT, "p6bAnalysisUrbanThermal");
  const [hover, setHover] = useState<{ h: number; y: number } | null>(null);
  const speed = result.circulation.meanSpeed;
  const up = result.circulation.maxUpdraft;
  const legend: LegendItem[] = [
    { label: tu("legendCirculationSpeed"), color: "var(--ut-s1)" },
    { label: tu("legendMaxUpdraft"), color: "var(--ut-s2)", dash: "2 3" },
  ];
  const table = {
    head: [tu("circulationTimeColumn"), tu("circulationSpeedColumn"), tu("circulationUpdraftColumn")],
    rows: Array.from({ length: HOURS }, (_, h) => [formatHour(h), formatNumber(speed[h], 2), formatNumber(up[h], 1)]),
  };
  return (
    <ChartFrame title={tx("localCirculation")} subtitle={tu("circulationSubtitle")}
      legend={legend} table={table}
      footnote={tu("circulationFootnote")}>
      {(width) => {
        const W = Math.max(240, width);
        const H = M.t + PH + GAP + PH + M.b;
        const x = linearScale([0, HOURS - 1], [M.l, W - M.r]);
        const panels = [
          { vals: speed, color: "var(--ut-s1)", dash: undefined, top: M.t, unit: "m/s", digits: 2, name: tu("panelCirculationSpeed") },
          { vals: up, color: "var(--ut-s2)", dash: "2 3", top: M.t + PH + GAP, unit: "cm/s", digits: 1, name: tu("panelMaxUpdraft") },
        ].map((p) => {
          const ext = finiteExtent(p.vals) ?? [0, 1];
          const { ticks, niceMax } = niceTicks(Math.min(0, ext[0]), Math.max(ext[1], 1e-6), 3);
          const y = linearScale([ticks[0], niceMax], [p.top + PH, p.top]);
          let d = "";
          p.vals.forEach((v, h) => { if (Number.isFinite(v)) d += `${d ? "L" : "M"}${x(h).toFixed(1)},${y(v).toFixed(1)}`; });
          return { ...p, ticks, y, d };
        });
        const onMove = (e: React.PointerEvent<SVGRectElement>) => {
          const r = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - r.left) / r.width) * (W - M.l - M.r) + M.l;
          setHover({ h: Math.min(HOURS - 1, Math.max(0, Math.round(x.invert(px)))), y: e.clientY - r.top });
        };
        return (
          <div style={{ position: "relative" }}>
            <svg width={W} height={H} role="img" aria-label={tx("hourlyLocalCirculationWindSpeedAndMaxRiseSpeed")} style={{ display: "block", touchAction: "none" }}>
              {panels.map((p) => (
                <g key={p.name}>
                  {p.ticks.map((t) => (
                    <g key={t}>
                      <line x1={M.l} x2={W - M.r} y1={p.y(t)} y2={p.y(t)} stroke="var(--ut-grid)" />
                      <text x={M.l - 5} y={p.y(t) + 3} textAnchor="end" style={axisText}>{formatNumber(t, t % 1 ? 1 : 0)}</text>
                    </g>
                  ))}
                  <text x={4} y={p.top + 8} style={axisText}>{p.unit}</text>
                  <line x1={M.l} x2={W - M.r} y1={p.top + PH} y2={p.top + PH} stroke="var(--ut-axis)" />
                  <path d={p.d} fill="none" stroke={p.color} strokeWidth="2" strokeDasharray={p.dash} strokeLinejoin="round" strokeLinecap="round" />
                  {hover && Number.isFinite(p.vals[hover.h]) && (
                    <circle cx={x(hover.h)} cy={p.y(p.vals[hover.h])} r="4" fill={p.color} stroke="var(--ut-surface)" strokeWidth="2" pointerEvents="none" />
                  )}
                </g>
              ))}
              {[0, 3, 6, 9, 12, 15, 18, 21, 23].map((h) => (
                <text key={h} x={x(h)} y={H - 6} textAnchor="middle" style={axisText}>{h}</text>
              ))}
              <line x1={x(hour)} x2={x(hour)} y1={M.t} y2={M.t + PH + GAP + PH} stroke="var(--ut-ink)" strokeDasharray="3 3" opacity="0.75" />
              {hover && <line x1={x(hover.h)} x2={x(hover.h)} y1={M.t} y2={M.t + PH + GAP + PH} stroke="var(--ut-ink2)" pointerEvents="none" />}
              <rect x={M.l} y={M.t} width={W - M.l - M.r} height={PH * 2 + GAP} fill="transparent" style={{ cursor: "crosshair" }}
                onPointerMove={onMove} onPointerLeave={() => setHover(null)} onClick={() => hover && onHour(hover.h)} />
            </svg>
            {hover && (
              <Tip x={x(hover.h)} y={hover.y} width={W}>
                <div style={{ fontWeight: 700 }}>{formatHour(hover.h)}</div>
                <div>{tx("circulationWindSpeed") + " "} {formatNumber(speed[hover.h], 2)} m/s</div>
                <div>{tx("maxRise") + " "} {formatNumber(up[hover.h], 1)} cm/s</div>
              </Tip>
            )}
          </div>
        );
      }}
    </ChartFrame>
  );
}
