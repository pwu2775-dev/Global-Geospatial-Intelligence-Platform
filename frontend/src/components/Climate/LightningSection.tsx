/**
 * 「气候 → 雷电」子页：Blitzortung 实时闪电的统计分析。
 * 与地图图层（weather-lightning）共用 lightningStore；本页打开即开始拉统计，不依赖图层开关，
 * 但热点格点击会顺带打开图层并飞过去。
 *
 * 口径提示（必须写在页面上，避免被读成绝对计数）：志愿者探测网覆盖不均；数据只从后端开始接收起累计。
 */

import { useEffect, useMemo, useState } from "react";
import type maplibregl from "maplibre-gl";
import { acquireLightning, useLightningStore } from "../../store/lightningStore";
import { useMapStore } from "../../store/mapStore";
import {
  AGE_COLORS, AGE_LABELS, WINDOWS, countInBounds, qualityLabel, type Bounds,
} from "../../utils/lightning";
import { StatusLine } from "./charts/common";

const chip = (on: boolean): React.CSSProperties => ({
  border: `1px solid ${on ? "var(--live)" : "var(--border)"}`, background: on ? "rgba(68,255,136,0.14)" : "transparent",
  color: on ? "var(--live)" : "var(--text-2)", fontSize: 10, padding: "2px 8px", cursor: "pointer", borderRadius: 3,
});

function Kpi({ value, label }: { value: string; label: string }) {
  return (
    <div style={{ padding: "7px 4px", minWidth: 0, borderRight: "1px solid var(--border-2)", textAlign: "center" }}>
      <div style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)", fontSize: 14, fontWeight: 700 }}>{value}</div>
      <div style={{ color: "var(--text-3)", fontSize: 9, marginTop: 2 }}>{label}</div>
    </div>
  );
}

const fmtN = (n: number) => n.toLocaleString("zh-CN");
const hhmm = (ms: number) => new Date(ms).toLocaleTimeString("zh-CN", { hour12: false, hour: "2-digit", minute: "2-digit" });

/** 分箱柱状图（SVG，随容器宽度缩放）。最后一根是进行中的分钟，用虚线框标出。 */
export function RateChart({ series, binMin, tEnd }: { series: number[]; binMin: number; tEnd: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 300, H = 84, padL = 26, padB = 14;
  const max = Math.max(1, ...series);
  const bw = (W - padL) / Math.max(1, series.length);
  const t0 = tEnd - series.length * binMin * 60_000;
  return (
    <div style={{ position: "relative" }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="闪电数分时柱状图" style={{ display: "block" }}>
        <line x1={padL} x2={W} y1={H - padB} y2={H - padB} stroke="var(--border-2)" />
        <text x={padL - 3} y={9} textAnchor="end" fontSize={8} fill="var(--text-3)">{fmtN(max)}</text>
        <text x={padL - 3} y={H - padB} textAnchor="end" fontSize={8} fill="var(--text-3)">0</text>
        {series.map((v, i) => {
          const h = (v / max) * (H - padB - 4);
          const last = i === series.length - 1;
          return (
            <rect key={i} x={padL + i * bw + 0.5} y={H - padB - h} width={Math.max(1, bw - 1)} height={Math.max(v ? 1 : 0, h)}
              fill={hover === i ? "#ffd400" : "#ff9100"} opacity={last ? 0.5 : 0.9}
              stroke={last ? "#ff9100" : "none"} strokeDasharray={last ? "2 1" : undefined}
              onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />
          );
        })}
        <text x={padL} y={H - 3} fontSize={8} fill="var(--text-3)">{hhmm(t0)}</text>
        <text x={W} y={H - 3} fontSize={8} textAnchor="end" fill="var(--text-3)">{hhmm(tEnd)}</text>
      </svg>
      {hover != null && (
        <div style={{ position: "absolute", top: 0, right: 0, fontSize: 9, color: "var(--text-1)", background: "var(--surface)", border: "1px solid var(--border)", padding: "1px 5px" }}>
          {hhmm(t0 + hover * binMin * 60_000)}{binMin > 1 ? `（每 ${binMin} 分钟）` : ""} · {fmtN(series[hover])} 次
        </div>
      )}
    </div>
  );
}

function useViewportBounds(): Bounds | null {
  const [b, setB] = useState<Bounds | null>(null);
  useEffect(() => {
    const map = (window as unknown as { __ggipMap?: maplibregl.Map | null }).__ggipMap;
    if (!map) return;
    const read = () => {
      try {
        const bb = map.getBounds();
        setB({ west: bb.getWest(), south: bb.getSouth(), east: bb.getEast(), north: bb.getNorth() });
      } catch { /* */ }
    };
    read();
    map.on("moveend", read);
    return () => { map.off("moveend", read); };
  }, []);
  return b;
}

export default function LightningSection() {
  const windowMin = useLightningStore((s) => s.windowMin);
  const setWindow = useLightningStore((s) => s.setWindow);
  const stats = useLightningStore((s) => s.stats);
  const statsError = useLightningStore((s) => s.statsError);
  const strikes = useLightningStore((s) => s.strikes);
  const status = useLightningStore((s) => s.status);
  const layerOn = useMapStore((s) => s.activeLayerIds.has("weather-lightning"));
  const toggleLayer = useMapStore((s) => s.toggleLayer);
  const flyTo = useMapStore((s) => s.flyTo);
  const bounds = useViewportBounds();

  useEffect(() => acquireLightning({ stats: true }), []);

  const inView = useMemo(
    () => (bounds ? countInBounds(strikes, bounds, Date.now() - 10 * 60_000) : null),
    [bounds, strikes],
  );

  const goCell = (lat: number, lon: number) => {
    if (!layerOn) toggleLayer("weather-lightning");
    flyTo(lat, lon, 7);
  };

  const since = status?.listening_since ?? null;
  const spanMin = since ? Math.floor((Date.now() - since) / 60_000) : null;
  const partial = spanMin != null && spanMin < windowMin;
  const maxRegion = Math.max(1, ...(stats?.regions.map((r) => r.count) ?? [1]));
  const maxCell = Math.max(1, ...(stats?.hot_cells.map((c) => c.count) ?? [1]));

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <div className="section-label" style={{ margin: 0 }}>全球实时闪电</div>
        <button type="button" style={chip(layerOn)} aria-pressed={layerOn} onClick={() => toggleLayer("weather-lightning")}>
          {layerOn ? "地图图层：已开" : "在地图上显示"}
        </button>
      </div>

      <div style={{ display: "flex", gap: 4, marginBottom: 8 }} role="group" aria-label="统计窗口">
        {WINDOWS.map((w) => (
          <button key={w} type="button" style={chip(windowMin === w)} aria-pressed={windowMin === w} onClick={() => setWindow(w)}>
            {w >= 60 ? `${w / 60} 小时` : `${w} 分钟`}
          </button>
        ))}
      </div>

      {statsError && !stats && <StatusLine kind="error">{statsError}</StatusLine>}
      {!stats && !statsError && <StatusLine kind="loading">正在连接 Blitzortung 并接收闪电…（首次连接后几秒内出数）</StatusLine>}

      {stats && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", border: "1px solid var(--border-2)", borderRight: 0 }}>
            <Kpi value={fmtN(stats.total)} label={`${windowMin >= 60 ? windowMin / 60 + " 小时" : windowMin + " 分钟"}内总数`} />
            <Kpi value={fmtN(stats.last_1min)} label="近 1 分钟" />
            <Kpi value={String(stats.last_5min_per_min)} label="近 5 分钟 次/分" />
            <Kpi value={fmtN(stats.active_cells)} label="活跃雷暴格(1°)" />
          </div>

          {!status?.connected && (
            <div style={{ fontSize: 10, color: "var(--amber)", marginTop: 6 }}>
              {status?.error ? `与 Blitzortung 的连接中断（${status.error}），正在重连；下列为已接收数据。` : "后端正在建立 Blitzortung 连接…"}
            </div>
          )}
          {partial && (
            <div style={{ fontSize: 10, color: "var(--amber)", marginTop: 6 }}>
              后端从约 {spanMin} 分钟前才开始接收，所选 {windowMin} 分钟窗口的统计不完整（没有历史库可回溯）。
            </div>
          )}

          <div className="section-label" style={{ marginTop: 12 }}>分时频次（均值 {stats.avg_per_min} 次/分）</div>
          <RateChart series={stats.series} binMin={stats.bin_minutes} tEnd={stats.t_end_ms} />
          {stats.peak > 0 && stats.peak_bin_start_ms && (
            <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 2 }}>
              峰值 {fmtN(stats.peak)} 次/{stats.bin_minutes} 分钟，出现在 {hhmm(stats.peak_bin_start_ms)} 起
            </div>
          )}

          {inView != null && (
            <div style={{ marginTop: 12, padding: "6px 8px", border: "1px solid var(--border-2)", fontSize: 11, color: "var(--text-2)" }}>
              当前地图视野内近 10 分钟：<b style={{ color: "var(--text-1)", fontFamily: "var(--font-mono)" }}>{fmtN(inView)}</b> 次
              <span style={{ color: "var(--text-3)", fontSize: 9 }}>（按本页已加载点位统计，移动地图后更新）</span>
            </div>
          )}

          <div className="section-label" style={{ marginTop: 12 }}>热点区域（1° 格，点击飞过去）</div>
          {stats.hot_cells.length === 0 && <div style={{ fontSize: 10, color: "var(--text-3)" }}>窗口内暂无闪电</div>}
          {stats.hot_cells.map((c) => (
            <div key={`${c.lat},${c.lon}`} role="button" tabIndex={0} onClick={() => goCell(c.lat, c.lon)}
              onKeyDown={(e) => { if (e.key === "Enter") goCell(c.lat, c.lon); }}
              style={{ display: "flex", alignItems: "center", gap: 6, padding: "3px 0", cursor: "pointer", fontSize: 10 }}>
              <span style={{ width: 92, color: "var(--text-2)", fontFamily: "var(--font-mono)", fontSize: 9, flexShrink: 0, whiteSpace: "nowrap" }}>
                {Math.abs(c.lat).toFixed(1)}°{c.lat >= 0 ? "N" : "S"} {Math.abs(c.lon).toFixed(1)}°{c.lon >= 0 ? "E" : "W"}
              </span>
              <div style={{ flex: 1, height: 7, background: "var(--bg-2)", border: "1px solid var(--border-2)", minWidth: 20 }}>
                <div style={{ width: `${(c.count / maxCell) * 100}%`, height: "100%", background: c.recent >= 5 ? "#ff4d1f" : "#7b8794" }} />
              </div>
              <span style={{ width: 40, textAlign: "right", color: "var(--text-1)", fontFamily: "var(--font-mono)" }}>{fmtN(c.count)}</span>
              <span title="近 10 分钟仍有闪电 = 仍活跃" style={{ width: 34, textAlign: "right", color: c.recent ? "#ff9100" : "var(--text-3)" }}>
                {c.recent ? `+${c.recent}` : "已息"}
              </span>
            </div>
          ))}

          <div className="section-label" style={{ marginTop: 12 }}>分区占比（粗略矩形分区，非国界）</div>
          {stats.regions.map((r) => (
            <div key={r.name} style={{ display: "flex", alignItems: "center", gap: 6, padding: "2px 0", fontSize: 10 }}>
              <span style={{ width: 66, color: "var(--text-2)" }}>{r.name}</span>
              <div style={{ flex: 1, height: 7, background: "var(--bg-2)", border: "1px solid var(--border-2)" }}>
                <div style={{ width: `${(r.count / maxRegion) * 100}%`, height: "100%", background: "#ff9100" }} />
              </div>
              <span style={{ width: 76, textAlign: "right", color: "var(--text-1)", fontFamily: "var(--font-mono)" }}>
                {fmtN(r.count)} · {Math.round((r.count / Math.max(1, stats.total)) * 100)}%
              </span>
            </div>
          ))}

          <div className="section-label" style={{ marginTop: 12 }}>颜色（距今）</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 10px" }}>
            {AGE_LABELS.map((l, i) => (
              <span key={l} style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 9, color: "var(--text-2)" }}>
                <span style={{ width: 8, height: 8, borderRadius: "50%", background: AGE_COLORS[i] }} />{l}
              </span>
            ))}
          </div>

          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 12, lineHeight: 1.7 }}>
            定位质量：{qualityLabel(stats.median_stations, stats.median_mds_ns)}。<br />
            数据：{stats.attribution}。志愿者探测网覆盖不均（欧洲、北美、澳洲稠密；海洋、非洲、南亚偏稀），
            <b>计数是相对活跃度，不是绝对闪电数</b>；不区分云间闪与云地闪；统计只覆盖后端开始接收之后。
          </div>
        </>
      )}
    </div>
  );
}
