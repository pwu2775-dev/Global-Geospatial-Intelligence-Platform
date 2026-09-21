/** 趋势页：选指标 → 月/年折线(含线性趋势)或多年份叠加图；排放指标另附前 15 国横向柱状。 */

import { useEffect, useMemo, useState } from "react";
import { emissionsKey, useClimateStore } from "../../store/climateStore";
import { emissionShare, toMegatonFactor, trendOverLastYears } from "../../utils/globalClimate/analysis";
import type { ClimateSeries } from "../../utils/globalClimate/types";
import BarRanking from "./charts/BarRanking";
import LineChart from "./charts/LineChart";
import YearOverlayChart from "./charts/YearOverlayChart";
import { StatusLine, fmtNum, fmtSigned } from "./charts/common";

/** 兜底指标清单（概览尚未加载时也能选） */
const FALLBACK: { id: string; name: string }[] = [
  { id: "co2", name: "大气 CO₂" }, { id: "ch4", name: "大气甲烷 CH₄" }, { id: "n2o", name: "大气氧化亚氮 N₂O" },
  { id: "gistemp", name: "全球气温距平" }, { id: "era5_t2", name: "全球 2 m 气温（日）" },
  { id: "oisst", name: "全球海表温度（日）" }, { id: "seaice", name: "北极海冰范围（日）" },
  { id: "ocean_heat", name: "海洋热含量距平" }, { id: "owid_emissions", name: "全球 CO₂ 排放" },
];

/** 各指标的趋势口径：近 N 年，按「每年」或「每十年」表述 */
const TREND_CFG: Record<string, { years: number; per: "year" | "decade" }> = {
  co2: { years: 10, per: "year" }, ch4: { years: 10, per: "year" }, n2o: { years: 10, per: "year" },
  gistemp: { years: 30, per: "decade" }, ocean_heat: { years: 30, per: "decade" }, owid_emissions: { years: 10, per: "year" },
};

function TrendLine({ series }: { series: ClimateSeries }) {
  const cfg = TREND_CFG[series.id];
  const pts = series.points ?? [];
  const trend = useMemo(() => (cfg ? trendOverLastYears(pts, cfg.years) : null), [pts, cfg]);
  const digits = series.unit === "ppb" ? 1 : 2;
  return (
    <div>
      <LineChart title={series.name_zh} unit={series.unit} points={pts} digits={digits}
        source={{ name: series.source_name, url: series.source_url, fetchedAt: series.fetched_at }}
        trend={trend} trendLabel={cfg ? `近 ${cfg.years} 年趋势` : "线性趋势"} note={series.note} />
      {cfg && (
        <div data-testid="trend-summary" style={{ fontSize: 11, color: "var(--text-2)", margin: "6px 0 0", lineHeight: 1.6 }}>
          {trend ? (
            <>
              <b style={{ color: "var(--text-1)" }}>近 {cfg.years} 年{cfg.per === "year" ? "年均增速" : "趋势"}</b>
              {" = "}
              {cfg.per === "year"
                ? <>{fmtSigned(trend.slopePerYear, digits)} {series.unit}/年</>
                : <>{fmtSigned(trend.slopePerDecade, 2)} {series.unit}/十年</>}
              （{trend.fromLabel} – {trend.toLabel}，{trend.n} 个点，R² = {fmtNum(trend.r2, 3)}；最小二乘直线）
            </>
          ) : "有效点不足，无法计算趋势"}
        </div>
      )}
    </div>
  );
}

function EmissionsSection({ series }: { series: ClimateSeries }) {
  const { emissions, loadEmissions } = useClimateStore();
  const [metric, setMetric] = useState<"total" | "percap">("total");
  useEffect(() => { void loadEmissions(undefined, 15); }, [loadEmissions]);
  const slot = emissions[emissionsKey(undefined, 15)];

  if (!slot || slot.status === "loading" || slot.status === "idle") return <StatusLine kind="loading">正在加载各国排放排名…</StatusLine>;
  if (slot.status === "error") {
    return (
      <div>
        <StatusLine kind="error">各国排放排名加载失败：{slot.error}</StatusLine>
        <button type="button" onClick={() => void loadEmissions(undefined, 15, true)} style={{ marginTop: 6, fontSize: 11 }}>重试</button>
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
          valueText: `${fmtNum(it.co2_mt, 0)}${share != null ? ` · ${fmtNum(share, 1)}%` : ""}`,
          detail: `${it.country}：${fmtNum(it.co2_mt, 1)} 百万吨 CO₂${share != null ? `，占全球 ${fmtNum(share, 2)}%` : ""}`,
        };
      })
    : top.items.filter((it) => it.co2_per_capita != null)
        .sort((a, b) => (b.co2_per_capita as number) - (a.co2_per_capita as number))
        .map((it) => ({
          key: it.iso_code || it.country, label: it.country, value: it.co2_per_capita as number,
          valueText: fmtNum(it.co2_per_capita, 2), detail: `${it.country}：人均 ${fmtNum(it.co2_per_capita, 2)} 吨 CO₂`,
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
        <span style={{ fontSize: 10.5, color: "var(--text-3)" }}>排名口径</span>{btn("total", "总量")}{btn("percap", "人均")}
      </div>
      <BarRanking
        title={metric === "total" ? `${top.year} 年 CO₂ 排放前 15 国（百万吨 · 占全球%）` : `${top.year} 年人均 CO₂ 排放（吨/人，前 15 国中排序）`}
        subtitle="已排除区域/聚合行，仅含主权国家或地区" items={rows} valueHead={metric === "total" ? "百万吨 · 占比" : "吨/人"}
        source={{ name: series.source_name, url: series.source_url, fetchedAt: series.fetched_at }}
        footNote={metric === "total" && worldMt == null ? "全球总量单位无法识别或该年缺失，未显示占比" : null} />
    </div>
  );
}

export default function Trends() {
  const { selectedIndicator, selectIndicator, setPage, overview, series, loadSeries, loadOverview } = useClimateStore();
  useEffect(() => { void loadOverview(); }, [loadOverview]);
  useEffect(() => { void loadSeries(selectedIndicator); }, [selectedIndicator, loadSeries]);

  const options = useMemo(() => {
    const ov = overview.data?.indicators;
    return FALLBACK.map((f) => ({ id: f.id, name: ov?.find((i) => i.id === f.id)?.name_zh ?? f.name }));
  }, [overview.data]);
  const slot = series[selectedIndicator];

  return (
    <div>
      <label style={{ display: "block", fontSize: 10.5, color: "var(--text-3)", marginBottom: 6 }}>
        指标
        <select aria-label="选择指标" value={selectedIndicator}
          onChange={(e) => selectIndicator(e.target.value)}
          style={{ display: "block", width: "100%", marginTop: 2, fontSize: 12, padding: "4px 6px", background: "var(--surface-2, #161616)", color: "var(--text-1)", border: "1px solid var(--border-2, #2c2c2a)" }}>
          {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      </label>

      {(!slot || slot.status === "loading" || slot.status === "idle") && <StatusLine kind="loading">正在加载序列…（首次可能需要下载上游数据）</StatusLine>}
      {slot?.status === "error" && (
        <div>
          <StatusLine kind="error">该指标暂不可用：{slot.error}</StatusLine>
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <button type="button" onClick={() => void loadSeries(selectedIndicator, true)} style={{ fontSize: 11 }}>重试</button>
            <button type="button" onClick={() => setPage("overview")} style={{ fontSize: 11 }}>返回概览</button>
          </div>
        </div>
      )}
      {slot?.status === "ready" && slot.data && (
        <>
          {slot.data.kind === "daily_by_year"
            ? <YearOverlayChart key={slot.data.id} title={slot.data.name_zh} unit={slot.data.unit} years={slot.data.years ?? []}
                source={{ name: slot.data.source_name, url: slot.data.source_url, fetchedAt: slot.data.fetched_at }} note={slot.data.note} />
            : <TrendLine key={slot.data.id} series={slot.data} />}
          {slot.data.id === "owid_emissions" && <EmissionsSection series={slot.data} />}
        </>
      )}
    </div>
  );
}
