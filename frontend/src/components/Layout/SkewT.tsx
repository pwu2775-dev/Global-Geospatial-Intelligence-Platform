/**
 * 模式探空图（Skew-T log-P）——windy.com「模式探空预报」同类图表。
 * 合成一个 SVG：背景是 skew 处理过的等温线网格 + 干绝热线网格 + 对数气压网格，
 * 叠加温度/露点两条剖面曲线、一条从地面抬升的干绝热参考线（绿色高亮）、
 * 每层一个风羽（风向+风速），悬停任意高度可同时读出该处的气压/海拔/温度/露点/
 * 风速风向——读数口径与 skewT.ts 的 interpolateAtY 完全一致（在相邻两层间做线性
 * 插值，正好等于画出来的折线段本身，不会出现"悬停读数和曲线对不上"）。
 *
 * 干绝热线是泊松方程的直接代数解（标准气象公式，定义明确、可互逆验证，见
 * skewT.test.ts），不是编造。但仍然不画湿绝热线、不算 LCL/CCL/CAPE——那些需要
 * 沿湿绝热线做完整气块抬升轨迹与环境曲线求交点，明显更复杂的算法，算错了比
 * 不算更糟（契约见后端 weather_sounding.py 顶部注释）。
 */

import { useMemo, useState } from "react";
import { useCatalog } from "../../i18n/catalog";
import { P6A_LAYOUT } from "../../i18n/catalogs/p6aLayout";
import { useElementWidth } from "../Analysis/urbanThermal/charts/ChartFrame";
import { niceTicks } from "../../utils/urbanThermal/chartScales";
import {
  pressureToY, yToPressure, skewedX, interpolateAtY, windBarbGeometry, kmhToKt,
  dryAdiabatPoints, dryAdiabatThetaTicks, potentialTempC,
  type SkewGeom, type SoundingLevelLike,
} from "../../utils/skewT";

export interface SkewTLevel {
  pressure_hpa: number;
  height_m: number;
  temp_c: number;
  dewpoint_c: number | null;
  wind_speed_kmh: number | null;
  wind_dir_deg: number | null;
}
export interface SkewTSurface {
  pressure_hpa: number | null;
  height_m: number | null;
  temp_c: number | null;
  dewpoint_c: number | null;
  wind_speed_kmh: number | null;
  wind_dir_deg: number | null;
}

// 背景网格固定标注这些标准等压面（与后端抓取的层完全一致，纯粹是坐标参考线，
// 有没有实测数据落在其上都画——就像温度轴的整十度网格线一样）。
const GRID_PRESSURES = [1000, 850, 700, 500, 400, 300, 250, 200, 150, 100, 70, 50, 30];

const LEFT_W = 32;   // 左侧气压刻度
const BARB_W = 30;   // 右侧风羽列
const BOTTOM_H = 18; // 底部温度刻度
const TOP_PAD = 6;
const NATURAL_PLOT_W = 300;
const NATURAL_PLOT_H = 420;

function windBarbGlyph(speedKmh: number | null, dirDeg: number | null, cx: number, cy: number, key: React.Key) {
  if (speedKmh == null) return null;
  const g = windBarbGeometry(speedKmh);
  if (!g) return null;
  const rot = dirDeg ?? 0;
  if (g.calm) {
    return <circle key={key} cx={cx} cy={cy} r={2.6} fill="none" stroke="var(--text-2)" strokeWidth={1} />;
  }
  return (
    <g key={key} transform={`translate(${cx},${cy}) rotate(${rot})`} stroke="var(--text-1)" strokeWidth={1.1} fill="var(--text-1)">
      {g.staff && <line x1={g.staff.x1} y1={g.staff.y1} x2={g.staff.x2} y2={g.staff.y2} />}
      {g.ticks.map((t, i) => <line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} />)}
      {g.pennants.map((p, i) => <polygon key={i} points={p.points} />)}
    </g>
  );
}

export default function SkewT({ surface, levels, fillHeight }: {
  surface: SkewTSurface | null;
  levels: SkewTLevel[];
  fillHeight?: number;
}) {
  const t = useCatalog(P6A_LAYOUT, "p6aLayout");
  const [wrapRef, availW] = useElementWidth<HTMLDivElement>(NATURAL_PLOT_W + LEFT_W + BARB_W);
  const [hoverY, setHoverY] = useState<number | null>(null);

  // 按气压从大到小（地面→高空）排序，地面实况有值就并入曲线最底端的一个点。
  const sortedLevels = useMemo(
    () => [...levels].filter((l) => l.temp_c != null).sort((a, b) => b.pressure_hpa - a.pressure_hpa),
    [levels],
  );
  const allPoints: SoundingLevelLike[] = useMemo(() => {
    const pts: SoundingLevelLike[] = [...sortedLevels];
    if (surface && surface.pressure_hpa != null && surface.temp_c != null) {
      pts.push({
        pressure_hpa: surface.pressure_hpa,
        height_m: surface.height_m,
        temp_c: surface.temp_c,
        dewpoint_c: surface.dewpoint_c,
        wind_speed_kmh: surface.wind_speed_kmh,
        wind_dir_deg: surface.wind_dir_deg,
      });
    }
    return pts.sort((a, b) => b.pressure_hpa - a.pressure_hpa);
  }, [sortedLevels, surface]);

  if (allPoints.length < 2) return null;

  const pBottom = allPoints[0].pressure_hpa * 1.01;
  const pTop = allPoints[allPoints.length - 1].pressure_hpa * 0.96;

  const temps = allPoints.map((p) => p.temp_c).filter((v): v is number => v != null);
  const dews = allPoints.map((p) => p.dewpoint_c).filter((v): v is number => v != null);
  const tExtent = [...temps, ...dews];
  const tTicks = niceTicks(Math.min(...tExtent) - 3, Math.max(...tExtent) + 3, 6);

  const availPlotW = Math.max(NATURAL_PLOT_W, availW - LEFT_W - BARB_W);
  const plotW = availPlotW;
  const vScale = fillHeight && fillHeight > NATURAL_PLOT_H + BOTTOM_H + TOP_PAD
    ? Math.min(2, (fillHeight - BOTTOM_H - TOP_PAD) / NATURAL_PLOT_H)
    : 1;
  const plotH = Math.round(NATURAL_PLOT_H * vScale);

  const geom: SkewGeom = {
    plotWidth: plotW, plotHeight: plotH,
    tMin: tTicks.niceMin, tMax: tTicks.niceMax,
    pTop, pBottom,
    skewPxPerPxY: 0.9,
  };

  // 悬停用：每个数据点在当前几何下的像素 y（升序，供 interpolateAtY 二分查找）。
  const ptYsDesc = allPoints.map((p) => pressureToY(p.pressure_hpa, geom));
  const ascIdx = ptYsDesc.map((_, i) => i).sort((a, b) => ptYsDesc[a] - ptYsDesc[b]);
  const ptsAsc = ascIdx.map((i) => allPoints[i]);
  const ysAsc = ascIdx.map((i) => ptYsDesc[i]);

  const totalW = LEFT_W + plotW + BARB_W;
  const totalH = TOP_PAD + plotH + BOTTOM_H;

  // 注意：这两条 path 画在 <g transform="translate(LEFT_W,TOP_PAD)"> 内部，
  // TOP_PAD 已经由外层 g 的 transform 统一处理，这里的 y 不能再加一次 TOP_PAD——
  // 否则会和同一批数据点的 <circle cy={y}>（未加 TOP_PAD）错位 6px，曲线对不上自己的点。
  const tempPath = allPoints.map((p) => {
    const y = pressureToY(p.pressure_hpa, geom);
    return `${skewedX(p.temp_c as number, y, geom).toFixed(1)},${y.toFixed(1)}`;
  }).join(" L");
  const dewPoints = allPoints.filter((p) => p.dewpoint_c != null);
  const dewPath = dewPoints.map((p) => {
    const y = pressureToY(p.pressure_hpa, geom);
    return `${skewedX(p.dewpoint_c as number, y, geom).toFixed(1)},${y.toFixed(1)}`;
  }).join(" L");

  const isotherms = tTicks.ticks;

  // 干绝热线网格 + 从地面抬升的那一条高亮显示。地面点优先取 allPoints[0]
  // （已把 surface 并入并按气压降序排过，气压最大即最靠地面的一点）。
  const dryAdiabatThetas = dryAdiabatThetaTicks(geom);
  const groundPoint = allPoints[0];
  const parcelTheta = groundPoint?.temp_c != null ? potentialTempC(groundPoint.temp_c, groundPoint.pressure_hpa) : null;

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const py = e.clientY - rect.top - TOP_PAD;
    setHoverY(Math.max(0, Math.min(plotH, py)));
  };

  const hv = hoverY != null ? interpolateAtY(ptsAsc, ysAsc, hoverY) : null;
  const hvPressure = hoverY != null ? yToPressure(hoverY, geom) : null;
  const tempX = hv?.temp_c != null && hoverY != null ? skewedX(hv.temp_c, hoverY, geom) : null;
  // 中间温度/露点提示框要跟着悬停点走，但曲线点越靠图右（高空+skew 叠加，越往上
  // 越靠右）就越容易和右侧固定位置的风速框撞在一起——按曲线点在图宽的哪一半决定
  // 提示框画在它的左边还是右边，而不是像最初那版那样按悬停的垂直位置判断
  // （那样在悬停顶部时，曲线点本身也可能还在图左半，反而把框往右推进风羽列）。
  const midFlip = tempX != null && tempX > plotW * 0.55;

  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "3px 12px", fontSize: 9, color: "var(--text-3)", marginBottom: 6 }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
          <svg width="14" height="8" aria-hidden><line x1={0} y1={4} x2={14} y2={4} stroke="var(--high)" strokeWidth={1.6} /></svg>{t("skewLegendTemperature")}
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
          <svg width="14" height="8" aria-hidden><line x1={0} y1={4} x2={14} y2={4} stroke="var(--info)" strokeWidth={1.6} /></svg>{t("skewLegendDewpoint")}
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
          <svg width="14" height="8" aria-hidden><line x1={0} y1={4} x2={14} y2={4} stroke="#5ec87a" strokeWidth={1.6} /></svg>{t("skewLegendParcelDryAdiabat")}
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
          <svg width="14" height="8" aria-hidden><line x1={0} y1={4} x2={14} y2={4} stroke="#c98a4a" strokeWidth={1.2} strokeDasharray="1,2" /></svg>{t("skewLegendDryAdiabatGrid")}
        </span>
        <span>{t("skewWindBarbLegend")}</span>
      </div>
      <div ref={wrapRef} style={{ position: "relative", overflowX: "auto", overflowY: "hidden", paddingBottom: 4 }}>
        <svg width={totalW} height={totalH} style={{ display: "block" }}
          onMouseMove={onMove} onMouseLeave={() => setHoverY(null)}
          role="img" aria-label={t("skewAria")}>
          <g transform={`translate(${LEFT_W},${TOP_PAD})`}>
            {/* 气压网格（对数刻度）+ 左侧标注 */}
            {GRID_PRESSURES.filter((p) => p >= geom.pTop && p <= geom.pBottom).map((p) => {
              const y = pressureToY(p, geom);
              return (
                <g key={p}>
                  <line x1={0} y1={y} x2={plotW} y2={y} stroke="var(--border-2)" strokeWidth={0.5} opacity={0.6} />
                  <text x={-4} y={y + 3} textAnchor="end" fontSize={8} fill="var(--text-3)" fontFamily="var(--font-mono)">{p}</text>
                </g>
              );
            })}
            {/* 等温线（skew 斜线） */}
            {isotherms.map((t) => (
              <line key={t}
                x1={skewedX(t, 0, geom)} y1={0}
                x2={skewedX(t, plotH, geom)} y2={plotH}
                stroke="var(--border-2)" strokeWidth={0.5} opacity={0.5} />
            ))}
            {/* 干绝热线网格（曲线，随高度左偏——教科书 Skew-T 的标准背景参考线之一） */}
            {dryAdiabatThetas.map((theta) => (
              <polyline key={theta} points={dryAdiabatPoints(theta, geom)}
                fill="none" stroke="#c98a4a" strokeWidth={0.5} strokeDasharray="1,2" opacity={0.4} />
            ))}
            {/*
             * 从地面抬升的干绝热参考线（高亮）：经过地面实测点的那一条干绝热线，
             * 延伸到图顶——只到干绝热阶段，不切换到湿绝热（不算 LCL），如实反映范围。
             */}
            {parcelTheta != null && (
              <polyline points={dryAdiabatPoints(parcelTheta, geom)}
                fill="none" stroke="#5ec87a" strokeWidth={1.4} opacity={0.85} />
            )}
            {/* 底部温度轴标注（画在图底所在的实际气压刻度线上，与等温线在该处的 x 对齐） */}
            {isotherms.map((t) => (
              <text key={t} x={skewedX(t, plotH, geom)} y={plotH + 12} textAnchor="middle" fontSize={8}
                fill="var(--text-3)" fontFamily="var(--font-mono)">{t}°</text>
            ))}
            {/* 露点/温度曲线 */}
            {dewPath && <path d={`M${dewPath}`} fill="none" stroke="var(--info)" strokeWidth={1.6} />}
            <path d={`M${tempPath}`} fill="none" stroke="var(--high)" strokeWidth={1.8} />
            {/* 数据点 */}
            {allPoints.map((p, i) => {
              const y = pressureToY(p.pressure_hpa, geom);
              return (
                <circle key={i} cx={skewedX(p.temp_c as number, y, geom)} cy={y} r={1.6} fill="var(--high)" />
              );
            })}
            {/* 悬停十字线 + 曲线上的读数点 */}
            {hoverY != null && (
              <>
                <line x1={0} y1={hoverY} x2={plotW} y2={hoverY} stroke="var(--text-1)" strokeWidth={1} strokeDasharray="2,2" opacity={0.55} />
                {hv?.temp_c != null && (
                  <circle cx={skewedX(hv.temp_c, hoverY, geom)} cy={hoverY} r={2.6} fill="none" stroke="var(--high)" strokeWidth={1.4} />
                )}
                {hv?.dewpoint_c != null && (
                  <circle cx={skewedX(hv.dewpoint_c, hoverY, geom)} cy={hoverY} r={2.6} fill="none" stroke="var(--info)" strokeWidth={1.4} />
                )}
              </>
            )}
          </g>
          {/* 风羽列（不参与 skew，独立竖直排列在最右侧） */}
          <g transform={`translate(${LEFT_W + plotW + BARB_W / 2},${TOP_PAD})`}>
            <line x1={0} y1={0} x2={0} y2={plotH} stroke="var(--border-2)" strokeWidth={0.5} opacity={0.4} />
            {allPoints.map((p, i) => {
              const y = pressureToY(p.pressure_hpa, geom);
              return windBarbGlyph(p.wind_speed_kmh, p.wind_dir_deg, 0, y, i);
            })}
            {hoverY != null && hv && (
              <line x1={-6} y1={hoverY} x2={6} y2={hoverY} stroke="var(--text-1)" strokeWidth={1} strokeDasharray="2,2" opacity={0.55} />
            )}
          </g>
        </svg>

        {/* 悬停提示框：左侧海拔/气压，右侧风速风向——同 windy 的双框读数布局 */}
        {hoverY != null && hv && (
          <>
            <div role="tooltip" style={{
              position: "absolute", top: TOP_PAD + hoverY - 10, pointerEvents: "none", zIndex: 5,
              left: LEFT_W + 4,
              background: "var(--bg-1)", border: "1px solid var(--border-strong)", borderRadius: 3,
              padding: "4px 7px", fontSize: 10, lineHeight: 1.5, color: "var(--text-1)",
              whiteSpace: "nowrap", boxShadow: "0 2px 10px rgba(0,0,0,0.4)", fontFamily: "var(--font-mono)",
            }}>
              <div>{hv.height_m != null ? Math.round(hv.height_m) + "m" : "—"}</div>
              <div>{hvPressure != null ? Math.round(hvPressure) + "hPa" : "—"}</div>
            </div>
            <div role="tooltip" style={{
              position: "absolute", top: TOP_PAD + hoverY - 10, pointerEvents: "none", zIndex: 5,
              left: totalW - BARB_W - 4,
              background: "var(--bg-1)", border: "1px solid var(--border-strong)", borderRadius: 3,
              padding: "4px 7px", fontSize: 10, lineHeight: 1.5, color: "var(--text-1)",
              whiteSpace: "nowrap", boxShadow: "0 2px 10px rgba(0,0,0,0.4)", fontFamily: "var(--font-mono)",
              transform: "translateX(-100%)",
            }}>
              <div>{hv.wind_speed_kmh != null ? `${Math.round(hv.wind_speed_kmh)}km/h(${kmhToKt(hv.wind_speed_kmh)}kt)` : "—"}</div>
              <div>{hv.wind_dir_deg != null ? `${Math.round(hv.wind_dir_deg)}°` : "—"}</div>
            </div>
            <div role="tooltip" style={{
              position: "absolute", top: TOP_PAD + hoverY - 10, pointerEvents: "none", zIndex: 5,
              left: !midFlip && tempX != null ? LEFT_W + tempX + 10 : undefined,
              right: midFlip && tempX != null ? totalW - LEFT_W - tempX + 10 : undefined,
              background: "var(--bg-1)", border: "1px solid var(--border-strong)", borderRadius: 3,
              padding: "4px 7px", fontSize: 10, lineHeight: 1.5, color: "var(--text-1)",
              whiteSpace: "nowrap", boxShadow: "0 2px 10px rgba(0,0,0,0.4)", fontFamily: "var(--font-mono)",
            }}>
              <div style={{ color: "var(--high)" }}>{t("skewTooltipTemperature", { v: hv.temp_c != null ? hv.temp_c.toFixed(1) + "°C" : "—" })}</div>
              <div style={{ color: "var(--info)" }}>{t("skewTooltipDewpoint", { v: hv.dewpoint_c != null ? hv.dewpoint_c.toFixed(1) + "°C" : "—" })}</div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
