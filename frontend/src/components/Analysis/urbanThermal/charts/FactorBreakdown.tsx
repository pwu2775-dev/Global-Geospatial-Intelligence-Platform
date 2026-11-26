/** 选中格因子贡献分解：surface / water / anthro / terrain 四项发散条（正右暖、负左冷）+ 合计。 */

import { useCatalog as usePanelCatalog } from "../../../../i18n/catalog";
import { FACTOR_BREAKDOWN_TEXT } from "../../../../i18n/catalogs/factorBreakdownUi";
import { P6B_URBAN_THERMAL_TEXT } from "../../../../i18n/catalogs/p6bAnalysisUrbanThermal";
import { useState } from "react";
import { divergingColor, formatHour, formatNumber, formatSigned, linearScale, niceTicks } from "../../../../utils/urbanThermal/chartScales";
import type { ThermalResult } from "../../../../utils/urbanThermal/types";
import ChartFrame, { Tip, axisText } from "./ChartFrame";

interface Props { result: ThermalResult; hour: number; selectedCell: number | null }

const FACTORS = [
  { key: "surface", label: "factorSurfaceLabel", why: "factorSurfaceWhy" },
  { key: "water", label: "factorWaterLabel", why: "factorWaterWhy" },
  { key: "anthro", label: "factorAnthroLabel", why: "factorAnthroWhy" },
  { key: "terrain", label: "factorTerrainLabel", why: "factorTerrainWhy" },
] as const;

const ROW_H = 28;
const M = { l: 52, r: 44, t: 6, b: 22 };

export default function FactorBreakdown({ result, hour, selectedCell }: Props) {
  const tx = usePanelCatalog(FACTOR_BREAKDOWN_TEXT, "factorBreakdownUi");
  const tu = usePanelCatalog(P6B_URBAN_THERMAL_TEXT, "p6bAnalysisUrbanThermal");
  const [hover, setHover] = useState<number | null>(null);
  const valid = selectedCell != null && selectedCell >= 0 && selectedCell < result.nCells;

  if (!valid) {
    return (
      <ChartFrame title={tx("factorContributionDecomposition")} table={{ head: [tu("factorItemColumn")], rows: [[tu("factorSelectCellHint")]] }}>
        {() => (
          <div style={{ padding: "26px 8px", textAlign: "center", fontSize: 11, color: "var(--ut-ink2)", lineHeight: 1.7 }}>
            {tx("factorContributionExplanation")}
          </div>
        )}
      </ChartFrame>
    );
  }

  const cell = selectedCell as number;
  const vals = FACTORS.map((f) => result.contrib[f.key][hour][cell]);
  const total = result.anom[hour][cell];
  const rows = [...FACTORS.map((f, i) => ({ ...f, label: tu(f.label), why: tu(f.why), v: vals[i] })), { key: "total", label: tu("factorTotalLabel"), why: tu("factorTotalWhy"), v: total }];
  const table = {
    head: [tu("factorItemColumn"), tu("factorContributionColumn")],
    rows: [...rows.map((r) => [r.label, formatSigned(r.v, 2)]), [tu("factorAbsoluteTemperature"), `${formatNumber(result.temp[hour][cell], 1)}`]],
  };
  return (
    <ChartFrame title={tx("factorContributionDecompositionCell", { v1: String(cell), v2: String(formatHour(hour)) })}
      subtitle={tu("factorSubtitle")} table={table}
      footnote={tu("factorFootnote", { temp: formatNumber(result.temp[hour][cell], 1), mean: formatNumber(result.ta[hour], 1), anom: formatSigned(total, 2) })}>
      {(width) => {
        const W = Math.max(240, width);
        const maxAbs = Math.max(0.05, ...rows.map((r) => Math.abs(r.v)));
        const { ticks, niceMax } = niceTicks(0, maxAbs, 3);
        const ext = niceMax;
        const x = linearScale([-ext, ext], [M.l, W - M.r]);
        const H = M.t + rows.length * ROW_H + M.b;
        return (
          <div style={{ position: "relative" }}>
            <svg width={W} height={H} role="img" aria-label={tx("factorContributionToTemperatureAnomaly")} style={{ display: "block" }}>
              {[...ticks.filter((t) => t > 0).map((t) => -t), ...ticks].map((t) => (
                <g key={t}>
                  <line x1={x(t)} x2={x(t)} y1={M.t} y2={M.t + rows.length * ROW_H} stroke={t === 0 ? "var(--ut-axis)" : "var(--ut-grid)"} />
                  <text x={x(t)} y={H - 6} textAnchor="middle" style={axisText}>{formatNumber(t, t % 1 ? 1 : 0)}</text>
                </g>
              ))}
              {rows.map((r, i) => {
                const top = M.t + i * ROW_H;
                const isTotal = r.key === "total";
                const x0 = x(0), x1 = x(r.v);
                const barY = top + (isTotal ? 7 : 6);
                return (
                  <g key={r.key} opacity={hover == null || hover === i ? 1 : 0.55}>
                    {isTotal && <line x1={4} x2={W - 4} y1={top + 1} y2={top + 1} stroke="var(--ut-axis)" />}
                    <text x={M.l - 6} y={top + ROW_H / 2 + 3.5} textAnchor="end"
                      style={{ ...axisText, fill: "var(--ut-ink2)", fontSize: 10.5, fontWeight: isTotal ? 700 : 400 }}>{r.label}</text>
                    <rect x={Math.min(x0, x1)} y={barY} width={Math.max(1, Math.abs(x1 - x0))} height={ROW_H - 14} rx="2"
                      fill={divergingColor(r.v, ext)} stroke={r.v === 0 ? "var(--ut-axis)" : "none"} />
                    <text x={W - M.r + 4} y={top + ROW_H / 2 + 3.5} style={{ ...axisText, fill: "var(--ut-ink)", fontWeight: isTotal ? 700 : 400 }}>{formatSigned(r.v, 2)}</text>
                    <rect x={0} y={top} width={W} height={ROW_H} fill="transparent" onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} />
                  </g>
                );
              })}
            </svg>
            {hover != null && (
              <Tip x={x(0)} y={M.t + hover * ROW_H + ROW_H} width={W}>
                <div style={{ fontWeight: 700 }}>{rows[hover].label} {formatSigned(rows[hover].v, 2)} °C</div>
                <div style={{ color: "var(--ut-ink2)", whiteSpace: "normal", maxWidth: 220 }}>{rows[hover].why}</div>
              </Tip>
            )}
          </div>
        );
      }}
    </ChartFrame>
  );
}
