/** 概览页：按分组显示指标卡；不可用/无数据的指标显示灰色「暂无」+原因；海平面等缺口只写原因、不画任何曲线。 */

import { useEffect } from "react";
import { useClimateStore } from "../../store/climateStore";
import type { ClimateGap, Indicator, IndicatorGroup } from "../../utils/globalClimate/types";
import Sparkline from "./charts/Sparkline";
import { StatusLine, autoDigits, fmtDate, fmtNum } from "./charts/common";

const GROUPS: { key: IndicatorGroup; label: string }[] = [
  { key: "ghg", label: "温室气体" },
  { key: "temperature", label: "气温" },
  { key: "ocean", label: "海洋" },
  { key: "cryosphere", label: "冰冻圈" },
  { key: "emissions", label: "排放" },
];

const cardStyle: React.CSSProperties = {
  border: "1px solid var(--border-2, #2c2c2a)", background: "var(--surface-2, rgba(255,255,255,0.02))",
  padding: "8px 10px", marginBottom: 8, display: "block", width: "100%", textAlign: "left", color: "inherit", font: "inherit",
};

export function IndicatorCard({ ind, onOpen }: { ind: Indicator; onOpen: (id: string) => void }) {
  const ok = ind.available && ind.latest_value != null;
  if (!ok) {
    return (
      <div data-testid={`ind-${ind.id}`} data-state="unavailable" style={{ ...cardStyle, opacity: 0.75 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
          <span style={{ flex: 1, fontSize: 12, color: "var(--text-2)" }}>{ind.name_zh}</span>
          <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-3)", background: "var(--border-2, #2c2c2a)", padding: "0 6px" }}>暂无</span>
        </div>
        <div style={{ fontSize: 10.5, color: "var(--text-3)", marginTop: 4, lineHeight: 1.5 }}>{ind.note || "数据源暂不可用，请稍后重试"}</div>
        <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 2 }}>来源：{ind.source_name}</div>
      </div>
    );
  }
  const v = ind.latest_value as number;
  return (
    <button type="button" data-testid={`ind-${ind.id}`} data-state="ok" onClick={() => onOpen(ind.id)}
      title="查看趋势与分析" style={{ ...cardStyle, cursor: "pointer" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 11, color: "var(--text-2)" }}>{ind.name_zh}</div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 5, flexWrap: "wrap" }}>
            <span style={{ fontSize: 18, fontWeight: 700, color: "var(--text-1)", fontVariantNumeric: "tabular-nums" }}>{fmtNum(v, autoDigits(v))}</span>
            <span style={{ fontSize: 10.5, color: "var(--text-3)" }}>{ind.unit}</span>
            {ind.latest_label && <span style={{ fontSize: 10, color: "var(--text-3)" }}>· {ind.latest_label}</span>}
          </div>
        </div>
        <Sparkline values={ind.spark} label={ind.name_zh} />
      </div>
      {ind.change_label && <div style={{ fontSize: 10.5, color: "var(--text-2)", marginTop: 3 }}>{ind.change_label}</div>}
      {ind.note && <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 2, lineHeight: 1.4 }}>{ind.note}</div>}
      <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 3 }}>来源：{ind.source_name} · 更新 {fmtDate(ind.fetched_at)}</div>
    </button>
  );
}

export function GapCard({ gap }: { gap: ClimateGap }) {
  return (
    <div data-testid={`gap-${gap.id}`} data-state="gap" style={{ ...cardStyle, opacity: 0.75 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
        <span style={{ flex: 1, fontSize: 12, color: "var(--text-2)" }}>{gap.name}</span>
        <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-3)", background: "var(--border-2, #2c2c2a)", padding: "0 6px" }}>暂无</span>
      </div>
      <div style={{ fontSize: 10.5, color: "var(--text-3)", marginTop: 4, lineHeight: 1.5 }}>{gap.reason}</div>
    </div>
  );
}

export default function Overview() {
  const { overview, loadOverview, selectIndicator } = useClimateStore();
  useEffect(() => { void loadOverview(); }, [loadOverview]);

  if (overview.status === "loading" && !overview.data) return <StatusLine kind="loading">正在加载全球气候指标…（首次可能需要下载上游数据，请稍候）</StatusLine>;
  if (overview.status === "error") {
    return (
      <div>
        <StatusLine kind="error">气候指标加载失败：{overview.error}</StatusLine>
        <button type="button" className="btn" onClick={() => void loadOverview(true)} style={{ marginTop: 8, fontSize: 11 }}>重试</button>
      </div>
    );
  }
  const data = overview.data;
  if (!data) return <StatusLine kind="loading">准备加载…</StatusLine>;

  return (
    <div>
      <div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 8 }}>
        生成于 {fmtDate(data.generated_at)} · 点击指标卡查看趋势与分析
        <button type="button" onClick={() => void loadOverview(true)} disabled={overview.status === "loading"}
          style={{ marginLeft: 8, fontSize: 10, background: "transparent", border: "1px solid var(--border-2, #2c2c2a)", color: "var(--text-2)", cursor: "pointer" }}>
          {overview.status === "loading" ? "刷新中…" : "刷新"}
        </button>
      </div>
      {GROUPS.map((g) => {
        const inds = data.indicators.filter((i) => i.group === g.key);
        // 海平面归入「海洋」分组展示缺口卡；其余缺口放在末尾
        const gaps = g.key === "ocean" ? data.gaps.filter((x) => x.id === "sea_level") : [];
        if (!inds.length && !gaps.length) return null;
        return (
          <section key={g.key} aria-label={g.label} style={{ marginBottom: 10 }}>
            <div className="section-label">{g.label}</div>
            {inds.map((i) => <IndicatorCard key={i.id} ind={i} onOpen={selectIndicator} />)}
            {gaps.map((x) => <GapCard key={x.id} gap={x} />)}
          </section>
        );
      })}
      {data.gaps.filter((x) => x.id !== "sea_level").length > 0 && (
        <section aria-label="暂缺指标">
          <div className="section-label">暂缺指标</div>
          {data.gaps.filter((x) => x.id !== "sea_level").map((x) => <GapCard key={x.id} gap={x} />)}
        </section>
      )}
    </div>
  );
}
