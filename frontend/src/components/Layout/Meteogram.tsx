/**
 * 48 小时气象图（单点位）。合成为一个 SVG，共享一条悬停十字线与一个提示框，
 * 悬停任意时刻可同时读出该小时的温度/体感/湿度/降水/概率/风速/阵风/风向/云量/气压精确值。
 * 每个子图都有真实的数值刻度线（niceTicks），不再只靠折线上稀疏的文字标注。
 * 降水的「量(mm)」与「概率(%)」单位不同，不再共用同一段高度——概率单独画成一条透明度色带。
 */

import { useMemo, useState } from "react";
import { useCatalog } from "../../i18n/catalog";
import { P6A_LAYOUT } from "../../i18n/catalogs/p6aLayout";
import { linearScale, niceTicks } from "../../utils/urbanThermal/chartScales";
import { useElementWidth } from "../Analysis/urbanThermal/charts/ChartFrame";
import { dateLabelOf, hmLabelOf, hourOf } from "../../utils/weatherTime";

interface Hour {
  time: string;
  temperature_2m?: number | null;
  apparent_temperature?: number | null;
  relative_humidity_2m?: number | null;
  precipitation?: number | null;
  precipitation_probability?: number | null;
  wind_speed_10m?: number | null;
  wind_gusts_10m?: number | null;
  wind_direction_10m?: number | null;
  pressure_msl?: number | null;
  cloud_cover?: number | null;
}

const HOURS = 48;
const PX = 13; // 每小时像素宽

function num(v: number | null | undefined, d = 0): number {
  return v == null || Number.isNaN(v) ? d : v;
}

function linePath(vals: number[], x: (i: number) => number, y: (v: number) => number): string {
  let d = "", pen = false;
  for (let i = 0; i < vals.length; i++) {
    const v = vals[i];
    if (v == null || Number.isNaN(v)) { pen = false; continue; }
    d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    pen = true;
  }
  return d;
}

const AXIS_STYLE: React.CSSProperties = { fontSize: 8, fill: "var(--text-3)", fontVariantNumeric: "tabular-nums" };

/** 左侧数值刻度 + 横向网格线（真实比例尺，而非只标数据点本身的文字）。 */
function YAxis({ ticks, y, w, unit }: { ticks: number[]; y: (v: number) => number; w: number; unit?: string }) {
  return (
    <g>
      {ticks.map((t, i) => (
        <g key={i}>
          <line x1={0} y1={y(t)} x2={w} y2={y(t)} stroke="var(--border-2)" strokeWidth={0.5} strokeDasharray="1,2" opacity={0.5} />
          <text x={2} y={y(t) - 1.5} style={AXIS_STYLE}>{t}{unit ?? ""}</text>
        </g>
      ))}
    </g>
  );
}

function LegendRow({ items }: { items: { swatch: React.ReactNode; label: string }[] }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "3px 12px", fontSize: 9, color: "var(--text-3)", marginBottom: 6 }}>
      {items.map((it, i) => (
        <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>{it.swatch}{it.label}</span>
      ))}
    </div>
  );
}
const swLine = (c: string, dash?: string) => (
  <svg width="14" height="8" aria-hidden><line x1={0} y1={4} x2={14} y2={4} stroke={c} strokeWidth={1.6} strokeDasharray={dash} /></svg>
);
const swBox = (c: string) => <span aria-hidden style={{ width: 9, height: 9, background: c, display: "inline-block", opacity: 0.8 }} />;

// 各子图的基准高度（未按容器拉伸前）。
const BASE_H = { T: 64, P: 50, PROB: 8, W: 48, H: 40, C: 22, PR: 40 };
const GAP = 16; // 每个子图标题所占高度——不随拉伸放大，放大了标题行会显得不协调
const AXIS_H = 16;
const NATURAL_TOTAL = BASE_H.T + BASE_H.P + BASE_H.PROB + BASE_H.W + BASE_H.H + BASE_H.C + BASE_H.PR + 6 * GAP + 3 + AXIS_H;

export default function Meteogram({ hourly, fillHeight }: { hourly: Hour[]; fillHeight?: number }) {
  const t = useCatalog(P6A_LAYOUT, "p6aLayout");
  const hours = useMemo(() => hourly.slice(0, HOURS), [hourly]);
  // 容器变宽时（例如在浮窗里而不是 ~380px 的窄侧栏）让图表跟着撑满可用宽度，
  // 而不是死守每小时 13px、在容器右侧空出一大块——容器变窄回到侧栏时仍退回
  // 最小宽度 + 横向滚动，行为不变。
  const [wrapRef, availW] = useElementWidth<HTMLDivElement>(HOURS * PX);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (hours.length < 2) return null;
  const n = hours.length;
  const W = Math.max(n * PX, availW);
  const stepX = W / Math.max(n - 1, 1);
  const x = (i: number) => i * stepX;

  // 浮窗被向下拖大时，调用方（DetailPanel 的 MeteogramModal）会把内容区实际可用高度
  // 传进来；只在容器比图表本身自然高度还高时才放大各子图的绘图区(不缩小)，
  // 让"往下拉大浮窗"和"往右拉宽浮窗"一样会被图表填满，而不是只把外层容器撑高、
  // 图表本身还是老尺寸、下面空出一大块。放大倍数封顶，避免线图被拉得过于稀疏难看。
  const vScale = fillHeight && fillHeight > NATURAL_TOTAL ? Math.min(2.4, fillHeight / NATURAL_TOTAL) : 1;
  const sv = (px: number) => Math.round(px * vScale);

  // ── 各系列 ──
  const temp = hours.map((h) => num(h.temperature_2m, NaN));
  const feels = hours.map((h) => num(h.apparent_temperature, NaN));
  const humidity = hours.map((h) => num(h.relative_humidity_2m, NaN));
  const precip = hours.map((h) => num(h.precipitation));
  const prob = hours.map((h) => num(h.precipitation_probability, NaN));
  const wind = hours.map((h) => num(h.wind_speed_10m, NaN));
  const gust = hours.map((h) => num(h.wind_gusts_10m, NaN));
  const cloud = hours.map((h) => num(h.cloud_cover));
  const pres = hours.map((h) => num(h.pressure_msl, NaN));

  // ── 比例尺（niceTicks 给出规整刻度，而不是数据 min/max±1）──
  const H_T = sv(BASE_H.T), H_P = sv(BASE_H.P), H_PROB = sv(BASE_H.PROB), H_W = sv(BASE_H.W),
        H_H = sv(BASE_H.H), H_C = sv(BASE_H.C), H_PR = sv(BASE_H.PR);

  const tExtent = [...temp, ...feels].filter(Number.isFinite);
  const tTicks = niceTicks(tExtent.length ? Math.min(...tExtent) : 0, tExtent.length ? Math.max(...tExtent) : 1, 3);
  const yT = linearScale([tTicks.niceMin, tTicks.niceMax], [H_T - 2, 2]);

  const pMax = Math.max(1, ...precip);
  const pTicks = niceTicks(0, pMax, 3);
  const yP = linearScale([pTicks.niceMin, pTicks.niceMax], [H_P, 0]);

  const wExtent = [...wind, ...gust].filter(Number.isFinite);
  const wTicks = niceTicks(0, wExtent.length ? Math.max(...wExtent) : 5, 3);
  const yW = linearScale([wTicks.niceMin, wTicks.niceMax], [H_W - 2, 2]);

  const hTicks = niceTicks(0, 100, 3);
  const yH = linearScale([hTicks.niceMin, hTicks.niceMax], [H_H - 2, 2]);

  const prExtent = pres.filter(Number.isFinite);
  const prTicks = niceTicks(prExtent.length ? Math.min(...prExtent) : 1000, prExtent.length ? Math.max(...prExtent) : 1020, 3);
  const yPr = linearScale([prTicks.niceMin, prTicks.niceMax], [H_PR - 2, 2]);

  // ── 小时刻度（沿用 dateLabelOf/hourOf，不再经过 Date()）──
  const ticks = hours.map((h, i) => ({ i, hour: hourOf(h.time), label: hourOf(h.time) === 0 ? dateLabelOf(h.time) : t("meteoHourTick", { hour: hourOf(h.time) }) }))
    .filter((t) => t.hour % 6 === 0);

  // 各子图从上到下堆叠的累计 y 偏移
  let cursor = 0;
  const yTemp = cursor; cursor += GAP + H_T;
  const yPrecip = cursor; cursor += GAP + H_P + H_PROB + 3;
  const yWind = cursor; cursor += GAP + H_W;
  const yHum = cursor; cursor += GAP + H_H;
  const yCloud = cursor; cursor += GAP + H_C;
  const yPres = cursor; cursor += GAP + H_PR;
  const totalH = cursor + AXIS_H;

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const idx = Math.round(px / stepX);
    setHoverIdx(Math.max(0, Math.min(n - 1, idx)));
  };

  const hv = hoverIdx != null ? hours[hoverIdx] : null;
  const hvX = hoverIdx != null ? x(hoverIdx) : 0;
  const flip = hvX > W * 0.62;

  return (
    <div>
      <LegendRow items={[
        { swatch: swLine("#f8704a"), label: t("legendTemperature") }, { swatch: swLine("#d8a840", "3,2"), label: t("legendFeels") },
        { swatch: swBox("#3b82f6"), label: t("legendPrecipitation") }, { swatch: swBox("#48a8d8"), label: t("legendProbability") },
        { swatch: swLine("#44ff88"), label: t("legendWind") }, { swatch: swLine("#7dffb0", "3,2"), label: t("legendGust") },
        { swatch: swLine("#5ec8f0"), label: t("legendHumidity") }, { swatch: swBox("#cfd8e6"), label: t("legendCloud") }, { swatch: swLine("#c08cf0"), label: t("legendPressure") },
      ]} />
      <div ref={wrapRef} style={{ overflowX: "auto", overflowY: "hidden", paddingBottom: 4, position: "relative" }}>
        <svg width={W} height={totalH} style={{ display: "block" }}
          onMouseMove={onMove} onMouseLeave={() => setHoverIdx(null)}
          role="img" aria-label={t("meteoAria")}>
          {/* 温度 */}
          <g transform={`translate(0,${yTemp})`}>
            <text x={0} y={-3} fontSize={9} fill="var(--text-3)">{t("meteoTempTitle")}</text>
            <YAxis ticks={tTicks.ticks} y={yT} w={W} />
            <path d={linePath(feels, x, yT)} fill="none" stroke="#d8a840" strokeWidth={1} strokeDasharray="3,2" opacity={0.75} />
            <path d={linePath(temp, x, yT)} fill="none" stroke="#f8704a" strokeWidth={1.6} />
          </g>
          {/* 降水量(柱) + 降水概率(独立色带，不与 mm 共用高度轴) */}
          <g transform={`translate(0,${yPrecip})`}>
            <text x={0} y={-3} fontSize={9} fill="var(--text-3)">{t("meteoPrecipTitle")}</text>
            <YAxis ticks={pTicks.ticks} y={yP} w={W} />
            {precip.map((v, i) => {
              const h0 = yP(0), h1 = yP(v);
              return v > 0 ? <rect key={i} x={x(i) - stepX * 0.35} y={Math.min(h0, h1)} width={stepX * 0.7} height={Math.abs(h1 - h0)} fill="#3b82f6" opacity={0.85} /> : null;
            })}
            <g transform={`translate(0,${H_P + 3})`}>
              <text x={0} y={7} fontSize={7.5} fill="var(--text-faint)">{t("meteoProbabilityAxis")}</text>
              {prob.map((v, i) => Number.isFinite(v) ? (
                <rect key={i} x={x(i) - stepX * 0.42} y={0} width={stepX * 0.84} height={H_PROB} fill="#48a8d8" opacity={Math.max(0.06, v / 100)} />
              ) : null)}
            </g>
          </g>
          {/* 风速 + 阵风 + 风向箭头 */}
          <g transform={`translate(0,${yWind})`}>
            <text x={0} y={-3} fontSize={9} fill="var(--text-3)">{t("meteoWindTitle")}</text>
            <YAxis ticks={wTicks.ticks} y={yW} w={W} />
            <path d={linePath(gust, x, yW)} fill="none" stroke="#7dffb0" strokeWidth={1} strokeDasharray="3,2" opacity={0.6} />
            <path d={linePath(wind, x, yW)} fill="none" stroke="#44ff88" strokeWidth={1.4} />
            {hours.map((h, i) => i % 3 === 0 && h.wind_direction_10m != null ? (
              <g key={i} transform={`translate(${x(i)}, ${H_W - 6}) rotate(${h.wind_direction_10m})`}>
                <path d="M0,-3 L0,3 M0,-3 L-1.5,-1 M0,-3 L1.5,-1" stroke="var(--text-dim)" strokeWidth={0.7} fill="none" />
              </g>
            ) : null)}
          </g>
          {/* 湿度（此前虽已取数但从未画出） */}
          <g transform={`translate(0,${yHum})`}>
            <text x={0} y={-3} fontSize={9} fill="var(--text-3)">{t("meteoHumidityTitle")}</text>
            <YAxis ticks={hTicks.ticks} y={yH} w={W} />
            <path d={linePath(humidity, x, yH)} fill="none" stroke="#5ec8f0" strokeWidth={1.4} />
          </g>
          {/* 云量 */}
          <g transform={`translate(0,${yCloud})`}>
            <text x={0} y={-3} fontSize={9} fill="var(--text-3)">{t("meteoCloudTitle")}</text>
            {cloud.map((v, i) => (
              <rect key={i} x={x(i) - stepX * 0.45} y={0} width={stepX * 0.9} height={H_C} fill="#cfd8e6" opacity={0.06 + (v / 100) * 0.5} />
            ))}
          </g>
          {/* 气压 */}
          <g transform={`translate(0,${yPres})`}>
            <text x={0} y={-3} fontSize={9} fill="var(--text-3)">{t("meteoPressureTitle")}</text>
            <YAxis ticks={prTicks.ticks} y={yPr} w={W} />
            <path d={linePath(pres, x, yPr)} fill="none" stroke="#c08cf0" strokeWidth={1.3} />
          </g>
          {/* 时间轴 */}
          <g transform={`translate(0,${totalH - AXIS_H})`}>
            {ticks.map((t, i) => (
              <g key={i}>
                <line x1={x(t.i)} y1={0} x2={x(t.i)} y2={3} stroke="var(--border-strong)" strokeWidth={1} />
                <text x={x(t.i)} y={13} fontSize={8} fill={t.hour === 0 ? "var(--text-dim)" : "var(--text-muted)"}
                  fontFamily="var(--font-mono)" textAnchor="middle">{t.label}</text>
              </g>
            ))}
          </g>
          {/* 共享悬停十字线 */}
          {hoverIdx != null && (
            <line x1={hvX} y1={0} x2={hvX} y2={totalH - AXIS_H} stroke="var(--text-1)" strokeWidth={1} opacity={0.35} />
          )}
        </svg>

        {/* 共享悬停提示框：一次读出该小时的全部量 */}
        {hv && (
          <div role="tooltip" style={{
            position: "absolute", top: 20, pointerEvents: "none", zIndex: 5,
            left: flip ? undefined : hvX + 14, right: flip ? W - hvX + 14 : undefined,
            background: "var(--bg-1)", border: "1px solid var(--border-strong)", borderRadius: 3,
            padding: "6px 9px", fontSize: 10.5, lineHeight: 1.6, color: "var(--text-1)",
            whiteSpace: "nowrap", boxShadow: "0 2px 10px rgba(0,0,0,0.4)", fontFamily: "var(--font-mono)",
          }}>
            <div style={{ fontFamily: "inherit", fontSize: 10.5, color: "var(--text-dim)", marginBottom: 2 }}>{dateLabelOf(hv.time)} {hmLabelOf(hv.time)}</div>
            <div>{t("meteoTooltipTempFeels", {
              temp: Number.isFinite(num(hv.temperature_2m, NaN)) ? Math.round(hv.temperature_2m!) + "°" : "—",
              feels: Number.isFinite(num(hv.apparent_temperature, NaN)) ? Math.round(hv.apparent_temperature!) + "°" : "—",
            })}</div>
            <div>{t("meteoTooltipHumidity", { humidity: hv.relative_humidity_2m != null ? Math.round(hv.relative_humidity_2m) + "%" : "—" })}</div>
            <div>{t("meteoTooltipPrecip", {
              precip: hv.precipitation != null ? hv.precipitation.toFixed(1) + " mm" : "0.0 mm",
              prob: hv.precipitation_probability != null ? Math.round(hv.precipitation_probability) + "%" : "—",
            })}</div>
            <div>{t("meteoTooltipWind", {
              wind: hv.wind_speed_10m != null ? Math.round(hv.wind_speed_10m) + " km/h" : "—",
              gust: hv.wind_gusts_10m != null ? Math.round(hv.wind_gusts_10m) + " km/h" : "—",
            })}</div>
            <div>{t("meteoTooltipCloudPressure", {
              cloud: hv.cloud_cover != null ? Math.round(hv.cloud_cover) + "%" : "—",
              pressure: hv.pressure_msl != null ? Math.round(hv.pressure_msl) + " hPa" : "—",
            })}</div>
          </div>
        )}
      </div>
    </div>
  );
}
