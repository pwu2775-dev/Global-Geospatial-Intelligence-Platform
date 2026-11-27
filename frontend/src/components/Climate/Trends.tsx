/** 趋势页：选指标 → 月/年折线(含线性趋势)或多年份叠加图；排放指标另附前 15 国横向柱状。
 *  界面文案走 climateTrendsUi 三语目录；指标名按后端 id 查译名，查不到原样显示（保留为数据）；
 *  数字与单位（ppm、ppb、Mt、年、十年、%）走 Intl。 */

import { useEffect, useMemo, useState } from "react";
import { emissionsKey, useClimateStore } from "../../store/climateStore";
import { emissionShare, toMegatonFactor, trendOverLastYears } from "../../utils/globalClimate/analysis";
import type { ClimateSeries } from "../../utils/globalClimate/types";
import BarRanking from "./charts/BarRanking";
import LineChart from "./charts/LineChart";
import YearOverlayChart from "./charts/YearOverlayChart";
import { StatusLine, fmtNum, fmtSigned, type Tx } from "./charts/common";
import { useCatalog } from "../../i18n/catalog";
import { useLanguage } from "../../i18n";
import { CLIMATE_TRENDS_UI, INDICATOR_NAME_ID } from "../../i18n/catalogs/climateTrendsUi";
import { localizeClimateSeries } from "../../i18n/catalogs/p7Climate";

/** 兜底指标清单（概览尚未加载时也能选）；只放 id，显示名走目录/后端。 */
const FALLBACK_IDS = [
  "co2", "ch4", "n2o", "gistemp", "era5_t2", "oisst", "seaice", "ocean_heat", "owid_emissions",
] as const;

/** 各指标的趋势口径：近 N 年，按「每年」或「每十年」表述 */
const TREND_CFG: Record<string, { years: number; per: "year" | "decade" }> = {
  co2: { years: 10, per: "year" }, ch4: { years: 10, per: "year" }, n2o: { years: 10, per: "year" },
  gistemp: { years: 30, per: "decade" }, ocean_heat: { years: 30, per: "decade" }, owid_emissions: { years: 10, per: "year" },
};

/** 后端固定枚举的指标 id 查译名；表外的回退后端 name_zh，再回退 id。 */
function indicatorName(id: string, backendName: string | null | undefined, tx: Tx): string {
  const key = INDICATOR_NAME_ID[id];
  if (key) return tx(key);
  return backendName || id;
}

function TrendLine({ series }: { series: ClimateSeries }) {
  const tx = useCatalog(CLIMATE_TRENDS_UI, "climateTrends");
  const lang = useLanguage();
  const cfg = TREND_CFG[series.id];
  const pts = series.points ?? [];
  const trend = useMemo(() => (cfg ? trendOverLastYears(pts, cfg.years) : null), [pts, cfg]);
  const digits = series.unit === "ppb" ? 1 : 2;
  return (
    <div>
      <LineChart title={indicatorName(series.id, series.name_zh, tx)} unit={series.unit} points={pts} digits={digits}
        source={{ name: series.source_name, url: series.source_url, fetchedAt: series.fetched_at }}
        trend={trend} trendLabel={cfg ? tx("trendLabelYears", { n: cfg.years }) : tx("trendLinear")} note={series.note} />
      {cfg && (
        <div data-testid="trend-summary" style={{ fontSize: 11, color: "var(--text-2)", margin: "6px 0 0", lineHeight: 1.6 }}>
          {trend ? (
            <>
              <b style={{ color: "var(--text-1)" }}>
                {cfg.per === "year" ? tx("trendHeadingPerYear", { n: cfg.years }) : tx("trendHeading", { n: cfg.years })}
              </b>
              {" = "}
              {cfg.per === "year"
                ? tx("slopePerYear", { v: fmtSigned(trend.slopePerYear, digits, lang), unit: series.unit })
                : tx("slopePerDecade", { v: fmtSigned(trend.slopePerDecade, 2, lang), unit: series.unit })}
              {tx("trendDetail", {
                from: trend.fromLabel, to: trend.toLabel, n: trend.n, r2: fmtNum(trend.r2, 3, lang),
              })}
            </>
          ) : tx("trendInsufficient")}
        </div>
      )}
    </div>
  );
}

function EmissionsSection({ series }: { series: ClimateSeries }) {
  const tx = useCatalog(CLIMATE_TRENDS_UI, "climateTrends");
  const lang = useLanguage();
  const { emissions, loadEmissions } = useClimateStore();
  const [metric, setMetric] = useState<"total" | "percap">("total");
  useEffect(() => { void loadEmissions(undefined, 15); }, [loadEmissions]);
  const slot = emissions[emissionsKey(undefined, 15)];

  if (!slot || slot.status === "loading" || slot.status === "idle") return <StatusLine kind="loading">{tx("emissionsLoading")}</StatusLine>;
  if (slot.status === "error") {
    return (
      <div>
        <StatusLine kind="error">{tx("emissionsFailed", { error: slot.error ?? "" })}</StatusLine>
        <button type="button" onClick={() => void loadEmissions(undefined, 15, true)} style={{ marginTop: 6, fontSize: 11 }}>{tx("retry")}</button>
      </div>
    );
  }
  const top = slot.data!;
  const factor = toMegatonFactor(series.unit);
  const worldPt = (series.points ?? []).find((p) => p.t === String(top.year) && p.v != null);
  const worldMt = worldPt && factor != null ? (worldPt.v as number) * factor : null;

  const rows = metric === "total"
    ? [...top.items].sort((a, b) => b.co2_mt - a.co2_mt).map((it) => {
        const share = emissionShare(it.co2_mt, worldMt);
        return {
          key: it.iso_code || it.country, label: it.country, value: it.co2_mt,
          valueText: `${fmtNum(it.co2_mt, 0, lang)}${share != null ? ` · ${fmtNum(share, 1, lang)}%` : ""}`,
          detail: tx("emissionsRowTotal", { country: it.country, v: fmtNum(it.co2_mt, 1, lang) })
            + (share != null ? tx("emissionsShareSuffix", { pct: fmtNum(share, 2, lang) }) : ""),
        };
      })
    : top.items.filter((it) => it.co2_per_capita != null)
        .sort((a, b) => (b.co2_per_capita as number) - (a.co2_per_capita as number))
        .map((it) => ({
          key: it.iso_code || it.country, label: it.country, value: it.co2_per_capita as number,
          valueText: fmtNum(it.co2_per_capita, 2, lang),
          detail: tx("emissionsRowPerCap", { country: it.country, v: fmtNum(it.co2_per_capita, 2, lang) }),
        }));

  const btn = (m: "total" | "percap", label: string) => (
    <button type="button" aria-pressed={metric === m} onClick={() => setMetric(m)}
      style={{
        padding: "1px 8px", fontSize: 10.5, cursor: "pointer", borderRadius: 2,
        border: "1px solid " + (metric === m ? "var(--ut-ink2)" : "var(--ut-grid)"),
        background: metric === m ? "var(--ut-grid)" : "transparent", color: metric === m ? "var(--ut-ink)" : "var(--ut-ink2)",
      }}>{label}</button>
  );

  return (
    <div style={{ marginTop: 10 }}>
      <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 4 }}>
        <span style={{ fontSize: 10.5, color: "var(--text-3)" }}>{tx("metricLabel")}</span>
        {btn("total", tx("metricTotal"))}{btn("percap", tx("metricPerCap"))}
      </div>
      <BarRanking
        title={metric === "total"
          ? tx("emissionsTitleTotal", { year: top.year })
          : tx("emissionsTitlePerCap", { year: top.year })}
        subtitle={tx("emissionsSubtitle")} items={rows}
        valueHead={metric === "total" ? tx("valueHeadTotal") : tx("valueHeadPerCap")}
        source={{ name: series.source_name, url: series.source_url, fetchedAt: series.fetched_at }}
        footNote={metric === "total" && worldMt == null ? tx("emissionsNoWorld") : null} />
    </div>
  );
}

export default function Trends() {
  const { selectedIndicator, selectIndicator, setPage, overview, series, loadSeries, loadOverview } = useClimateStore();
  const tx = useCatalog(CLIMATE_TRENDS_UI, "climateTrends");
  const lang = useLanguage();
  useEffect(() => { void loadOverview(); }, [loadOverview]);
  useEffect(() => { void loadSeries(selectedIndicator); }, [selectedIndicator, loadSeries]);

  const options = useMemo(() => {
    const ov = overview.data?.indicators;
    return FALLBACK_IDS.map((id) => ({ id, name: indicatorName(id, ov?.find((i) => i.id === id)?.name_zh, tx) }));
  }, [overview.data, tx]);
  const slot = series[selectedIndicator];
  const seriesData = slot?.status === "ready" && slot.data ? localizeClimateSeries(slot.data, lang) : null;

  return (
    <div>
      <label style={{ display: "block", fontSize: 10.5, color: "var(--text-3)", marginBottom: 6 }}>
        {tx("indicatorLabel")}
        <select aria-label={tx("indicatorAria")} value={selectedIndicator}
          onChange={(e) => selectIndicator(e.target.value)}
          style={{ display: "block", width: "100%", marginTop: 2, fontSize: 12, padding: "4px 6px", background: "var(--surface-2, #161616)", color: "var(--text-1)", border: "1px solid var(--border-2, #2c2c2a)" }}>
          {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      </label>

      {(!slot || slot.status === "loading" || slot.status === "idle") && <StatusLine kind="loading">{tx("seriesLoading")}</StatusLine>}
      {slot?.status === "error" && (
        <div>
          <StatusLine kind="error">{tx("seriesFailed", { error: slot.error ?? "" })}</StatusLine>
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <button type="button" onClick={() => void loadSeries(selectedIndicator, true)} style={{ fontSize: 11 }}>{tx("retry")}</button>
            <button type="button" onClick={() => setPage("overview")} style={{ fontSize: 11 }}>{tx("backToOverview")}</button>
          </div>
        </div>
      )}
      {slot?.status === "ready" && seriesData && (
        <>
          {seriesData.kind === "daily_by_year"
            ? <YearOverlayChart key={seriesData.id} title={indicatorName(seriesData.id, seriesData.name_zh, tx)} unit={seriesData.unit} years={seriesData.years ?? []}
                source={{ name: seriesData.source_name, url: seriesData.source_url, fetchedAt: seriesData.fetched_at }} note={seriesData.note} />
            : <TrendLine key={seriesData.id} series={seriesData} />}
          {seriesData.id === "owid_emissions" && <EmissionsSection series={seriesData} />}
        </>
      )}
    </div>
  );
}
