/**
 * 「能源」面板 · 油气与燃料。
 *
 * 三块内容分开取数、互不拖垮：
 *   · 价格：复用既有 `/economy/energy`（WTI/Brent/亨利港），是**价格**不是产量。
 *   · 美国化石能源快照（`/power/fuels/us`）：天然气库存/原油产量/煤炭产量，
 *     任一项带 `error` 时只在该项位置写失败原因，其余项照常显示；
 *     未配置 EIA 密钥时后端给 `enabled:false` + `note`，**原样显示**，不当空数据。
 *   · 美国原油进口来源（`/power/fuels/imports`）：国家级来源排行，数量单位千桶。
 */

import { useEffect, useState, type ReactNode } from "react";
import {
  fetchEnergyPrices, fetchFuelImports, fetchUsFuels,
  type EnergyPricesResponse, type FuelImportsResponse, type FuelMetric, type UsFuelsResponse,
} from "../../api/powerEnergy";

export default function FuelsSection() {
  return (
    <Section title="油气与燃料" note="价格 · 美国快照 · 进口来源">
      <Prices />
      <UsFossilSnapshot />
      <CrudeImports />
    </Section>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
        <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.04em", color: "var(--text-2)" }}>{title}</span>
        {note && <span style={{ fontSize: 9, color: "var(--text-3)" }}>{note}</span>}
      </div>
      {children}
    </div>
  );
}

function Hint({ text }: { text: string }) {
  return (
    <div style={{
      fontSize: 10, lineHeight: 1.6, color: "var(--text-3)",
      borderLeft: "2px solid var(--border-2)", paddingLeft: 6, margin: "5px 0",
    }}>
      {text}
    </div>
  );
}

function SubTitle({ children }: { children: ReactNode }) {
  return <div style={{ fontSize: 9.5, fontWeight: 600, color: "var(--text-3)", margin: "9px 0 4px" }}>{children}</div>;
}

/** 千级及以上取整加千分位；否则保留至多 `digits` 位小数；非有限数显示 `—`。 */
function fmt(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return Math.abs(v) >= 1000
    ? Math.round(v).toLocaleString("zh-CN")
    : v.toLocaleString("zh-CN", { maximumFractionDigits: digits });
}

/** 迷你趋势折线（内联 SVG，无依赖）。不足两点时不画，改为文字说明。 */
function Sparkline({ values, height = 36 }: { values: number[]; height?: number }) {
  const pts = values.filter((v) => Number.isFinite(v));
  if (pts.length < 2) {
    return <div style={{ fontSize: 9, color: "var(--text-3)", padding: "4px 0" }}>序列不足两点，无法绘制趋势</div>;
  }
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = max - min || 1;
  const width = 132;
  const step = width / (pts.length - 1);
  const points = pts
    .map((v, i) => `${(i * step).toFixed(2)},${(height - 2 - ((v - min) / span) * (height - 4)).toFixed(2)}`)
    .join(" ");
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="趋势"
      style={{ display: "block", maxWidth: "100%" }}>
      <polyline points={points} fill="none" stroke="var(--accent)" strokeWidth={1.4} />
    </svg>
  );
}

// ── 价格（复用既有 /economy/energy）──────────────────────────────────────────
function Prices() {
  const [data, setData] = useState<EnergyPricesResponse | null>(null);

  useEffect(() => {
    let live = true;
    fetchEnergyPrices()
      .then((d) => { if (live) setData(d); })
      .catch(() => { if (live) setData({ enabled: false, prices: [], note: "能源价格请求失败，请稍后重试" }); });
    return () => { live = false; };
  }, []);

  return (
    <div>
      <SubTitle>能源价格（美元计价 · 非产量）</SubTitle>
      {data === null && <Hint text="加载中…" />}
      {data?.enabled === false && <Hint text={data.note || "价格数据不可用"} />}
      {data?.enabled && data.prices.length === 0 && <Hint text="上游未返回任何价格序列，这不表示价格为零。" />}
      {data?.enabled && data.prices.map((p) => (
        <div key={p.id} style={{
          display: "flex", justifyContent: "space-between", alignItems: "baseline",
          fontSize: 10.5, padding: "3px 0", borderBottom: "1px solid var(--border-2)",
        }}>
          <span style={{ color: "var(--text-1)" }}>{p.name}</span>
          <span style={{ color: "var(--text-2)" }}>
            <strong>{fmt(p.value)}</strong> <span style={{ color: "var(--text-3)" }}>{p.unit}</span>
            <span style={{ color: "var(--text-3)", marginLeft: 6 }}>{p.date}</span>
          </span>
        </div>
      ))}
      {data?.enabled && data.prices.length > 0 && (
        <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 3 }}>以上为现货/期货价格，不是产量或库存。</div>
      )}
    </div>
  );
}

// ── 美国化石能源快照（/power/fuels/us）───────────────────────────────────────
const FUEL_METRICS = [
  { key: "natural_gas_storage", label: "天然气库存", freq: "周", fallbackUnit: "BCF" },
  { key: "crude_production", label: "原油产量", freq: "月", fallbackUnit: "MBBL/D" },
  { key: "coal_production", label: "煤炭产量", freq: "年", fallbackUnit: "short tons" },
] as const;

function MetricRow({ label, freq, fallbackUnit, metric }: {
  label: string; freq: string; fallbackUnit: string; metric: FuelMetric | undefined;
}) {
  if (!metric) {
    return <div style={{ fontSize: 10, color: "var(--text-3)", padding: "3px 0" }}>{label}：暂无数据</div>;
  }
  if (metric.error) {
    return (
      <div style={{ fontSize: 10, color: "var(--text-3)", padding: "3px 0" }}>
        {label}：<span style={{ color: "var(--danger, #e5534b)" }}>取数失败（{metric.error}）</span>
      </div>
    );
  }
  if (!metric.latest) {
    return <div style={{ fontSize: 10, color: "var(--text-3)", padding: "3px 0" }}>{label}：暂无数据</div>;
  }
  return (
    <div style={{ padding: "4px 0", borderBottom: "1px solid var(--border-2)" }}>
      <div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 2 }}>
        {label} · {freq} · 最新期次 {metric.latest.period}
      </div>
      <div style={{ fontSize: 11, color: "var(--text-1)", marginBottom: 2 }}>
        <strong>{fmt(metric.latest.value)}</strong>{" "}
        <span style={{ color: "var(--text-3)" }}>{metric.latest.units ?? fallbackUnit}</span>
      </div>
      <Sparkline values={(metric.series ?? []).map((s) => s.value)} />
    </div>
  );
}

function UsFossilSnapshot() {
  const [data, setData] = useState<UsFuelsResponse | null>(null);

  useEffect(() => {
    let live = true;
    fetchUsFuels()
      .then((d) => { if (live) setData(d); })
      .catch(() => { if (live) setData({ enabled: false, note: "美国化石能源快照请求失败，请稍后重试" }); });
    return () => { live = false; };
  }, []);

  return (
    <div>
      <SubTitle>美国化石能源快照</SubTitle>
      {data === null && <Hint text="加载中…" />}
      {data?.enabled === false && <Hint text={data.note || "数据不可用"} />}
      {data?.enabled && FUEL_METRICS.map((m) => (
        <MetricRow key={m.key} label={m.label} freq={m.freq} fallbackUnit={m.fallbackUnit} metric={data[m.key]} />
      ))}
    </div>
  );
}

// ── 美国原油进口来源（/power/fuels/imports）──────────────────────────────────
function CrudeImports() {
  const [data, setData] = useState<FuelImportsResponse | null>(null);

  useEffect(() => {
    let live = true;
    fetchFuelImports({ months: 12, limit: 12 })
      .then((d) => { if (live) setData(d); })
      .catch(() => { if (live) setData({ enabled: false, note: "原油进口来源请求失败，请稍后重试" }); });
    return () => { live = false; };
  }, []);

  const origins = data?.origins ?? [];
  const maxShare = Math.max(1, ...origins.map((o) => o.share_pct));

  return (
    <div>
      <SubTitle>美国原油进口来源（近 12 个月）</SubTitle>
      {data === null && <Hint text="加载中…" />}
      {data?.enabled === false && <Hint text={data.note || "数据不可用"} />}
      {data?.enabled && data.error && <Hint text={`进口来源取数失败：${data.error}`} />}
      {data?.enabled && !data.error && origins.length === 0 && <Hint text="上游未返回国家级来源记录。" />}
      {data?.enabled && !data.error && origins.map((o) => (
        <div key={o.origin} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 9.5, padding: "2px 0" }}>
          <span style={{
            width: 104, flexShrink: 0, color: "var(--text-2)",
            overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
          }} title={o.origin}>{o.origin}</span>
          <div style={{ flex: 1, height: 6, background: "var(--border-2)", position: "relative", minWidth: 0 }}>
            <div style={{
              position: "absolute", inset: 0, width: `${Math.min(100, (o.share_pct / maxShare) * 100)}%`,
              background: "var(--accent)",
            }} />
          </div>
          <span style={{ width: 66, textAlign: "right", color: "var(--text-2)" }}>{fmt(o.quantity_kbbl, 0)} 千桶</span>
          <span style={{ width: 42, textAlign: "right", color: "var(--text-3)" }}>{o.share_pct.toFixed(1)}%</span>
        </div>
      ))}
      {data?.enabled && !data.error && origins.length > 0 && (
        <div style={{ fontSize: 9, lineHeight: 1.55, color: "var(--text-3)", marginTop: 5, paddingTop: 5, borderTop: "1px solid var(--border-2)" }}>
          数量单位为千桶（thousand barrels）。{data.note}
        </div>
      )}
    </div>
  );
}
