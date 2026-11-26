/**
 * 台湾周边解放军活动图层的设置面板（嵌在图层面板该图层下方）：
 * 单日/区间、日期选择、透明度、区间合计，以及署名与"示意图非实测"声明。
 */

import { useTaiwanAdizStore, type AdizTotals } from "../../store/taiwanAdizStore";
import { useCatalog } from "../../i18n/catalog";
import { P6A_MAP_POPUPS } from "../../i18n/catalogs/p6aMapPopups";

const chip = (on: boolean): React.CSSProperties => ({
  border: `1px solid ${on ? "var(--live)" : "var(--border)"}`, background: on ? "var(--accent-dim)" : "transparent",
  color: on ? "var(--live)" : "var(--text-2)", fontSize: 10, padding: "2px 8px", cursor: "pointer", borderRadius: 3,
});
const dateInput: React.CSSProperties = {
  background: "var(--surface)", color: "var(--text-1)", border: "1px solid var(--border)", fontSize: 10,
  padding: "2px 4px", fontFamily: "var(--font-mono)", colorScheme: "dark",
};

function Totals({ t }: { t: AdizTotals }) {
  const tx = useCatalog(P6A_MAP_POPUPS, "p6aMapPopups");
  const miss = (k: keyof AdizTotals["missing"]) => (t.missing[k] ? tx("adizMissingDays", { n: t.missing[k] }) : "");
  const line = (label: string, v: number, k: keyof AdizTotals["missing"]) => (
    <div style={{ display: "flex", justifyContent: "space-between" }}>
      <span>{tx(label)}</span><span style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)" }}>{v}<span style={{ color: "var(--text-3)" }}>{miss(k)}</span></span>
    </div>
  );
  return (
    <div style={{ fontSize: 10, color: "var(--text-2)", display: "flex", flexDirection: "column", gap: 2, marginTop: 6 }}>
      {line("adizTotalAircraft", t.aircraft_sorties, "aircraft_sorties")}
      {line("adizTotalAdiz", t.adiz_violation_sorties, "adiz_violation_sorties")}
      {line("adizTotalMedian", t.median_line_crossings, "median_line_crossings")}
      {line("adizTotalVessels", t.plan_vessels, "plan_vessels")}
      {line("adizTotalOfficial", t.official_ships, "official_ships")}
      <div style={{ color: "var(--text-3)" }}>{tx("adizTotalsSummary", { days: t.days, crossDays: t.days_with_median_crossing })}</div>
    </div>
  );
}

export default function TaiwanAdizPanel() {
  const s = useTaiwanAdizStore();
  const tx = useCatalog(P6A_MAP_POPUPS, "p6aMapPopups");
  const { meta, activity, mode, start, end } = s;
  const min = meta?.min_date ?? undefined, max = meta?.max_date ?? undefined;
  const totals = activity?.totals;

  return (
    <div style={{ marginTop: 6 }}>
      <div style={{ display: "flex", gap: 4, marginBottom: 6 }}>
        <button style={chip(mode === "day")} aria-pressed={mode === "day"} onClick={() => s.setMode("day")}>{tx("adizModeDay")}</button>
        <button style={chip(mode === "range")} aria-pressed={mode === "range"} onClick={() => s.setMode("range")}>{tx("adizModeRange")}</button>
      </div>

      {mode === "day" ? (
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <button style={chip(false)} aria-label={tx("adizPrevDay")} disabled={!start || start <= (min ?? "")} onClick={() => s.shiftDay(-1)}>◀</button>
          <input type="date" aria-label={tx("adizActiveDay")} style={dateInput} min={min} max={max} value={start ?? ""}
            onChange={(e) => e.target.value && s.setDay(e.target.value)} />
          <button style={chip(false)} aria-label={tx("adizNextDay")} disabled={!start || start >= (max ?? "")} onClick={() => s.shiftDay(1)}>▶</button>
        </div>
      ) : (
        <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
          <input type="date" aria-label={tx("adizStartDate")} style={dateInput} min={min} max={max} value={start ?? ""}
            onChange={(e) => e.target.value && s.setRange(e.target.value, end ?? e.target.value)} />
          <span style={{ fontSize: 10, color: "var(--text-3)" }}>{tx("adizTo")}</span>
          <input type="date" aria-label={tx("adizEndDate")} style={dateInput} min={min} max={max} value={end ?? ""}
            onChange={(e) => e.target.value && s.setRange(start ?? e.target.value, e.target.value)} />
          <div style={{ display: "flex", gap: 4, width: "100%", marginTop: 2 }}>
            {[[7, "adizRecent7"], [30, "adizRecent30"], [90, "adizRecent90"]].map(([n, label]) => (
              <button key={n} style={chip(false)} disabled={!max}
                onClick={() => { if (!max) return; const d = new Date(max + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - (n as number) + 1); s.setRange(d.toISOString().slice(0, 10), max); }}>
                  {tx(String(label))}
                </button>
            ))}
          </div>
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
        <span style={{ fontSize: 9, color: "var(--text-3)", width: 28 }}>{tx("adizOpacity")}</span>
        <input type="range" min={0.1} max={0.9} step={0.05} value={s.fillOpacity}
          onChange={(e) => s.setFillOpacity(Number(e.target.value))} style={{ flex: 1, accentColor: "var(--live)", height: 3 }} />
        <span style={{ fontSize: 9, width: 26, textAlign: "right", fontFamily: "var(--font-mono)", color: "var(--text-2)" }}>{Math.round(s.fillOpacity * 100)}%</span>
      </div>

      {s.loading && <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 6 }}>{tx("adizLoading")}</div>}
      {s.error && <div role="alert" style={{ fontSize: 10, color: "var(--critical)", marginTop: 6 }}>{s.error}</div>}
      {meta?.stale && <div style={{ fontSize: 10, color: "var(--amber)", marginTop: 6 }}>{tx("adizStale")}</div>}
      {totals && <Totals t={totals} />}
      {activity && activity.features.length === 0 && !s.loading && (
        <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 6 }}>{tx("adizNoFeatures")}</div>
      )}

      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, lineHeight: 1.6 }}>
        {meta ? (
          <>
            <b style={{ color: "var(--text-2)" }}>{tx("adizDisclaimer")}</b>{tx("adizUncertainty", { km: meta.positional_uncertainty_km })}
            {meta.derivative_note}
            <div style={{ marginTop: 3 }}>
              {tx("adizDataSource")}
              <a href={meta.source_url} target="_blank" rel="noopener noreferrer" style={{ color: "var(--live)" }}>air.mnd.gov.tw</a>，
              {tx("adizLicense")}
              <a href={meta.producer_url} target="_blank" rel="noopener noreferrer" style={{ color: "var(--live)" }}>{meta.producer}</a>。
            </div>
          </>
        ) : (
          <>{tx("adizNoMeta")}</>
        )}
      </div>
    </div>
  );
}
