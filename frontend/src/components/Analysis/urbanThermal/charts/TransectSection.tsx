/** 剖面：上图沿程温度，下图水平风矢（沿剖面方向分量）与上升/下沉箭头。垂直结构为诊断推断。 */

import { useCatalog as usePanelCatalog } from "../../../../i18n/catalog";
import { P6B_URBAN_THERMAL_TEXT } from "../../../../i18n/catalogs/p6bAnalysisUrbanThermal";
import { TRANSECT_SECTION_TEXT } from "../../../../i18n/catalogs/transectSectionUi";
import { useMemo, useState } from "react";
import { finiteExtent, formatHour, formatNumber, formatSigned, linearScale, niceTicks } from "../../../../utils/urbanThermal/chartScales";
import { sampleField, sampleTransect } from "../../../../utils/urbanThermal/transect";
import type { ThermalGrid, ThermalResult } from "../../../../utils/urbanThermal/types";
import ChartFrame, { Tip, axisText, type LegendItem } from "./ChartFrame";

interface Props {
  result: ThermalResult;
  grid: ThermalGrid | null;
  transect: [[number, number], [number, number]] | null;
  hour: number;
}

const M = { l: 40, r: 10 };
const TEMP_H = 100;
const WIND_H = 84;
const GAP = 14;
const TOP = 8;
const N = 60;

const TEMP_TOP = TOP;
const WIND_TOP = TOP + TEMP_H + GAP;
const BOTTOM = WIND_TOP + WIND_H + 22;

function arrow(cx: number, cy: number, dx: number, dy: number): string {
  // 以 (cx,cy) 为中心、向量 (dx,dy)（像素）的箭头路径
  const len = Math.hypot(dx, dy);
  if (len < 0.5) return "";
  const x0 = cx - dx / 2, y0 = cy - dy / 2, x1 = cx + dx / 2, y1 = cy + dy / 2;
  const ux = dx / len, uy = dy / len;
  const h = Math.min(5, len * 0.5);
  const l = `${x1 - ux * h - uy * h * 0.6},${y1 - uy * h + ux * h * 0.6}`;
  const r = `${x1 - ux * h + uy * h * 0.6},${y1 - uy * h - ux * h * 0.6}`;
  return `M${x0},${y0}L${x1},${y1}M${l}L${x1},${y1}L${r}`;
}

export default function TransectSection({ result, grid, transect, hour }: Props) {
  const tx = usePanelCatalog(TRANSECT_SECTION_TEXT, "transectSectionUi");
  const tu = usePanelCatalog(P6B_URBAN_THERMAL_TEXT, "p6bAnalysisUrbanThermal");
  const [hover, setHover] = useState<{ i: number; y: number } | null>(null);

  const sampled = useMemo(() => {
    if (!grid || !transect) return null;
    try {
      const samples = sampleTransect(grid, transect[0], transect[1], N);
      const temp = sampleField(grid, result.temp[hour], samples);
      const u = sampleField(grid, result.windU[hour], samples);
      const v = sampleField(grid, result.windV[hour], samples);
      const up = sampleField(grid, result.updraft[hour], samples);
      const cosLat = Math.cos((((transect[0][1] + transect[1][1]) / 2) * Math.PI) / 180);
      const ex = (transect[1][0] - transect[0][0]) * cosLat, ey = transect[1][1] - transect[0][1];
      const el = Math.hypot(ex, ey) || 1;
      const along = u.map((uu, i) => (uu == null || v[i] == null ? null : (uu * ex + (v[i] as number) * ey) / el));
      return { samples, temp, u, v, up, along, error: null as null };
    } catch {
      return { error: "transectSamplingNotReady" as string };
    }
  }, [grid, transect, result, hour]);

  const legend: LegendItem[] = [
    { label: tu("transectAlongTemp"), color: "var(--ut-s1)" },
    { label: tu("transectUpdraft"), color: "var(--ut-s2)", kind: "swatch" },
    { label: tu("transectDowndraft"), color: "var(--ut-s1)", kind: "swatch" },
  ];

  const empty = (msg: string) => (
    <ChartFrame title={tx("profile")} table={{ head: [tu("transectStatus")], rows: [[tu(msg)]] }}>
      {() => <div style={{ padding: "22px 8px", textAlign: "center", fontSize: 11, color: "var(--ut-ink2)", lineHeight: 1.7 }}>{tu(msg)}</div>}
    </ChartFrame>
  );

  if (!transect || !grid) return empty("transectDrawHint");
  if (!sampled) return empty("transectSamplingNotReady");
  if (sampled.error !== null) return empty(sampled.error);

  const { samples, temp, along, up, u, v } = sampled;
  const table = {
    head: [tu("transectHeadDistance"), tu("transectHeadTemperature"), tu("transectHeadAlongWind"), tu("transectHeadWindSpeed"), tu("transectHeadUpdraft")],
    rows: samples.map((s, i) => [
      formatNumber(s.distKm, 2), formatNumber(temp[i]), formatSigned(along[i], 2),
      u[i] == null || v[i] == null ? "—" : formatNumber(Math.hypot(u[i] as number, v[i] as number), 2), formatSigned(up[i], 1),
    ]),
  };

  return (
    <ChartFrame title={tx("profileAlong", { v1: String(formatHour(hour)) })} subtitle={tu("transectSubtitle")}
      legend={legend} table={table}
      footnote={tu("transectFootnote")}>
      {(width) => {
        const W = Math.max(260, width);
        const dmax = samples[samples.length - 1]?.distKm ?? 1;
        const x = linearScale([0, dmax || 1], [M.l, W - M.r]);
        const ext = finiteExtent(temp) ?? [0, 1];
        const { ticks, niceMin, niceMax } = niceTicks(ext[0], ext[1], 3);
        const y = linearScale([niceMin, niceMax], [TEMP_TOP + TEMP_H, TEMP_TOP]);
        let d = "", pen = false;
        temp.forEach((t, i) => {
          if (t == null) { pen = false; return; }
          d += `${pen ? "L" : "M"}${x(samples[i].distKm).toFixed(1)},${y(t).toFixed(1)}`;
          pen = true;
        });
        const alongMax = Math.max(0.1, ...along.map((a) => Math.abs(a ?? 0)));
        const upMax = Math.max(0.1, ...up.map((a) => Math.abs(a ?? 0)));
        const step = Math.max(1, Math.round(N / Math.max(4, Math.floor((W - M.l - M.r) / 34))));
        const spacing = ((W - M.l - M.r) / (N - 1)) * step;
        const windMid = WIND_TOP + WIND_H * 0.28;
        const upMid = WIND_TOP + WIND_H * 0.74;
        const hi = hover ? samples[hover.i] : null;
        const xTicks = niceTicks(0, dmax || 1, 4).ticks.filter((t) => t <= (dmax || 1) + 1e-9);
        const onMove = (e: React.PointerEvent<SVGRectElement>) => {
          const r = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - r.left) / r.width) * (W - M.l - M.r) + M.l;
          const dist = x.invert(px);
          let best = 0, bd = Infinity;
          samples.forEach((s, i) => { const dd = Math.abs(s.distKm - dist); if (dd < bd) { bd = dd; best = i; } });
          setHover({ i: best, y: e.clientY - r.top + TOP });
        };
        return (
          <div style={{ position: "relative" }}>
            <svg width={W} height={BOTTOM} role="img" aria-label={tx("profileTemperatureWind")} style={{ display: "block", touchAction: "none" }}>
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={M.l} x2={W - M.r} y1={y(t)} y2={y(t)} stroke="var(--ut-grid)" />
                  <text x={M.l - 5} y={y(t) + 3} textAnchor="end" style={axisText}>{formatNumber(t, t % 1 ? 1 : 0)}</text>
                </g>
              ))}
              <text x={4} y={TEMP_TOP + 8} style={axisText}>°C</text>
              <line x1={M.l} x2={W - M.r} y1={TEMP_TOP + TEMP_H} y2={TEMP_TOP + TEMP_H} stroke="var(--ut-axis)" />
              <path d={d} fill="none" stroke="var(--ut-s1)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />

              {/* 下图：风矢与升降箭头 */}
              <text x={4} y={windMid + 3} style={axisText}>{tx("wind")}</text>
              <text x={4} y={upMid + 3} style={axisText}>{tx("riseFall")}</text>
              <line x1={M.l} x2={W - M.r} y1={windMid} y2={windMid} stroke="var(--ut-grid)" />
              <line x1={M.l} x2={W - M.r} y1={upMid} y2={upMid} stroke="var(--ut-grid)" />
              {samples.map((s, i) => {
                if (i % step !== 0) return null;
                const cx = x(s.distKm);
                const a = along[i], w = up[i];
                const maxLen = Math.min(spacing * 0.9, 30);
                return (
                  <g key={i}>
                    {a != null && <path d={arrow(cx, windMid, (a / alongMax) * maxLen, 0)} stroke="var(--ut-ink2)" strokeWidth="1.6" fill="none" strokeLinecap="round" />}
                    {w != null && <path d={arrow(cx, upMid, 0, -(w / upMax) * 22)} stroke={w >= 0 ? "var(--ut-s2)" : "var(--ut-s1)"} strokeWidth="2" fill="none" strokeLinecap="round" />}
                  </g>
                );
              })}
              <line x1={M.l} x2={W - M.r} y1={WIND_TOP + WIND_H} y2={WIND_TOP + WIND_H} stroke="var(--ut-axis)" />
              {xTicks.map((t) => (
                <text key={t} x={x(t)} y={WIND_TOP + WIND_H + 12} textAnchor="middle" style={axisText}>{formatNumber(t, t % 1 ? 1 : 0)}</text>
              ))}
              <text x={W - M.r} y={BOTTOM - 1} textAnchor="end" style={axisText}>{tx("distanceFromStart")}</text>

              {hi && (
                <line x1={x(hi.distKm)} x2={x(hi.distKm)} y1={TEMP_TOP} y2={WIND_TOP + WIND_H} stroke="var(--ut-ink2)" pointerEvents="none" />
              )}
              {hover && temp[hover.i] != null && (
                <circle cx={x(samples[hover.i].distKm)} cy={y(temp[hover.i] as number)} r="4" fill="var(--ut-s1)" stroke="var(--ut-surface)" strokeWidth="2" pointerEvents="none" />
              )}
              <rect x={M.l} y={TEMP_TOP} width={W - M.l - M.r} height={WIND_TOP + WIND_H - TEMP_TOP} fill="transparent" style={{ cursor: "crosshair" }}
                onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
            </svg>
            {hover && hi && (
              <Tip x={x(hi.distKm)} y={hover.y} width={W}>
                <div style={{ fontWeight: 700 }}>{tx("distanceFromStart2") + " "} {formatNumber(hi.distKm, 2)} km</div>
                 <div>{tx("temperature") + " "} {temp[hover.i] == null ? tu("transectOutsideDomain") : `${formatNumber(temp[hover.i])} °C`}</div>
                <div>{tx("windAlongPath") + " "} {formatSigned(along[hover.i], 2)} m/s</div>
                <div>{(up[hover.i] ?? 0) >= 0 ? tx("updraft") : tx("downdraft")} {formatNumber(Math.abs(up[hover.i] ?? 0), 1)} cm/s</div>
              </Tip>
            )}
          </div>
        );
      }}
    </ChartFrame>
  );
}
