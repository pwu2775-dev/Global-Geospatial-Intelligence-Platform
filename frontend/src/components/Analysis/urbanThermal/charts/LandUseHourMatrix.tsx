/** 土地利用 × 小时矩阵：色 = 该类地表相对区域均值的温度异常（发散色阶），null（域内无该类）用斜线纹理。 */

import { useCatalog as usePanelCatalog } from "../../../../i18n/catalog";
import { LAND_USE_HOUR_MATRIX_TEXT } from "../../../../i18n/catalogs/landUseHourMatrixUi";
import { P6B_URBAN_THERMAL_TEXT } from "../../../../i18n/catalogs/p6bAnalysisUrbanThermal";
import { useId, useMemo, useState } from "react";
import { divergingColor, finiteExtent, formatHour, formatNumber, formatSigned } from "../../../../utils/urbanThermal/chartScales";
import { CLASS_KEYS, HOURS, type ClassKey, type ThermalResult } from "../../../../utils/urbanThermal/types";
import ChartFrame, { Tip, axisText } from "./ChartFrame";

export const CLASS_LABEL: Record<ClassKey, string> = {
  impervious: "classImpervious", tree: "classTree", grass_crop: "classGrassCrop", bare: "classBare", water: "classWater",
};

interface Props {
  result: ThermalResult;
  hour: number;
  onHour: (h: number) => void;
}

const M = { l: 66, r: 6, t: 14, b: 18 };
const ROW_H = 24;

export default function LandUseHourMatrix({ result, hour, onHour }: Props) {
  const tx = usePanelCatalog(LAND_USE_HOUR_MATRIX_TEXT, "landUseHourMatrixUi");
  const tu = usePanelCatalog(P6B_URBAN_THERMAL_TEXT, "p6bAnalysisUrbanThermal");
  const patId = useId().replace(/:/g, "");
  const [hover, setHover] = useState<{ k: ClassKey; h: number; x: number; y: number } | null>(null);

  const { maxAbs, missing } = useMemo(() => {
    const ext = finiteExtent(CLASS_KEYS.flatMap((k) => result.classMean[k]));
    const m = ext ? Math.max(Math.abs(ext[0]), Math.abs(ext[1])) : 1;
    const miss = CLASS_KEYS.filter((k) => result.classMean[k].every((v) => v == null));
    return { maxAbs: m > 0 ? m : 1, missing: miss };
  }, [result]);

  const classLabels = CLASS_KEYS.reduce((acc, k) => { acc[k] = tu(CLASS_LABEL[k]); return acc; }, {} as Record<ClassKey, string>);

  const table = {
    head: [tu("matrixTimeColumn"), ...CLASS_KEYS.map((k) => `${classLabels[k]} °C`)],
    rows: Array.from({ length: HOURS }, (_, h) => [
      formatHour(h), ...CLASS_KEYS.map((k) => (result.classMean[k][h] == null ? tu("matrixMissing") : formatSigned(result.classMean[k][h], 2))),
    ]),
  };

  return (
    <ChartFrame title={tx("landUseHour")} subtitle={tu("matrixSubtitle")}
      table={table}
      footnote={missing.length
        ? tu("matrixMissingFootnote", { classes: missing.map((k) => classLabels[k]).join(tu("listSeparator")) })
        : tu("matrixAllPresentFootnote")}>
      {(width) => {
        const W = Math.max(260, width);
        const cw = (W - M.l - M.r) / HOURS;
        const H = M.t + ROW_H * CLASS_KEYS.length + M.b + 22;
        const stops = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1];
        const legendY = M.t + ROW_H * CLASS_KEYS.length + M.b;
        const lw = Math.min(180, W - M.l - M.r - 60);
        return (
          <div style={{ position: "relative" }}>
            <svg width={W} height={H} role="img" aria-label={tx("surfaceTypeHourlyTemperatureAnomalyHeatMatrix")} style={{ display: "block" }}>
              <defs>
                <pattern id={patId} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <rect width="6" height="6" fill="var(--ut-surface)" />
                  <line x1="0" y1="0" x2="0" y2="6" stroke="var(--ut-muted)" strokeWidth="1.5" />
                </pattern>
              </defs>
              {[0, 3, 6, 9, 12, 15, 18, 21].map((h) => (
                <text key={h} x={M.l + (h + 0.5) * cw} y={M.t - 4} textAnchor="middle" style={axisText}>{h}</text>
              ))}
              {CLASS_KEYS.map((k, r) => (
                <g key={k}>
                  <text x={M.l - 6} y={M.t + r * ROW_H + ROW_H / 2 + 3.5} textAnchor="end"
                    style={{ ...axisText, fill: "var(--ut-ink2)", fontSize: 10.5 }}>{classLabels[k]}</text>
                  {Array.from({ length: HOURS }, (_, h) => {
                    const v = result.classMean[k][h];
                    return (
                      <rect key={h} x={M.l + h * cw + 1} y={M.t + r * ROW_H + 1} width={Math.max(1, cw - 2)} height={ROW_H - 2} rx="2"
                        fill={v == null ? `url(#${patId})` : divergingColor(v, maxAbs)}
                        stroke={v == null ? "var(--ut-axis)" : "none"} strokeWidth="0.75" />
                    );
                  })}
                </g>
              ))}
              <rect x={M.l + hour * cw} y={M.t - 1} width={cw} height={ROW_H * CLASS_KEYS.length + 2} fill="none"
                stroke="var(--ut-ink)" strokeWidth="1.5" rx="2" pointerEvents="none" />
              {/* 命中区：每个单元格整格 */}
              {CLASS_KEYS.map((k, r) => Array.from({ length: HOURS }, (_, h) => (
                <rect key={`${k}${h}`} x={M.l + h * cw} y={M.t + r * ROW_H} width={cw} height={ROW_H} fill="transparent"
                  style={{ cursor: "pointer" }}
                  onPointerMove={(e) => {
                    const rc = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
                    setHover({ k, h, x: e.clientX - rc.left, y: e.clientY - rc.top });
                  }}
                  onPointerLeave={() => setHover(null)}
                  onClick={() => onHour(h)} />
              )))}
              {/* 色阶图例：冷 - 0 - 暖 */}
              <g transform={`translate(${M.l},${legendY})`}>
                {stops.map((s, i) => (
                  <rect key={i} x={(i * lw) / stops.length} y={0} width={lw / stops.length} height={8} fill={divergingColor(s * maxAbs, maxAbs)} />
                ))}
                <text x={0} y={19} style={axisText}>{formatSigned(-maxAbs, 1)}</text>
                <text x={lw / 2} y={19} textAnchor="middle" style={axisText}>0</text>
                <text x={lw} y={19} textAnchor="end" style={axisText}>{formatSigned(maxAbs, 1)}</text>
                <text x={lw + 8} y={8} style={axisText}>{tu("matrixColorScaleLabel")}</text>
              </g>
            </svg>
            {hover && (
              <Tip x={hover.x} y={hover.y + 10} width={W}>
                <div style={{ fontWeight: 700 }}>{classLabels[hover.k]} · {formatHour(hover.h)}</div>
                {result.classMean[hover.k][hover.h] == null
                  ? <div style={{ color: "var(--ut-ink2)" }}>{tx("classDoesNotExistInDomain")}</div>
                  : <div>{tx("relativeRegionalAverage") + " "} {formatSigned(result.classMean[hover.k][hover.h], 2)} °C
                    <span style={{ color: "var(--ut-ink2)" }}>{tu("matrixAreaMeanInTip", { mean: formatNumber(result.ta[hover.h]) })}</span></div>}
              </Tip>
            )}
          </div>
        );
      }}
    </ChartFrame>
  );
}
