/**
 * 台湾周边解放军活动图层的设置面板（嵌在图层面板该图层下方）：
 * 单日/区间、日期选择、透明度、区间合计，以及署名与"示意图非实测"声明。
 */

import { useTaiwanAdizStore, type AdizTotals } from "../../store/taiwanAdizStore";

const chip = (on: boolean): React.CSSProperties => ({
  border: `1px solid ${on ? "var(--live)" : "var(--border)"}`, background: on ? "var(--accent-dim)" : "transparent",
  color: on ? "var(--live)" : "var(--text-2)", fontSize: 10, padding: "2px 8px", cursor: "pointer", borderRadius: 3,
});
const dateInput: React.CSSProperties = {
  background: "var(--surface)", color: "var(--text-1)", border: "1px solid var(--border)", fontSize: 10,
  padding: "2px 4px", fontFamily: "var(--font-mono)", colorScheme: "dark",
};

function Totals({ t }: { t: AdizTotals }) {
  const miss = (k: keyof AdizTotals["missing"]) => (t.missing[k] ? `（${t.missing[k]} 天通报未给出）` : "");
  const line = (label: string, v: number, k: keyof AdizTotals["missing"]) => (
    <div style={{ display: "flex", justifyContent: "space-between" }}>
      <span>{label}</span><span style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)" }}>{v}<span style={{ color: "var(--text-3)" }}>{miss(k)}</span></span>
    </div>
  );
  return (
    <div style={{ fontSize: 10, color: "var(--text-2)", display: "flex", flexDirection: "column", gap: 2, marginTop: 6 }}>
      {line("解放军军机架次", t.aircraft_sorties, "aircraft_sorties")}
      {line("进入防空识别区", t.adiz_violation_sorties, "adiz_violation_sorties")}
      {line("越过海峡中线", t.median_line_crossings, "median_line_crossings")}
      {line("解放军舰艇", t.plan_vessels, "plan_vessels")}
      {line("公务船", t.official_ships, "official_ships")}
      <div style={{ color: "var(--text-3)" }}>共 {t.days} 个活动日，其中 {t.days_with_median_crossing} 天有越线；区间内舰艇数为逐日相加（同一艘可能被重复计入）</div>
    </div>
  );
}

export default function TaiwanAdizPanel() {
  const s = useTaiwanAdizStore();
  const { meta, activity, mode, start, end } = s;
  const min = meta?.min_date ?? undefined, max = meta?.max_date ?? undefined;
  const totals = activity?.totals;

  return (
    <div style={{ marginTop: 6 }}>
      <div style={{ display: "flex", gap: 4, marginBottom: 6 }}>
        <button style={chip(mode === "day")} aria-pressed={mode === "day"} onClick={() => s.setMode("day")}>单日</button>
        <button style={chip(mode === "range")} aria-pressed={mode === "range"} onClick={() => s.setMode("range")}>区间</button>
      </div>

      {mode === "day" ? (
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <button style={chip(false)} aria-label="前一天" disabled={!start || start <= (min ?? "")} onClick={() => s.shiftDay(-1)}>◀</button>
          <input type="date" aria-label="活动日" style={dateInput} min={min} max={max} value={start ?? ""}
            onChange={(e) => e.target.value && s.setDay(e.target.value)} />
          <button style={chip(false)} aria-label="后一天" disabled={!start || start >= (max ?? "")} onClick={() => s.shiftDay(1)}>▶</button>
        </div>
      ) : (
        <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
          <input type="date" aria-label="开始日期" style={dateInput} min={min} max={max} value={start ?? ""}
            onChange={(e) => e.target.value && s.setRange(e.target.value, end ?? e.target.value)} />
          <span style={{ fontSize: 10, color: "var(--text-3)" }}>至</span>
          <input type="date" aria-label="结束日期" style={dateInput} min={min} max={max} value={end ?? ""}
            onChange={(e) => e.target.value && s.setRange(start ?? e.target.value, e.target.value)} />
          <div style={{ display: "flex", gap: 4, width: "100%", marginTop: 2 }}>
            {[[7, "近7天"], [30, "近30天"], [90, "近90天"]].map(([n, label]) => (
              <button key={n} style={chip(false)} disabled={!max}
                onClick={() => { if (!max) return; const d = new Date(max + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - (n as number) + 1); s.setRange(d.toISOString().slice(0, 10), max); }}>
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
        <span style={{ fontSize: 9, color: "var(--text-3)", width: 28 }}>透明</span>
        <input type="range" min={0.1} max={0.9} step={0.05} value={s.fillOpacity}
          onChange={(e) => s.setFillOpacity(Number(e.target.value))} style={{ flex: 1, accentColor: "var(--live)", height: 3 }} />
        <span style={{ fontSize: 9, width: 26, textAlign: "right", fontFamily: "var(--font-mono)", color: "var(--text-2)" }}>{Math.round(s.fillOpacity * 100)}%</span>
      </div>

      {s.loading && <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 6 }}>加载中…</div>}
      {s.error && <div role="alert" style={{ fontSize: 10, color: "var(--critical)", marginTop: 6 }}>{s.error}</div>}
      {meta?.stale && <div style={{ fontSize: 10, color: "var(--amber)", marginTop: 6 }}>数据源暂不可达，显示的是缓存的旧数据</div>}
      {totals && <Totals t={totals} />}
      {activity && activity.features.length === 0 && !s.loading && (
        <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 6 }}>所选日期没有可显示的图形（当日通报可能未附示意图）</div>
      )}

      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, lineHeight: 1.6 }}>
        {meta ? (
          <>
            <b style={{ color: "var(--text-2)" }}>示意图，非实测航迹</b>（位置不确定度约 {meta.positional_uncertainty_km} km）。
            {meta.derivative_note}
            <div style={{ marginTop: 3 }}>
              数据：中華民國國防部（Ministry of National Defense, R.O.C.）每日通报，
              <a href={meta.source_url} target="_blank" rel="noopener noreferrer" style={{ color: "var(--live)" }}>air.mnd.gov.tw</a>，
              依《政府資料開放授權條款 第1版》；图形整理：
              <a href={meta.producer_url} target="_blank" rel="noopener noreferrer" style={{ color: "var(--live)" }}>{meta.producer}</a>。
            </div>
          </>
        ) : (
          <>示意图，非实测航迹；数据来自中華民國國防部每日通报（air.mnd.gov.tw）。</>
        )}
      </div>
    </div>
  );
}
