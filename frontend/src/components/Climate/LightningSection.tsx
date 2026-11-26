/**
 * 「气候 → 雷电」子页：Blitzortung 实时闪电的统计分析。
 * 与地图图层（weather-lightning）共用 lightningStore；本页打开即开始拉统计，不依赖图层开关，
 * 但热点格点击会顺带打开图层并飞过去。
 *
 * 口径提示（必须写在页面上，避免被读成绝对计数）：志愿者探测网覆盖不均；数据只从后端开始接收起累计。
 * 界面文案走 lightningSectionUi 三语目录；数字与单位（次、分钟、小时、%、km）走 Intl。
 */

import { useEffect, useMemo, useState } from "react";
import type maplibregl from "maplibre-gl";
import { acquireLightning, useLightningStore } from "../../store/lightningStore";
import { useMapStore } from "../../store/mapStore";
import {
  AGE_COLORS, WINDOWS, countInBounds, type Bounds,
} from "../../utils/lightning";
import { useCatalog } from "../../i18n/catalog";
import { useLanguage, formatDecimal, formatNumber, localeTag, type Language } from "../../i18n";
import { LIGHTNING_SECTION_UI } from "../../i18n/catalogs/lightningSectionUi";
import { StatusLine } from "./charts/common";

type Tx = (id: string, values?: Record<string, string | number>) => string;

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

/** 年龄分档图例的目录键，顺序与 AGE_COLORS 一致（模块顶层只放键名，不做翻译调用）。 */
const AGE_KEYS = ["age1", "age2", "age3", "age4", "age5", "age6"] as const;

const hhmm = (ms: number, lang: Language) =>
  new Date(ms).toLocaleTimeString(localeTag(lang), { hour12: false, hour: "2-digit", minute: "2-digit" });

/** 分箱柱状图（SVG，随容器宽度缩放）。最后一根是进行中的分钟，用虚线框标出。 */
export function RateChart({ series, binMin, tEnd, tx, lang }: {
  series: number[]; binMin: number; tEnd: number; tx: Tx; lang: Language;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 300, H = 84, padL = 26, padB = 14;
  const max = Math.max(1, ...series);
  const bw = (W - padL) / Math.max(1, series.length);
  const t0 = tEnd - series.length * binMin * 60_000;
  return (
    <div style={{ position: "relative" }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={tx("chartAria")} style={{ display: "block" }}>
        <line x1={padL} x2={W} y1={H - padB} y2={H - padB} stroke="var(--border-2)" />
        <text x={padL - 3} y={9} textAnchor="end" fontSize={8} fill="var(--text-3)">{formatNumber(max, lang)}</text>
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
        <text x={padL} y={H - 3} fontSize={8} fill="var(--text-3)">{hhmm(t0, lang)}</text>
        <text x={W} y={H - 3} fontSize={8} textAnchor="end" fill="var(--text-3)">{hhmm(tEnd, lang)}</text>
      </svg>
      {hover != null && (
        <div style={{ position: "absolute", top: 0, right: 0, fontSize: 9, color: "var(--text-1)", background: "var(--surface)", border: "1px solid var(--border)", padding: "1px 5px" }}>
          {tx("chartHover", {
            time: hhmm(t0 + hover * binMin * 60_000, lang),
            per: binMin > 1 ? tx("chartPerBin", { bin: formatNumber(binMin, lang) }) : "",
            n: formatNumber(series[hover], lang),
          })}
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
  const lang = useLanguage();
  const tx = useCatalog(LIGHTNING_SECTION_UI, "lightningSection");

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

  /** 窗口标签（「10 分钟」/「2 小时」），随语言切换单位。 */
  const windowLabel = (min: number) => (min >= 60
    ? tx("windowHours", { n: formatNumber(min / 60, lang) })
    : tx("windowMinutes", { n: formatNumber(min, lang) }));

  const mdsKm = stats?.median_mds_ns != null ? (stats.median_mds_ns * 0.3) / 1000 : null;
  const qualityText = stats?.median_stations == null
    ? tx("qualityNone")
    : tx("qualityStations", { n: formatNumber(stats.median_stations, lang) })
      + (mdsKm != null ? tx("qualityKm", { km: formatDecimal(mdsKm, lang, 1) }) : "");

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <div className="section-label" style={{ margin: 0 }}>{tx("title")}</div>
        <button type="button" style={chip(layerOn)} aria-pressed={layerOn} onClick={() => toggleLayer("weather-lightning")}>
          {layerOn ? tx("layerOn") : tx("layerOff")}
        </button>
      </div>

      <div style={{ display: "flex", gap: 4, marginBottom: 8 }} role="group" aria-label={tx("windowGroupAria")}>
        {WINDOWS.map((w) => (
          <button key={w} type="button" style={chip(windowMin === w)} aria-pressed={windowMin === w} onClick={() => setWindow(w)}>
            {windowLabel(w)}
          </button>
        ))}
      </div>

      {statsError && !stats && <StatusLine kind="error">{statsError}</StatusLine>}
      {!stats && !statsError && <StatusLine kind="loading">{tx("loading")}</StatusLine>}

      {stats && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", border: "1px solid var(--border-2)", borderRight: 0 }}>
            <Kpi value={formatNumber(stats.total, lang)} label={tx("kpiTotal", { window: windowLabel(windowMin) })} />
            <Kpi value={formatNumber(stats.last_1min, lang)} label={tx("kpiLast1Min")} />
            <Kpi value={formatNumber(stats.last_5min_per_min, lang)} label={tx("kpiLast5MinPerMin")} />
            <Kpi value={formatNumber(stats.active_cells, lang)} label={tx("kpiActiveCells")} />
          </div>

          {!status?.connected && (
            <div style={{ fontSize: 10, color: "var(--amber)", marginTop: 6 }}>
              {status?.error ? tx("connLost", { error: status.error }) : tx("connPending")}
            </div>
          )}
          {partial && (
            <div style={{ fontSize: 10, color: "var(--amber)", marginTop: 6 }}>
              {tx("partialWindow", { min: formatNumber(spanMin ?? 0, lang), window: formatNumber(windowMin, lang) })}
            </div>
          )}

          <div className="section-label" style={{ marginTop: 12 }}>{tx("rateSection", { avg: formatDecimal(stats.avg_per_min, lang, 1) })}</div>
          <RateChart series={stats.series} binMin={stats.bin_minutes} tEnd={stats.t_end_ms} tx={tx} lang={lang} />
          {stats.peak > 0 && stats.peak_bin_start_ms && (
            <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 2 }}>
              {tx("peakNote", {
                n: formatNumber(stats.peak, lang),
                bin: formatNumber(stats.bin_minutes, lang),
                time: hhmm(stats.peak_bin_start_ms, lang),
              })}
            </div>
          )}

          {inView != null && (
            <div style={{ marginTop: 12, padding: "6px 8px", border: "1px solid var(--border-2)", fontSize: 11, color: "var(--text-2)" }}>
              {tx("inViewLabel")}<b style={{ color: "var(--text-1)", fontFamily: "var(--font-mono)" }}>{tx("inViewUnit", { n: formatNumber(inView, lang) })}</b>
              <span style={{ color: "var(--text-3)", fontSize: 9 }}>{tx("inViewNote")}</span>
            </div>
          )}

          <div className="section-label" style={{ marginTop: 12 }}>{tx("hotCellsSection")}</div>
          {stats.hot_cells.length === 0 && <div style={{ fontSize: 10, color: "var(--text-3)" }}>{tx("noStrikes")}</div>}
          {stats.hot_cells.map((c) => (
            <div key={`${c.lat},${c.lon}`} role="button" tabIndex={0} onClick={() => goCell(c.lat, c.lon)}
              onKeyDown={(e) => { if (e.key === "Enter") goCell(c.lat, c.lon); }}
              style={{ display: "flex", alignItems: "center", gap: 6, padding: "3px 0", cursor: "pointer", fontSize: 10 }}>
              <span style={{ width: 92, color: "var(--text-2)", fontFamily: "var(--font-mono)", fontSize: 9, flexShrink: 0, whiteSpace: "nowrap" }}>
                {formatDecimal(Math.abs(c.lat), lang, 1)}°{c.lat >= 0 ? "N" : "S"} {formatDecimal(Math.abs(c.lon), lang, 1)}°{c.lon >= 0 ? "E" : "W"}
              </span>
              <div style={{ flex: 1, height: 7, background: "var(--bg-2)", border: "1px solid var(--border-2)", minWidth: 20 }}>
                <div style={{ width: `${(c.count / maxCell) * 100}%`, height: "100%", background: c.recent >= 5 ? "#ff4d1f" : "#7b8794" }} />
              </div>
              <span style={{ width: 40, textAlign: "right", color: "var(--text-1)", fontFamily: "var(--font-mono)" }}>{formatNumber(c.count, lang)}</span>
              <span title={tx("recentTitle")} style={{ width: 34, textAlign: "right", color: c.recent ? "#ff9100" : "var(--text-3)" }}>
                {c.recent ? `+${formatNumber(c.recent, lang)}` : tx("recentGone")}
              </span>
            </div>
          ))}

          <div className="section-label" style={{ marginTop: 12 }}>{tx("regionsSection")}</div>
          {stats.regions.map((r) => (
            <div key={r.name} style={{ display: "flex", alignItems: "center", gap: 6, padding: "2px 0", fontSize: 10 }}>
              <span style={{ width: 66, color: "var(--text-2)" }}>{r.name}</span>
              <div style={{ flex: 1, height: 7, background: "var(--bg-2)", border: "1px solid var(--border-2)" }}>
                <div style={{ width: `${(r.count / maxRegion) * 100}%`, height: "100%", background: "#ff9100" }} />
              </div>
              <span style={{ width: 76, textAlign: "right", color: "var(--text-1)", fontFamily: "var(--font-mono)" }}>
                {formatNumber(r.count, lang)} · {formatNumber(Math.round((r.count / Math.max(1, stats.total)) * 100), lang)}%
              </span>
            </div>
          ))}

          <div className="section-label" style={{ marginTop: 12 }}>{tx("ageSection")}</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 10px" }}>
            {AGE_KEYS.map((k, i) => (
              <span key={k} style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 9, color: "var(--text-2)" }}>
                <span style={{ width: 8, height: 8, borderRadius: "50%", background: AGE_COLORS[i] }} />{tx(k)}
              </span>
            ))}
          </div>

          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 12, lineHeight: 1.7 }}>
            {tx("qualityLine", { text: qualityText })}<br />
            {tx("dataSource", { attr: stats.attribution })}
            {tx("coverageNote")}
            <b>{tx("countCaveat")}</b>{tx("caveatRest")}
          </div>
        </>
      )}
    </div>
  );
}
