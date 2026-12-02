/** 概览页：按分组显示指标卡；不可用/无数据的指标显示灰色「暂无」+原因；海平面等缺口只写原因、不画任何曲线。
 *  界面文案走 climateTrendsUi 三语目录；指标名/缺口名按后端 id 查译名，查不到原样显示（保留为数据）。 */

import { useEffect } from "react";
import { useClimateStore } from "../../store/climateStore";
import type { ClimateGap, Indicator, IndicatorGroup } from "../../utils/globalClimate/types";
import Sparkline from "./charts/Sparkline";
import { StatusLine, autoDigits, fmtDate, fmtNum, type Tx } from "./charts/common";
import { useCatalog } from "../../i18n/catalog";
import { useLanguage } from "../../i18n";
import { CLIMATE_TRENDS_UI, GAP_NAME_ID, INDICATOR_NAME_ID, UNIT_ID } from "../../i18n/catalogs/climateTrendsUi";
import { localizeClimateOverview } from "../../i18n/catalogs/p7Climate";
import { isDemo } from "../../demo";
import { demoText } from "../../i18n/catalogs/demo";

/** 分组标题的目录键（模块顶层只放键名，不做翻译调用）。 */
const GROUPS: { key: IndicatorGroup; labelKey: string }[] = [
  { key: "ghg", labelKey: "groupGhg" },
  { key: "temperature", labelKey: "groupTemperature" },
  { key: "ocean", labelKey: "groupOcean" },
  { key: "cryosphere", labelKey: "groupCryosphere" },
  { key: "emissions", labelKey: "groupEmissions" },
];

const cardStyle: React.CSSProperties = {
  border: "1px solid var(--border-2, #2c2c2a)", background: "var(--surface-2, rgba(255,255,255,0.02))",
  padding: "8px 10px", marginBottom: 8, display: "block", width: "100%", textAlign: "left", color: "inherit", font: "inherit",
};

/** 后端固定枚举（指标 id / 缺口 id / 单位串）查译名；表外的原样显示。 */
function indicatorName(id: string, fallback: string, tx: Tx): string {
  const key = INDICATOR_NAME_ID[id];
  return key ? tx(key) : fallback;
}

function gapName(id: string, fallback: string, tx: Tx): string {
  const key = GAP_NAME_ID[id];
  return key ? tx(key) : fallback;
}

function unitText(unit: string, tx: Tx): string {
  const key = UNIT_ID[unit];
  return key ? tx(key) : unit;
}

export function IndicatorCard({ ind, onOpen }: { ind: Indicator; onOpen: (id: string) => void }) {
  const tx = useCatalog(CLIMATE_TRENDS_UI, "climateTrends");
  const lang = useLanguage();
  const name = indicatorName(ind.id, ind.name_zh, tx);
  const ok = ind.available && ind.latest_value != null;
  if (!ok) {
    return (
      <div data-testid={`ind-${ind.id}`} data-state="unavailable" style={{ ...cardStyle, opacity: 0.75 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
          <span style={{ flex: 1, fontSize: 12, color: "var(--text-2)" }}>{name}</span>
          <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-3)", background: "var(--border-2, #2c2c2a)", padding: "0 6px" }}>{tx("unavailable")}</span>
        </div>
        <div style={{ fontSize: 10.5, color: "var(--text-3)", marginTop: 4, lineHeight: 1.5 }}>{ind.note || tx("noDataHint")}</div>
        <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 2 }}>{tx("sourcePrefix", { name: ind.source_name })}</div>
      </div>
    );
  }
  const v = ind.latest_value as number;
  return (
    <button type="button" data-testid={`ind-${ind.id}`} data-state="ok" onClick={() => onOpen(ind.id)}
      title={tx("openTrendsTitle")} style={{ ...cardStyle, cursor: "pointer" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 11, color: "var(--text-2)" }}>{name}</div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 5, flexWrap: "wrap" }}>
            <span style={{ fontSize: 18, fontWeight: 700, color: "var(--text-1)", fontVariantNumeric: "tabular-nums" }}>{fmtNum(v, autoDigits(v), lang)}</span>
            <span style={{ fontSize: 10.5, color: "var(--text-3)" }}>{unitText(ind.unit, tx)}</span>
            {ind.latest_label && <span style={{ fontSize: 10, color: "var(--text-3)" }}>· {ind.latest_label}</span>}
          </div>
        </div>
        <Sparkline values={ind.spark} label={name} />
      </div>
      {ind.change_label && <div style={{ fontSize: 10.5, color: "var(--text-2)", marginTop: 3 }}>{ind.change_label}</div>}
      {ind.note && <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 2, lineHeight: 1.4 }}>{ind.note}</div>}
      <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 3 }}>
        {tx("sourceUpdated", { name: ind.source_name, date: fmtDate(ind.fetched_at, tx("unknownDate")) })}
      </div>
    </button>
  );
}

export function GapCard({ gap }: { gap: ClimateGap }) {
  const tx = useCatalog(CLIMATE_TRENDS_UI, "climateTrends");
  return (
    <div data-testid={`gap-${gap.id}`} data-state="gap" style={{ ...cardStyle, opacity: 0.75 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
        <span style={{ flex: 1, fontSize: 12, color: "var(--text-2)" }}>{gapName(gap.id, gap.name, tx)}</span>
        <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-3)", background: "var(--border-2, #2c2c2a)", padding: "0 6px" }}>{tx("unavailable")}</span>
      </div>
      <div style={{ fontSize: 10.5, color: "var(--text-3)", marginTop: 4, lineHeight: 1.5 }}>{gap.reason}</div>
    </div>
  );
}

export default function Overview() {
  const { overview, loadOverview, selectIndicator } = useClimateStore();
  const tx = useCatalog(CLIMATE_TRENDS_UI, "climateTrends");
  const lang = useLanguage();
  useEffect(() => { void loadOverview(); }, [loadOverview]);

  if (overview.status === "loading" && !overview.data) return <StatusLine kind="loading">{tx("loadingOverview")}</StatusLine>;
  if (overview.status === "error") {
    // 演示模式读不到快照：不叫用户重试，说明在线演示不提供此查询
    if (isDemo) return <StatusLine kind="error">{demoText("unavailableQuery") ?? ""}</StatusLine>;
    return (
      <div>
        <StatusLine kind="error">{tx("overviewFailed", { error: overview.error ?? "" })}</StatusLine>
        <button type="button" className="btn" onClick={() => void loadOverview(true)} style={{ marginTop: 8, fontSize: 11 }}>{tx("retry")}</button>
      </div>
    );
  }
  const raw = overview.data;
  if (!raw) return <StatusLine kind="loading">{tx("preparing")}</StatusLine>;
  const data = localizeClimateOverview(raw, lang);

  return (
    <div>
      <div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 8 }}>
        {tx("generatedAt", { date: fmtDate(data.generated_at, tx("unknownDate")) })}
        <button type="button" onClick={() => void loadOverview(true)} disabled={overview.status === "loading"}
          style={{ marginLeft: 8, fontSize: 10, background: "transparent", border: "1px solid var(--border-2, #2c2c2a)", color: "var(--text-2)", cursor: "pointer" }}>
          {overview.status === "loading" ? tx("refreshing") : tx("refresh")}
        </button>
      </div>
      {GROUPS.map((g) => {
        const inds = data.indicators.filter((i) => i.group === g.key);
        // 海平面归入「海洋」分组展示缺口卡；其余缺口放在末尾
        const gaps = g.key === "ocean" ? data.gaps.filter((x) => x.id === "sea_level") : [];
        if (!inds.length && !gaps.length) return null;
        return (
          <section key={g.key} aria-label={tx(g.labelKey)} style={{ marginBottom: 10 }}>
            <div className="section-label">{tx(g.labelKey)}</div>
            {inds.map((i) => <IndicatorCard key={i.id} ind={i} onOpen={selectIndicator} />)}
            {gaps.map((x) => <GapCard key={x.id} gap={x} />)}
          </section>
        );
      })}
      {data.gaps.filter((x) => x.id !== "sea_level").length > 0 && (
        <section aria-label={tx("gapsSection")}>
          <div className="section-label">{tx("gapsSection")}</div>
          {data.gaps.filter((x) => x.id !== "sea_level").map((x) => <GapCard key={x.id} gap={x} />)}
        </section>
      )}
    </div>
  );
}
