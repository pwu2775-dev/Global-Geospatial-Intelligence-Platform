/** Compact OONI daily result trend. */

import { useCatalog, useCatalog as usePanelCatalog } from "../../i18n/catalog";
import { P6B_ANALYSIS_TEXT } from "../../i18n/catalogs/p6bAnalysis";
import { OONI_TREND_CHART_TEXT } from "../../i18n/catalogs/ooniTrendChartUi";
import { useMemo, useState } from "react";
import type { OoniDaily } from "../../api/ooni";

const SERIES = [
  { key: "ok", color: "#3987e5" },
  { key: "anomaly", color: "#d95926" },
  { key: "failure", color: "#199e70" },
] as const;
const SERIES_KEY: Record<string, string> = { ok: "oo.ok", anomaly: "oo.anomaly", failure: "oo.failure" };

function values(row: OoniDaily) {
  return { ok: row.ok_count, anomaly: row.anomaly_count + row.confirmed_count, failure: row.failure_count };
}

function path(rows: OoniDaily[], key: keyof ReturnType<typeof values>, max: number) {
  if (!rows.length) return "";
  return rows.map((row, index) => {
    const x = rows.length === 1 ? 50 : (index / (rows.length - 1)) * 100;
    const y = 92 - (values(row)[key] / max) * 82;
    return `${index ? "L" : "M"}${x.toFixed(2)},${y.toFixed(2)}`;
  }).join(" ");
}

export default function OoniTrendChart({ rows }: { rows: OoniDaily[] }) {
  const tx = usePanelCatalog(OONI_TREND_CHART_TEXT, "ooniTrendChartUi");
  const ta = useCatalog(P6B_ANALYSIS_TEXT, "p6bAnalysis");
  const [active, setActive] = useState<number | null>(null);
  const max = useMemo(() => Math.max(1, ...rows.flatMap((row) => Object.values(values(row)))), [rows]);
  if (!rows.length) return <div style={{ fontSize: 10, color: "var(--text-3)", padding: "10px 0" }}>{tx("noTrendData")}</div>;
  const index = active == null ? rows.length - 1 : active;
  const row = rows[index];
  const x = rows.length === 1 ? 50 : (index / (rows.length - 1)) * 100;

  return (
    <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: 8, marginTop: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 5 }}>
        <span style={{ fontSize: 9, color: "var(--text-3)" }}>{tx("dailyMeasurements")}</span>
        <span style={{ fontSize: 8, fontFamily: "var(--font-mono)", color: "var(--text-3)" }}>
          {new Date(row.measurement_start_day).toLocaleDateString()}
        </span>
      </div>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ display: "block", width: "100%", height: 78 }}
        role="img" aria-label={tx("ooniDailyTrends")}
        onMouseLeave={() => setActive(null)}
        onMouseMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
          setActive(Math.round(ratio * (rows.length - 1)));
        }}>
        {[25, 50, 75].map((y) => <line key={y} x1="0" y1={y} x2="100" y2={y} stroke="var(--border)" strokeWidth="0.5" />)}
        {SERIES.map((series) => <path key={series.key} d={path(rows, series.key, max)} fill="none" stroke={series.color} strokeWidth="1.8" vectorEffect="non-scaling-stroke" />)}
        <line x1={x} y1="3" x2={x} y2="96" stroke="var(--text-3)" strokeWidth="0.7" strokeDasharray="2 2" />
      </svg>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {SERIES.map((series) => <span key={series.key} style={{ display: "inline-flex", gap: 4, alignItems: "center", fontSize: 8, color: "var(--text-3)" }}>
          <i style={{ width: 8, height: 2, background: series.color }} />{ta(SERIES_KEY[series.key])} {values(row)[series.key].toLocaleString()}
        </span>)}
      </div>
    </div>
  );
}
