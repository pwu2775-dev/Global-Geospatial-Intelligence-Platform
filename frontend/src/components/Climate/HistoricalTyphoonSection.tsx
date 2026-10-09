/** 历史台风检索 + 单风暴详情(强度曲线)。数据：NOAA IBTrACS v04r01(1980 至今)，最佳路径为事后分析数据，非实时预报。
 *  风速统一以节(kt)为主，1 kt = 1.852 km/h；地图弹窗与详情同时给出 km/h。 */

import { useEffect, useMemo, type CSSProperties } from "react";
import { useTyphoonHistoryStore } from "../../store/typhoonHistoryStore";
import { ktToKmh, stormStats, summarizeResults, timeLabel } from "../../utils/globalClimate/typhoonTrack";
import type { StormPoint, StormSummary } from "../../utils/globalClimate/types";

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

const MIN_WIND_OPTIONS: [string, number | undefined][] = [
  ["不限", undefined], ["≥34 kt(热带风暴)", 34], ["≥64 kt(台风/飓风)", 64], ["≥96 kt(强台风/大型飓风)", 96], ["≥130 kt(超强)", 130],
];

function fmtHours(h: number | null): string {
  if (h == null) return "—";
  return h >= 48 ? `${(h / 24).toFixed(1)} 天` : `${Math.round(h)} 小时`;
}

// ── 强度曲线(单指标、单 Y 轴；每个路径点一个透明命中区，悬停联动地图) ─────────────
const W = 340, H = 92, M = { l: 38, r: 8, t: 8, b: 16 };

function IntensityChart({ title, unit, points, pick, color, peakIdx, hoverIdx, onHover, ariaLabel, invert = false }: {
  title: string; unit: string; points: StormPoint[]; pick: (p: StormPoint) => number | null; color: string;
  peakIdx: number; hoverIdx: number | null; onHover: (i: number | null) => void; ariaLabel: string; invert?: boolean;
}) {
  const vals = points.map(pick);
  const nums = vals.filter((v): v is number => v != null);
  if (!nums.length) {
    return <div style={{ fontSize: 10.5, color: "var(--text-3)", margin: "6px 0" }}>{title}：该风暴无此项记录。</div>;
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
            <text x={x(peakIdx)} y={y(pick(points[peakIdx]) as number) - 6} textAnchor="middle" fontSize={9} fill="#ffd060">峰值</text>
          </g>
        )}
        {hv != null && hval != null && (
          <g pointerEvents="none">
            <line x1={x(hv)} x2={x(hv)} y1={M.t} y2={H - M.b} stroke="var(--text-3)" strokeWidth={0.7} strokeDasharray="2 2" />
            <circle cx={x(hv)} cy={y(hval)} r={3} fill={color} stroke="#fff" strokeWidth={1} />
          </g>
        )}
        {points.map((_, i) => (
          <rect key={i} data-testid="hit" aria-label={`${title} 第 ${i + 1} 点`} x={x(i) - step / 2} y={0} width={Math.max(step, 2)} height={H}
            fill="transparent" onMouseEnter={() => onHover(i)} />
        ))}
      </svg>
      <div style={{ fontSize: 10, color: "var(--text-2)", minHeight: 14 }} data-testid="readout">
        {hv != null ? `${timeLabel(points[hv].t)} UTC　${title} ${hval == null ? "—" : `${hval} ${unit}`}` : "悬停曲线读数，地图同步高亮对应位置"}
      </div>
    </div>
  );
}

function YearBars({ byYear }: { byYear: { year: number; count: number }[] }) {
  if (!byYear.length) return null;
  const max = Math.max(...byYear.map((b) => b.count));
  const w = 340, h = 40;
  const bw = w / byYear.length;
  return (
    <svg role="img" aria-label="逐年风暴数量柱状图" viewBox={`0 0 ${w} ${h + 12}`} style={{ width: "100%", display: "block" }}>
      {byYear.map((b, i) => (
        <g key={b.year}>
          <title>{`${b.year} 年：${b.count} 个`}</title>
          <rect x={i * bw + 0.5} y={h - (b.count / max) * h} width={Math.max(bw - 1, 1)} height={(b.count / max) * h} fill="var(--accent, #3b82f6)" />
        </g>
      ))}
      <text x={0} y={h + 10} fontSize={9} fill="var(--text-3)">{byYear[0].year}</text>
      <text x={w} y={h + 10} textAnchor="end" fontSize={9} fill="var(--text-3)">{byYear[byYear.length - 1].year}</text>
    </svg>
  );
}

function Row({ s, active, onClick }: { s: StormSummary; active: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-label={`选择风暴 ${s.name ?? "未命名"} ${s.season}`} aria-pressed={active} onClick={onClick}
      style={{
        display: "flex", alignItems: "center", gap: 6, width: "100%", textAlign: "left", cursor: "pointer", padding: "5px 6px",
        background: active ? "var(--accent-dim)" : "transparent", color: "var(--text-1)",
        border: "none", borderBottom: "1px solid var(--border-2)", boxSizing: "border-box", fontSize: 10.5,
      }}>
      <span title={s.catname} style={{ width: 10, height: 10, borderRadius: "50%", background: s.color, flexShrink: 0 }} />
      <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        <strong>{s.name ?? "未命名"}</strong> <span style={{ color: "var(--text-3)" }}>{s.season} · {s.basin}{s.landfall ? " · 登陆" : ""}</span>
      </span>
      <span style={{ flexShrink: 0, color: "var(--text-2)", fontVariantNumeric: "tabular-nums", textAlign: "right" }}>
        {s.max_wind_kt ?? "—"} kt<br /><span style={{ color: "var(--text-3)" }}>{s.min_pres_mb ?? "—"} hPa</span>
      </span>
    </button>
  );
}

export default function HistoricalTyphoonSection({ onGoLocalData }: Props) {
  const st = useTyphoonHistoryStore();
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

  if (missing) {
    return (
      <div data-testid="typhoon-missing" style={{ border: "1px solid var(--border-2)", padding: 10, fontSize: 11, color: "var(--text-2)" }}>
        <div style={{ fontWeight: 700, color: "var(--text-1)", marginBottom: 4 }}>历史台风数据库尚未下载</div>
        <div style={{ marginBottom: 8, color: "var(--text-3)" }}>需先在本地下载 NOAA IBTrACS v04r01(1980 至今)并构建索引，之后即可离线检索。</div>
        <button type="button" aria-label="前往本地数据下载" style={{ ...btn, color: "var(--accent-hi)", background: "var(--accent-dim)" }} onClick={onGoLocalData}>
          前往本地数据下载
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
        数据来源：NOAA IBTrACS v04r01(1980 至今)。最佳路径为事后分析数据，非实时预报。风速单位：节(kt)，1 kt = 1.852 km/h。
        {status && status.available ? `　库内 ${status.storms.toLocaleString("zh-CN")} 个风暴。` : ""}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
        <label style={{ ...label, gridColumn: "1 / -1" }}>名称或 SID
          <input aria-label="按名称或 SID 检索" style={input} value={query.q ?? ""} placeholder="如 Haiyan、2013306N07162"
            onChange={(e) => set({ q: e.target.value })} />
        </label>
        <label style={label}>起始年
          <input aria-label="起始年份" type="number" style={input} value={query.year_from ?? ""} min={1980}
            onChange={(e) => set({ year_from: num(e.target.value) })} />
        </label>
        <label style={label}>截止年
          <input aria-label="截止年份" type="number" style={input} value={query.year_to ?? ""}
            onChange={(e) => set({ year_to: num(e.target.value) })} />
        </label>
        <label style={label}>海盆
          <select aria-label="海盆" style={input} value={query.basin ?? ""} onChange={(e) => set({ basin: e.target.value || undefined }, false)}>
            <option value="">全部</option>
            {(seasons?.basins ?? []).map((b) => <option key={b.code} value={b.code}>{b.name_zh}（{b.count}）</option>)}
          </select>
        </label>
        <label style={label}>最小风速(kt)
          <select aria-label="最小风速" style={input} value={query.min_wind_kt ?? ""}
            onChange={(e) => set({ min_wind_kt: num(e.target.value) }, false)}>
            {MIN_WIND_OPTIONS.map(([t, v]) => <option key={t} value={v ?? ""}>{t}</option>)}
          </select>
        </label>
        <label style={{ ...label, gridColumn: "1 / -1" }}>排序
          <select aria-label="排序方式" style={input} value={query.sort ?? "intensity"}
            onChange={(e) => set({ sort: e.target.value as "intensity" | "recent" | "name" }, false)}>
            <option value="intensity">按强度(最大风速)</option>
            <option value="recent">按时间(最近)</option>
            <option value="name">按名称</option>
          </select>
        </label>
      </div>

      {error && <div role="alert" style={{ color: "var(--critical)", fontSize: 10.5 }}>检索失败：{error}</div>}

      {results.length > 0 && (
        <div data-testid="typhoon-summary" style={{ border: "1px solid var(--border-2)", padding: 6 }}>
          <div style={{ fontSize: 10.5, color: "var(--text-2)" }}>
            共 {total} 个风暴{results.length < total ? `（已载入 ${results.length}）` : ""}；
            已载入部分平均最大风速 {summary.avgMaxWindKt ?? "—"} kt
            {summary.avgMaxWindKt != null ? `（${ktToKmh(summary.avgMaxWindKt)} km/h）` : ""}
          </div>
          <YearBars byYear={summary.byYear} />
        </div>
      )}

      <div role="list" aria-label="历史台风检索结果" style={{ border: "1px solid var(--border-2)", maxHeight: 260, overflowY: "auto" }}>
        {loading && <div style={{ padding: 8, color: "var(--text-3)" }}>检索中…</div>}
        {!loading && !error && results.length === 0 && <div style={{ padding: 8, color: "var(--text-3)" }}>没有符合条件的风暴。</div>}
        {results.map((s) => (
          <Row key={s.sid} s={s} active={selected?.sid === s.sid} onClick={() => void st.selectStorm(s.sid)} />
        ))}
      </div>
      {results.length < total && (
        <button type="button" aria-label="加载更多风暴" style={btn} disabled={loadingMore} onClick={() => void st.loadMore()}>
          {loadingMore ? "加载中…" : `加载更多（${results.length}/${total}）`}
        </button>
      )}

      {detailLoading && <div style={{ color: "var(--text-3)" }}>正在读取路径…</div>}
      {detailError && <div role="alert" style={{ color: "var(--critical)", fontSize: 10.5 }}>读取路径失败：{detailError}</div>}

      {selected && stats && (
        <div data-testid="typhoon-detail" style={{ border: "1px solid var(--accent)", padding: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 6, alignItems: "center" }}>
            <strong style={{ fontSize: 12, color: "var(--text-1)" }}>{selected.name ?? "未命名"} · {selected.season}</strong>
            <button type="button" aria-label="取消显示" style={btn} onClick={() => st.clearSelection()}>取消显示</button>
          </div>
          <div style={{ fontSize: 10, color: "var(--text-2)", lineHeight: 1.6, marginTop: 4 }}>
            SID {selected.sid} · 海盆 {selected.basin}{selected.subbasin ? `/${selected.subbasin}` : ""}<br />
            起止 {timeLabel(selected.start_time)} 至 {timeLabel(selected.end_time)} UTC（生命期 {fmtHours(stats.durationHours)}）<br />
            最大风速 {stats.peakWindKt ?? "—"} kt{stats.peakWindKt != null ? `（${ktToKmh(stats.peakWindKt)} km/h）` : ""}
            ，最低气压 {stats.minPresMb ?? "—"} hPa，最高等级 {selected.catname}<br />
            峰值时刻 {stats.peakTime ? `${timeLabel(stats.peakTime)} UTC` : "—"}　登陆：{selected.landfall ? "是（路径有点位于陆地附近）" : "否"}
          </div>
          <IntensityChart title="风速" unit="kt" points={selected.points} pick={(p) => p.wind_kt} color="#38bdf8"
            peakIdx={stats.peakIdx} hoverIdx={hoverIndex} onHover={st.setHoverIndex} ariaLabel="风速随时间变化曲线" />
          <IntensityChart title="气压" unit="hPa" points={selected.points} pick={(p) => p.pres_mb} color="#f59e0b" invert
            peakIdx={stats.peakIdx} hoverIdx={hoverIndex} onHover={st.setHoverIndex} ariaLabel="气压随时间变化曲线" />
          <div style={{ fontSize: 9.5, color: "var(--text-3)" }}>气压曲线纵轴反向(越低越强，位置越高)。缺测处断线，不按 0 处理。</div>
        </div>
      )}
    </div>
  );
}
