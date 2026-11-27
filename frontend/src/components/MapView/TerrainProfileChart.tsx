/**
 * 地形剖面图：沿程距离-高程曲线，带刻度、悬停精确读数、爬升/下降/最高/最低统计与数据表。
 *
 * 这是地图「地形剖面」测量工具的读数图。它悬浮在地图最上层、不在任何图表看板作用域内，
 * 而 ChartFrame 依赖的 --ut-* 配色令牌只在 .ut-dash / .cl-root 作用域里定义，因此这里
 * 自带一套作用域令牌（.tpro-root，暗/亮两套），再套用共享的 ChartFrame / niceTicks /
 * linearScale / Tip，使本图与项目其余图表在刻度、主题、交互上完全一致。
 */

import { useMemo, useState } from "react";
import { finiteExtent, formatNumber, linearScale, niceTicks } from "../../utils/urbanThermal/chartScales";
import ChartFrame, { Tip, axisText } from "../Analysis/urbanThermal/charts/ChartFrame";
import { useCatalog } from "../../i18n/catalog";
import { P6A_MAP_POPUPS } from "../../i18n/catalogs/p6aMapPopups";

const THEME_CSS = `
.tpro-root {
  --ut-surface: #161616; --ut-tipbg: #0c0c0c;
  --ut-ink: #ffffff; --ut-ink2: #c3c2b7; --ut-muted: #898781;
  --ut-grid: #2c2c2a; --ut-axis: #4a4a47;
  --ut-s1: #3987e5; --ut-s2: #d95926; --ut-s3: #199e70; --ut-s4: #c98500;
  color-scheme: dark;
}
:root[data-theme="light"] .tpro-root {
  --ut-surface: #fcfcfb; --ut-tipbg: #ffffff;
  --ut-ink: #0b0b0b; --ut-ink2: #52514e; --ut-muted: #6b6a66;
  --ut-grid: #e1e0d9; --ut-axis: #c3c2b7;
  --ut-s1: #2a78d6; --ut-s2: #eb6834; --ut-s3: #1baf7a; --ut-s4: #eda100;
  color-scheme: light;
}
`;

/** 与 MapInteractions 里 elevProfile 对齐的剖面数据。 */
export interface ElevProfile {
  /** 采样点：[{距离米 d, 海拔米 e}]，按距离升序 */
  profile: { d: number; e: number }[];
  distance: number;
  min: number;
  max: number;
  gain: number;
  loss: number;
}

const M = { l: 44, r: 12, t: 8, b: 30 };
const H = 150;

function fmtDist(m: number): string {
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toFixed(2)} km`;
}

export default function TerrainProfileChart({ profile }: { profile: ElevProfile | null }) {
  const [hover, setHover] = useState<number | null>(null);
  const tx = useCatalog(P6A_MAP_POPUPS, "p6aMapPopups");

  const data = useMemo(() => {
    if (!profile || profile.profile.length < 2) return null;
    return profile;
  }, [profile]);

  if (!data) return null;

  const pts = data.profile;
  const totalM = data.distance || pts[pts.length - 1].d || 1;
  const ext = finiteExtent(pts.map((p) => p.e)) ?? [0, 1];
  const lo = Math.min(ext[0], data.min);
  const hi = Math.max(ext[1], data.max);

  const table = {
    head: [tx("terrainTableHeadDistance"), tx("terrainTableHeadElevation")],
    rows: pts.map((p) => [formatNumber(p.d / 1000, 2), formatNumber(p.e, 1)]),
  };

  return (
    <div className="tpro-root" style={{ width: 480, maxWidth: "calc(90 * var(--zvw))" }}>
      <style>{THEME_CSS}</style>
      <ChartFrame
        title={tx("terrainTitle")}
        subtitle={tx("terrainSubtitle", {
          dist: fmtDist(totalM), hi: Math.round(hi), lo: Math.round(lo),
          gain: Math.round(data.gain ?? 0), loss: Math.round(data.loss ?? 0),
        })}
        table={table}
        footnote={tx("terrainFootnote")}
      >
        {(width) => {
          const W = Math.max(280, width);
          const xSpan = Math.max(0.001, pts[pts.length - 1].d / 1000);
          const x = linearScale([0, xSpan], [M.l, W - M.r]);
          const { ticks, niceMin, niceMax } = niceTicks(lo, hi, 4);
          const y = linearScale([niceMin, niceMax], [H - M.b, M.t]);

          // 曲线 path
          let d = "";
          pts.forEach((p, i) => {
            d += `${i === 0 ? "M" : "L"}${x(p.d / 1000).toFixed(1)},${y(p.e).toFixed(1)}`;
          });
          // 面积多边形：曲线 + 右下/左下两点闭合
          const areaPts = `${x(0)},${H - M.b} ${d.replace(/^M/, "L")} ${x(xSpan)},${H - M.b}`;

          const xTicks = niceTicks(0, xSpan, 4).ticks.filter((t) => t <= xSpan + 1e-9);

          const onMove = (e: React.PointerEvent<SVGRectElement>) => {
            const r = e.currentTarget.getBoundingClientRect();
            const px = ((e.clientX - r.left) / r.width) * (W - M.l - M.r) + M.l;
            const km = x.invert(px);
            let best = 0, bd = Infinity;
            pts.forEach((p, i) => { const dd = Math.abs(p.d / 1000 - km); if (dd < bd) { bd = dd; best = i; } });
            setHover(best);
          };

          const hv = hover != null ? pts[hover] : null;

          return (
            <div style={{ position: "relative" }}>
              <svg width={W} height={H} role="img" aria-label={tx("terrainAria")} style={{ display: "block", touchAction: "none" }}>
                {ticks.map((t) => (
                  <g key={t}>
                    <line x1={M.l} x2={W - M.r} y1={y(t)} y2={y(t)} stroke="var(--ut-grid)" />
                    <text x={M.l - 5} y={y(t) + 3} textAnchor="end" style={axisText}>{formatNumber(t, 0)}</text>
                  </g>
                ))}
                <text x={8} y={M.t + 8} style={axisText}>{tx("terrainAxisElevation")}</text>
                <polygon points={areaPts} fill="var(--ut-s1)" opacity={0.14} />
                <path d={d} fill="none" stroke="var(--ut-s1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                <line x1={M.l} x2={W - M.r} y1={H - M.b} y2={H - M.b} stroke="var(--ut-axis)" />
                {xTicks.map((t) => (
                  <text key={t} x={x(t)} y={H - M.b + 13} textAnchor="middle" style={axisText}>{formatNumber(t, t % 1 ? 1 : 0)}</text>
                ))}
                <text x={W - M.r} y={H - 2} textAnchor="end" style={axisText}>{tx("terrainAxisDistance")}</text>
                {hv && (
                  <g pointerEvents="none">
                    <line x1={x(hv.d / 1000)} x2={x(hv.d / 1000)} y1={M.t} y2={H - M.b} stroke="var(--ut-ink2)" strokeDasharray="3 3" />
                    <circle cx={x(hv.d / 1000)} cy={y(hv.e)} r={4} fill="var(--ut-s1)" stroke="var(--ut-surface)" strokeWidth={2} />
                  </g>
                )}
                <rect x={M.l} y={M.t} width={W - M.l - M.r} height={H - M.t - M.b} fill="transparent"
                  style={{ cursor: "crosshair" }} onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
              </svg>
              {hv && (
                <Tip x={x(hv.d / 1000)} y={y(hv.e) - 12} width={W}>
                  <div style={{ fontWeight: 700 }}>{tx("terrainTipDistance", { km: formatNumber(hv.d / 1000, 2) })}</div>
                  <div>{tx("terrainTipElevation", { m: formatNumber(hv.e, 1) })}</div>
                </Tip>
              )}
            </div>
          );
        }}
      </ChartFrame>
    </div>
  );
}