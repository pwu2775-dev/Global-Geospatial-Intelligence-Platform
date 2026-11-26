/** 历史台风检索 + 单风暴详情(强度曲线)。数据：NOAA IBTrACS v04r01(1980 至今)，最佳路径为事后分析数据，非实时预报。
 *  风速统一以节(kt)为主，1 kt = 1.852 km/h；地图弹窗与详情同时给出 km/h。
 *  界面文案走 historicalTyphoonUi 三语目录；海盆/等级等已知枚举按 id 查译名，
 *  查不到的原样显示（保留为数据）；台风名保留原命名。 */

import { useEffect, useMemo, type CSSProperties } from "react";
import { useTyphoonHistoryStore } from "../../store/typhoonHistoryStore";
import { ktToKmh, stormStats, summarizeResults, timeLabel } from "../../utils/globalClimate/typhoonTrack";
import type { StormPoint, StormSummary } from "../../utils/globalClimate/types";
import { useCatalog } from "../../i18n/catalog";
import { useI18n } from "../../i18n/createI18n";
import { HISTORICAL_TYPHOON_UI } from "../../i18n/catalogs/historicalTyphoonUi";
import { DETAIL_PANEL_UI, CYC_BASIN_ID } from "../../i18n/catalogs/detailPanelUi";

interface Props { onGoLocalData: () => void }

const input: CSSProperties = {
  background: "var(--bg-2, #10161f)", color: "var(--text-1)", border: "1px solid var(--border-2)",
  padding: "4px 6px", fontSize: 11, minWidth: 0, boxSizing: "border-box",
};
const btn: CSSProperties = {
  padding: "4px 9px", fontSize: 10.5, cursor: "pointer", background: "transparent",
  color: "var(--text-2)", border: "1px solid var(--border-2)",
};
const label: CSSProperties = { fontSize: 10, color: "var(--text-3)", display: "flex", flexDirection: "column", gap: 2, minWidth: 0 };

function fmtHours(h: number | null, tx: (id: string, values?: Record<string, string | number>) => string): string {
  if (h == null) return "—";
  return h >= 48 ? tx("fmtDays", { d: (h / 24).toFixed(1) }) : tx("fmtHoursUnit", { h: Math.round(h) });
}

// ── 强度曲线(单指标、单 Y 轴；每个路径点一个透明命中区，悬停联动地图) ─────────────
const W = 340, H = 92, M = { l: 38, r: 8, t: 8, b: 16 };

function IntensityChart({ title, unit, points, pick, color, peakIdx, hoverIdx, onHover, ariaLabel, invert = false, tx, locale }: {
  title: string; unit: string; points: StormPoint[]; pick: (p: StormPoint) => number | null; color: string;
  peakIdx: number; hoverIdx: number | null; onHover: (i: number | null) => void; ariaLabel: string; invert?: boolean;
  tx: (id: string, values?: Record<string, string | number>) => string; locale: string;
}) {
  const vals = points.map(pick);
  const nums = vals.filter((v): v is number => v != null);
  if (!nums.length) {
    return <div style={{ fontSize: 10.5, color: "var(--text-3)", margin: "6px 0" }}>{tx("noSeriesForStorm", { title })}</div>;
  }
  let lo = Math.min(...nums), hi = Math.max(...nums);
  if (lo === hi) { lo -= 1; hi += 1; }
  const n = points.length;
  const x = (i: number) => M.l + (n <= 1 ? 0 : (i / (n - 1)) * (W - M.l - M.r));
  // 气压越低越强：invert 时低值在上，与风速曲线的「越高越强」视觉一致
  const y = (v: number) => {
    const f = (v - lo) / (hi - lo);
    return M.t + (invert ? f : 1 - f) * (H - M.t - M.b);
  };
  let d = "";
  let pen = false;
  vals.forEach((v, i) => {
    if (v == null) { pen = false; return; }
    d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    pen = true;
  });
  const step = n <= 1 ? W : (W - M.l - M.r) / (n - 1);
  const hv = hoverIdx != null && hoverIdx >= 0 && hoverIdx < n ? hoverIdx : null;
  const hval = hv != null ? vals[hv] : null;
  return (
    <div style={{ margin: "6px 0" }}>
      <div style={{ fontSize: 10.5, color: "var(--text-2)" }}>{title}（{unit}）</div>
      <svg role="img" aria-label={ariaLabel} viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", maxWidth: "100%", display: "block" }}
        onMouseLeave={() => onHover(null)}>
        <line x1={M.l} x2={W - M.r} y1={M.t} y2={M.t} stroke="var(--border-2)" strokeWidth={0.5} />
        <line x1={M.l} x2={W - M.r} y1={H - M.b} y2={H - M.b} stroke="var(--border-2)" strokeWidth={0.5} />
        <text x={M.l - 4} y={M.t + 3} textAnchor="end" fontSize={9} fill="var(--text-3)">{invert ? lo : hi}</text>
        <text x={M.l - 4} y={H - M.b} textAnchor="end" fontSize={9} fill="var(--text-3)">{invert ? hi : lo}</text>
        <text x={M.l} y={H - 3} fontSize={9} fill="var(--text-3)">{timeLabel(points[0].t)}</text>
        <text x={W - M.r} y={H - 3} textAnchor="end" fontSize={9} fill="var(--text-3)">{timeLabel(points[n - 1].t)}</text>
        <path d={d} fill="none" stroke={color} strokeWidth={1.6} />
        {peakIdx >= 0 && pick(points[peakIdx]) != null && (
          <g data-testid="peak-mark">
            <circle cx={x(peakIdx)} cy={y(pick(points[peakIdx]) as number)} r={3.5} fill="none" stroke="#ffd060" strokeWidth={1.5} />
            <text x={x(peakIdx)} y={y(pick(points[peakIdx]) as number) - 6} textAnchor="middle" fontSize={9} fill="#ffd060">{tx("peakLabel")}</text>
          </g>
        )}
        {hv != null && hval != null && (
          <g pointerEvents="none">
            <line x1={x(hv)} x2={x(hv)} y1={M.t} y2={H - M.b} stroke="var(--text-3)" strokeWidth={0.7} strokeDasharray="2 2" />
            <circle cx={x(hv)} cy={y(hval)} r={3} fill={color} stroke="#fff" strokeWidth={1} />
          </g>
        )}
        {points.map((_, i) => (
          <rect key={i} data-testid="hit" aria-label={tx("hitPointAria", { title, i: i + 1 })} x={x(i) - step / 2} y={0} width={Math.max(step, 2)} height={H}
            fill="transparent" onMouseEnter={() => onHover(i)} />
        ))}
      </svg>
      <div style={{ fontSize: 10, color: "var(--text-2)", minHeight: 14 }} data-testid="readout">
        {hv != null ? `${timeLabel(points[hv].t)} UTC　${title} ${hval == null ? "—" : `${hval.toLocaleString(locale)} ${unit}`}` : tx("readoutHover")}
      </div>
    </div>
  );
}

function YearBars({ byYear, tx, locale }: { byYear: { year: number; count: number }[]; tx: (id: string, values?: Record<string, string | number>) => string; locale: string }) {
  if (!byYear.length) return null;
  const max = Math.max(...byYear.map((b) => b.count));
  const w = 340, h = 40;
  const bw = w / byYear.length;
  return (
    <svg role="img" aria-label={tx("yearBarsAria")} viewBox={`0 0 ${w} ${h + 12}`} style={{ width: "100%", display: "block" }}>
      {byYear.map((b, i) => (
        <g key={b.year}>
          <title>{tx("yearBarTitle", { year: b.year, n: b.count.toLocaleString(locale) })}</title>
          <rect x={i * bw + 0.5} y={h - (b.count / max) * h} width={Math.max(bw - 1, 1)} height={(b.count / max) * h} fill="var(--accent, #3b82f6)" />
        </g>
      ))}
      <text x={0} y={h + 10} fontSize={9} fill="var(--text-3)">{byYear[0].year}</text>
      <text x={w} y={h + 10} textAnchor="end" fontSize={9} fill="var(--text-3)">{byYear[byYear.length - 1].year}</text>
    </svg>
  );
}

function Row({ s, active, onClick, tx }: { s: StormSummary; active: boolean; onClick: () => void; tx: (id: string, values?: Record<string, string | number>) => string }) {
  return (
    <button type="button" aria-label={tx("selectStormAria", { name: s.name ?? tx("unnamed"), season: s.season })} aria-pressed={active} onClick={onClick}
      style={{
        display: "flex", alignItems: "center", gap: 6, width: "100%", textAlign: "left", cursor: "pointer", padding: "5px 6px",
        background: active ? "var(--accent-dim)" : "transparent", color: "var(--text-1)",
        border: "none", borderBottom: "1px solid var(--border-2)", boxSizing: "border-box", fontSize: 10.5,
      }}>
      <span title={s.catname} style={{ width: 10, height: 10, borderRadius: "50%", background: s.color, flexShrink: 0 }} />
      <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        <strong>{s.name ?? tx("unnamed")}</strong> <span style={{ color: "var(--text-3)" }}>{s.season} · {s.basin}{s.landfall ? tx("landfallBadge") : ""}</span>
      </span>
      <span style={{ flexShrink: 0, color: "var(--text-2)", fontVariantNumeric: "tabular-nums", textAlign: "right" }}>
        {s.max_wind_kt ?? "—"} kt<br /><span style={{ color: "var(--text-3)" }}>{s.min_pres_mb ?? "—"} hPa</span>
      </span>
    </button>
  );
}

export default function HistoricalTyphoonSection({ onGoLocalData }: Props) {
  const st = useTyphoonHistoryStore();
  const tx = useCatalog(HISTORICAL_TYPHOON_UI, "historicalTyphoon");
  const txEnum = useCatalog(DETAIL_PANEL_UI, "detailPanel");
  const { language } = useI18n();
  const { status, seasons, query, results, total, loading, loadingMore, error, missing, selected, detailLoading, detailError, hoverIndex } = st;

  useEffect(() => {
    const s = useTyphoonHistoryStore.getState();
    void s.loadStatus().then(() => {
      const cur = useTyphoonHistoryStore.getState();
      if (cur.missing) return;
      void cur.loadSeasons();
      if (!cur.results.length) void cur.search();
    });
  }, []);

  const summary = useMemo(() => summarizeResults(results), [results]);
  const stats = useMemo(() => (selected ? stormStats(selected.points) : null), [selected]);
  /** 已知海盆 code → 译名；查不到原样显示（数据）。 */
  const basinText = (code: string) => {
    const key = CYC_BASIN_ID[code];
    return key ? txEnum(key) : code;
  };
  const MIN_WIND_OPTIONS: [string, number | undefined][] = [
    [tx("windAny"), undefined], [tx("wind34"), 34], [tx("wind64"), 64], [tx("wind96"), 96], [tx("wind130"), 130],
  ];

  if (missing) {
    return (
      <div data-testid="typhoon-missing" style={{ border: "1px solid var(--border-2)", padding: 10, fontSize: 11, color: "var(--text-2)" }}>
        <div style={{ fontWeight: 700, color: "var(--text-1)", marginBottom: 4 }}>{tx("missingTitle")}</div>
        <div style={{ marginBottom: 8, color: "var(--text-3)" }}>{tx("missingDesc")}</div>
        <button type="button" aria-label={tx("goLocalDataAria")} style={{ ...btn, color: "var(--accent-hi)", background: "var(--accent-dim)" }} onClick={onGoLocalData}>
          {tx("goLocalData")}
        </button>
      </div>
    );
  }

  const set = (patch: Parameters<typeof st.setQuery>[0], debounce = true) => {
    st.setQuery(patch);
    if (debounce) st.searchDebounced(); else void st.search();
  };
  const num = (v: string): number | undefined => (v === "" || !Number.isFinite(Number(v)) ? undefined : Number(v));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, maxWidth: "100%", boxSizing: "border-box", fontSize: 11 }}>
      <div style={{ fontSize: 10, color: "var(--text-3)" }}>
        {tx("sourceNote")}
        {status && status.available ? tx("stormsInDb", { n: status.storms.toLocaleString(language) }) : ""}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
        <label style={{ ...label, gridColumn: "1 / -1" }}>{tx("qLabel")}
          <input aria-label={tx("qAria")} style={input} value={query.q ?? ""} placeholder={tx("qPlaceholder")}
            onChange={(e) => set({ q: e.target.value })} />
        </label>
        <label style={label}>{tx("yearFromLabel")}
          <input aria-label={tx("yearFromAria")} type="number" style={input} value={query.year_from ?? ""} min={1980}
            onChange={(e) => set({ year_from: num(e.target.value) })} />
        </label>
        <label style={label}>{tx("yearToLabel")}
          <input aria-label={tx("yearToAria")} type="number" style={input} value={query.year_to ?? ""}
            onChange={(e) => set({ year_to: num(e.target.value) })} />
        </label>
        <label style={label}>{tx("basinLabel")}
          <select aria-label={tx("basinAria")} style={input} value={query.basin ?? ""} onChange={(e) => set({ basin: e.target.value || undefined }, false)}>
            <option value="">{tx("basinAll")}</option>
            {(seasons?.basins ?? []).map((b) => <option key={b.code} value={b.code}>{basinText(b.code)}（{b.count.toLocaleString(language)}）</option>)}
          </select>
        </label>
        <label style={label}>{tx("minWindLabel")}
          <select aria-label={tx("minWindAria")} style={input} value={query.min_wind_kt ?? ""}
            onChange={(e) => set({ min_wind_kt: num(e.target.value) }, false)}>
            {MIN_WIND_OPTIONS.map(([t, v]) => <option key={t} value={v ?? ""}>{t}</option>)}
          </select>
        </label>
        <label style={{ ...label, gridColumn: "1 / -1" }}>{tx("sortLabel")}
          <select aria-label={tx("sortAria")} style={input} value={query.sort ?? "intensity"}
            onChange={(e) => set({ sort: e.target.value as "intensity" | "recent" | "name" }, false)}>
            <option value="intensity">{tx("sortIntensity")}</option>
            <option value="recent">{tx("sortRecent")}</option>
            <option value="name">{tx("sortName")}</option>
          </select>
        </label>
      </div>

      {error && <div role="alert" style={{ color: "var(--critical)", fontSize: 10.5 }}>{tx("searchError", { detail: error })}</div>}

      {results.length > 0 && (
        <div data-testid="typhoon-summary" style={{ border: "1px solid var(--border-2)", padding: 6 }}>
          <div style={{ fontSize: 10.5, color: "var(--text-2)" }}>
            {tx("summaryTotal", { total: total.toLocaleString(language), loaded: results.length < total ? tx("summaryLoaded", { n: results.length.toLocaleString(language) }) : "" })}
            {tx("summaryAvgWind", { kt: summary.avgMaxWindKt ?? "—" })}
            {summary.avgMaxWindKt != null ? tx("kmhSuffix", { kmh: String(ktToKmh(summary.avgMaxWindKt)) }) : ""}
          </div>
          <YearBars byYear={summary.byYear} tx={tx} locale={language} />
        </div>
      )}

      <div role="list" aria-label={tx("resultsAria")} style={{ border: "1px solid var(--border-2)", maxHeight: 260, overflowY: "auto" }}>
        {loading && <div style={{ padding: 8, color: "var(--text-3)" }}>{tx("searching")}</div>}
        {!loading && !error && results.length === 0 && <div style={{ padding: 8, color: "var(--text-3)" }}>{tx("noResults")}</div>}
        {results.map((s) => (
          <Row key={s.sid} s={s} active={selected?.sid === s.sid} onClick={() => void st.selectStorm(s.sid)} tx={tx} />
        ))}
      </div>
      {results.length < total && (
        <button type="button" aria-label={tx("loadMoreAria")} style={btn} disabled={loadingMore} onClick={() => void st.loadMore()}>
          {loadingMore ? tx("loadingMore") : tx("loadMore", { n: results.length.toLocaleString(language), total: total.toLocaleString(language) })}
        </button>
      )}

      {detailLoading && <div style={{ color: "var(--text-3)" }}>{tx("detailLoading")}</div>}
      {detailError && <div role="alert" style={{ color: "var(--critical)", fontSize: 10.5 }}>{tx("detailError", { detail: detailError })}</div>}

      {selected && stats && (
        <div data-testid="typhoon-detail" style={{ border: "1px solid var(--accent)", padding: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 6, alignItems: "center" }}>
            <strong style={{ fontSize: 12, color: "var(--text-1)" }}>{selected.name ?? tx("unnamed")} · {selected.season}</strong>
            <button type="button" aria-label={tx("clearShowAria")} style={btn} onClick={() => st.clearSelection()}>{tx("clearShow")}</button>
          </div>
          <div style={{ fontSize: 10, color: "var(--text-2)", lineHeight: 1.6, marginTop: 4 }}>
            {tx("detailBasin", { sid: selected.sid, basin: basinText(selected.basin) })}{selected.subbasin ? `/${selected.subbasin}` : ""}<br />
            {tx("detailSpan", { start: timeLabel(selected.start_time), end: timeLabel(selected.end_time), dur: fmtHours(stats.durationHours, tx) })}<br />
            {tx("detailPeak", { kt: stats.peakWindKt ?? "—", kmh: stats.peakWindKt != null ? tx("kmhSuffix", { kmh: String(ktToKmh(stats.peakWindKt)) }) : "", pres: stats.minPresMb ?? "—", cat: selected.catname })}<br />
            {tx("detailPeakTime", { t: stats.peakTime ? `${timeLabel(stats.peakTime)} UTC` : "—", landfall: selected.landfall ? tx("landfallYes") : tx("landfallNo") })}
          </div>
          <IntensityChart title={tx("chartWindTitle")} unit="kt" points={selected.points} pick={(p) => p.wind_kt} color="#38bdf8"
            peakIdx={stats.peakIdx} hoverIdx={hoverIndex} onHover={st.setHoverIndex} ariaLabel={tx("chartWindAria")} tx={tx} locale={language} />
          <IntensityChart title={tx("chartPresTitle")} unit="hPa" points={selected.points} pick={(p) => p.pres_mb} color="#f59e0b" invert
            peakIdx={stats.peakIdx} hoverIdx={hoverIndex} onHover={st.setHoverIndex} ariaLabel={tx("chartPresAria")} tx={tx} locale={language} />
          <div style={{ fontSize: 9.5, color: "var(--text-3)" }}>{tx("presInvertNote")}</div>
        </div>
      )}
    </div>
  );
}
